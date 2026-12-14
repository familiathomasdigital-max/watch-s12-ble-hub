import { useState, useRef, useCallback, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { BleClient } from '@capacitor-community/bluetooth-le';
import {
  BLE_DEVICE_NAME_PREFIX,
  GATT_CHARACTERISTICS,
  GATT_SERVICES,
  OPTIONAL_SERVICES,
  PACKET_PREFIXES,
} from '../constants/ble';
import type { BleLogEntry, ConnectionStatus, LogDirection } from '../types/watch';
import {
  buildWatchfaceUploadFrames,
  dataViewToHex,
  formatHexSpaced,
  hexStringToBytes,
} from '../utils/hex';

const MAX_LOG_ENTRIES = 150;
const MAX_RECONNECT_ATTEMPTS = 5;

export interface UseWatchBLEOptions {
  autoReconnect: boolean;
  onPacketReceived: (hex: string, channel: 'FF03' | 'AE02' | 'TELEMETRY') => void;
}

export interface UseWatchBLEReturn {
  isSupported: boolean;
  isNativeApp: boolean;
  status: ConnectionStatus;
  deviceName: string | null;
  lastError: string | null;
  lastHeartbeatAt: number | null;
  lastHeartbeatHex: string | null;
  logs: BleLogEntry[];
  isSniffing: boolean;
  lastSniffedHex: string | null;
  uploadProgress: number | null;
  uploadingName: string | null;
  connect: (acceptAllFallback?: boolean) => Promise<void>;
  disconnect: () => void;
  sendHexCommand: (hex: string) => Promise<boolean>;
  uploadWatchface: (binary: Uint8Array, label?: string) => Promise<boolean>;
  startSniffing: () => void;
  cancelSniffing: () => void;
  clearSniffedHex: () => void;
  appendLog: (
    direction: LogDirection,
    channel: string,
    message: string,
    hex?: string,
    isError?: boolean,
  ) => void;
  clearLogs: () => void;
}

export function useWatchBLE({
  autoReconnect,
  onPacketReceived,
}: UseWatchBLEOptions): UseWatchBLEReturn {
  const isNativeApp = Capacitor.isNativePlatform();
  const isSupported =
    isNativeApp || (typeof navigator !== 'undefined' && Boolean(navigator.bluetooth));

  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number | null>(null);
  const [lastHeartbeatHex, setLastHeartbeatHex] = useState<string | null>(null);
  const [logs, setLogs] = useState<BleLogEntry[]>([]);
  const [isSniffing, setIsSniffing] = useState(false);
  const [lastSniffedHex, setLastSniffedHex] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingName, setUploadingName] = useState<string | null>(null);

  // Web Bluetooth refs
  const webDeviceRef = useRef<BluetoothDevice | null>(null);
  const txCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const rxCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const otaRxCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const telemetryCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const charListenersRef = useRef<
    Map<BluetoothRemoteGATTCharacteristic, EventListener>
  >(new Map());

  // Capacitor Native BLE refs
  const nativeDeviceIdRef = useRef<string | null>(null);
  const nativeConnectedRef = useRef(false);

  // Handshake waiter for dial upload (BCC803 / BCCA03)
  const ackWaiterRef = useRef<{
    prefix: string;
    timer: number;
    resolve: (hex: string | null) => void;
  } | null>(null);
  const missingChunkRef = useRef<number | null>(null);
  const uploadAbortedByWatchRef = useRef(false);
  const isUploadingRef = useRef(false);

  const manualDisconnectRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

  const isSniffingRef = useRef(isSniffing);
  isSniffingRef.current = isSniffing;

  const autoReconnectRef = useRef(autoReconnect);
  autoReconnectRef.current = autoReconnect;

  const onPacketReceivedRef = useRef(onPacketReceived);
  onPacketReceivedRef.current = onPacketReceived;

  const cancelPendingAckWaiter = useCallback(() => {
    if (ackWaiterRef.current) {
      window.clearTimeout(ackWaiterRef.current.timer);
      const { resolve } = ackWaiterRef.current;
      ackWaiterRef.current = null;
      resolve(null);
    }
  }, []);

  const appendLog = useCallback(
    (
      direction: LogDirection,
      channel: string,
      message: string,
      hex?: string,
      isError = false,
    ) => {
      const entry: BleLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: Date.now(),
        direction,
        channel,
        hex,
        message,
        isError,
      };
      setLogs((prev) => [entry, ...prev].slice(0, MAX_LOG_ENTRIES));
    },
    [],
  );

  const clearLogs = useCallback(() => setLogs([]), []);

  const cleanupWebCharacteristics = useCallback(() => {
    for (const [char, listener] of charListenersRef.current.entries()) {
      char.removeEventListener('characteristicvaluechanged', listener);
    }
    charListenersRef.current.clear();
    txCharRef.current = null;
    rxCharRef.current = null;
    otaRxCharRef.current = null;
    telemetryCharRef.current = null;
  }, []);

  const processIncomingDataView = useCallback(
    (channel: 'FF03' | 'AE02' | 'TELEMETRY', value: DataView) => {
      const hex = dataViewToHex(value);
      if (!hex) return;

      if (hex.startsWith(PACKET_PREFIXES.HEARTBEAT)) {
        setLastHeartbeatAt(Date.now());
        setLastHeartbeatHex(hex);
        appendLog('HB', channel, 'Heartbeat / Keep-Alive recebido', hex);
        return;
      }

      // Handle watchface upload handshake & flash-erase progress quietly
      if (channel === 'FF03' && isUploadingRef.current) {
        if (hex.startsWith('BCCA030301') && hex.length >= 14) {
          // Watch requests retransmission starting at chunk index (2B LE)
          const lo = Number.parseInt(hex.slice(10, 12), 16);
          const hi = Number.parseInt(hex.slice(12, 14), 16);
          missingChunkRef.current = lo | (hi << 8);
        } else if (hex.startsWith('BCCA030304')) {
          uploadAbortedByWatchRef.current = true;
        }

        if (
          ackWaiterRef.current &&
          hex.startsWith(ackWaiterRef.current.prefix)
        ) {
          const waiter = ackWaiterRef.current;
          window.clearTimeout(waiter.timer);
          ackWaiterRef.current = null;
          waiter.resolve(hex);
          return;
        }
        if (
          hex.startsWith('BC7203') ||
          hex.startsWith('BCD103') ||
          hex.startsWith('BCC803') ||
          hex.startsWith('BCCA03')
        ) {
          return;
        }
      }

      appendLog('RX', channel, `Pacote recebido (${hex.length / 2} bytes)`, hex);

      if (isSniffingRef.current) {
        setIsSniffing(false);
        setLastSniffedHex(hex);
        appendLog('SYS', 'SNIFFER', `Novo pacote capturado em ${channel}`, hex);
        return;
      }

      onPacketReceivedRef.current(hex, channel);
    },
    [appendLog],
  );

  const attachWebCharListener = useCallback(
    (
      char: BluetoothRemoteGATTCharacteristic,
      channel: 'FF03' | 'AE02' | 'TELEMETRY',
    ) => {
      const prev = charListenersRef.current.get(char);
      if (prev) {
        char.removeEventListener('characteristicvaluechanged', prev);
      }
      const listener: EventListener = (event: Event) => {
        const target = event.target as BluetoothRemoteGATTCharacteristic | null;
        if (!target?.value) return;
        processIncomingDataView(channel, target.value);
      };
      charListenersRef.current.set(char, listener);
      char.addEventListener('characteristicvaluechanged', listener);
    },
    [processIncomingDataView],
  );

  const setupNativeConnection = useCallback(
    async (deviceId: string, name?: string) => {
      const handleNativeDisconnect = () => {
        nativeConnectedRef.current = false;
        cancelPendingAckWaiter();

        if (manualDisconnectRef.current) {
          setStatus('disconnected');
          appendLog('SYS', 'BLE', 'Desconectado manualmente.');
          return;
        }
        if (!autoReconnectRef.current) {
          setStatus('disconnected');
          appendLog('SYS', 'BLE', 'Conexão BLE perdida.', undefined, true);
          return;
        }
        if (reconnectAttemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
          setStatus('disconnected');
          setLastError('Limite de tentativas de reconexão atingido.');
          appendLog('SYS', 'BLE', 'Reconexão automática esgotada.', undefined, true);
          return;
        }
        reconnectAttemptRef.current += 1;
        const delayMs = Math.min(1500 * reconnectAttemptRef.current, 6000);
        setStatus('reconnecting');
        appendLog(
          'SYS',
          'BLE',
          `Sinal perdido. Reconectando em ${(delayMs / 1000).toFixed(1)}s (tentativa ${reconnectAttemptRef.current}/${MAX_RECONNECT_ATTEMPTS})...`,
        );
        reconnectTimerRef.current = window.setTimeout(() => {
          void setupNativeConnection(deviceId, name).catch((err) => {
            const msg = err instanceof Error ? err.message : 'Erro ao reconectar';
            appendLog('SYS', 'BLE', `Falha na reconexão: ${msg}`, undefined, true);
            handleNativeDisconnect();
          });
        }, delayMs);
      };

      await BleClient.connect(deviceId, handleNativeDisconnect);
      appendLog('SYS', 'COREBT', `Conectado nativamente a ${name || deviceId}`);

      try {
        await BleClient.startNotifications(
          deviceId,
          GATT_SERVICES.PRIMARY,
          GATT_CHARACTERISTICS.RX,
          (value) => processIncomingDataView('FF03', value),
        );
        nativeConnectedRef.current = true;
        appendLog('SYS', 'FF03', 'Notificações ativadas (CoreBluetooth)');
      } catch (err) {
        nativeConnectedRef.current = false;
        throw err;
      }

      try {
        await BleClient.startNotifications(
          deviceId,
          GATT_SERVICES.OTA,
          GATT_CHARACTERISTICS.OTA_RX,
          (value) => processIncomingDataView('AE02', value),
        );
        appendLog('SYS', 'AE02', 'Escuta secundária AE02 ativada');
      } catch {
        // Optional channel
      }

      try {
        await BleClient.startNotifications(
          deviceId,
          GATT_SERVICES.TELEMETRY,
          GATT_CHARACTERISTICS.TELEMETRY_RX,
          (value) => processIncomingDataView('TELEMETRY', value),
        );
      } catch {
        // Optional channel
      }

      reconnectAttemptRef.current = 0;
      setStatus('connected');
      setLastError(null);
    },
    [appendLog, cancelPendingAckWaiter, processIncomingDataView],
  );

  const setupWebGattConnection = useCallback(
    async (device: BluetoothDevice) => {
      if (!device.gatt) {
        throw new Error('Dispositivo não expõe servidor GATT.');
      }

      cleanupWebCharacteristics();
      const server = await device.gatt.connect();
      appendLog('SYS', 'GATT', `Conectado a ${device.name || 'Dispositivo BLE'}`);

      const primaryService = await server.getPrimaryService(GATT_SERVICES.PRIMARY);
      const txChar = await primaryService.getCharacteristic(GATT_CHARACTERISTICS.TX);
      const rxChar = await primaryService.getCharacteristic(GATT_CHARACTERISTICS.RX);

      txCharRef.current = txChar;
      rxCharRef.current = rxChar;

      attachWebCharListener(rxChar, 'FF03');
      await rxChar.startNotifications();
      appendLog('SYS', 'FF03', 'Notificações ativadas (Notify 0x2902)');

      try {
        const otaService = await server.getPrimaryService(GATT_SERVICES.OTA);
        const otaRxChar = await otaService.getCharacteristic(GATT_CHARACTERISTICS.OTA_RX);
        otaRxCharRef.current = otaRxChar;
        attachWebCharListener(otaRxChar, 'AE02');
        await otaRxChar.startNotifications();
        appendLog('SYS', 'AE02', 'Escuta secundária AE02 ativada');
      } catch {
        // Optional channel
      }

      try {
        const telemetryService = await server.getPrimaryService(GATT_SERVICES.TELEMETRY);
        const telemetryChar = await telemetryService.getCharacteristic(
          GATT_CHARACTERISTICS.TELEMETRY_RX,
        );
        telemetryCharRef.current = telemetryChar;
        attachWebCharListener(telemetryChar, 'TELEMETRY');
        await telemetryChar.startNotifications();
        appendLog('SYS', 'TELEM', 'Telemetria estendida ativada');
      } catch {
        // Optional channel
      }

      reconnectAttemptRef.current = 0;
      setStatus('connected');
      setLastError(null);
    },
    [appendLog, attachWebCharListener, cleanupWebCharacteristics],
  );

  const handleWebDisconnected = useCallback(() => {
    cleanupWebCharacteristics();
    cancelPendingAckWaiter();

    if (manualDisconnectRef.current) {
      setStatus('disconnected');
      appendLog('SYS', 'BLE', 'Desconectado manualmente.');
      return;
    }

    const device = webDeviceRef.current;
    if (!autoReconnectRef.current || !device) {
      setStatus('disconnected');
      appendLog('SYS', 'BLE', 'Conexão BLE perdida.', undefined, true);
      return;
    }

    if (reconnectAttemptRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setStatus('disconnected');
      setLastError('Limite de tentativas de reconexão atingido.');
      appendLog('SYS', 'BLE', 'Reconexão automática esgotada.', undefined, true);
      return;
    }

    reconnectAttemptRef.current += 1;
    const delayMs = Math.min(1500 * reconnectAttemptRef.current, 6000);
    setStatus('reconnecting');
    appendLog(
      'SYS',
      'BLE',
      `Sinal perdido. Reconectando em ${(delayMs / 1000).toFixed(1)}s (tentativa ${reconnectAttemptRef.current}/${MAX_RECONNECT_ATTEMPTS})...`,
    );

    reconnectTimerRef.current = window.setTimeout(async () => {
      try {
        await setupWebGattConnection(device);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao reconectar';
        appendLog('SYS', 'BLE', `Falha na reconexão: ${msg}`, undefined, true);
        handleWebDisconnected();
      }
    }, delayMs);
  }, [
    appendLog,
    cancelPendingAckWaiter,
    cleanupWebCharacteristics,
    setupWebGattConnection,
  ]);

  const connect = useCallback(
    async (acceptAllFallback = false) => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      manualDisconnectRef.current = false;
      reconnectAttemptRef.current = 0;
      setStatus('connecting');
      setLastError(null);

      if (isNativeApp) {
        try {
          await BleClient.initialize();
          const device = await BleClient.requestDevice(
            acceptAllFallback
              ? { optionalServices: OPTIONAL_SERVICES as string[] }
              : {
                  namePrefix: BLE_DEVICE_NAME_PREFIX,
                  optionalServices: OPTIONAL_SERVICES as string[],
                },
          );
          nativeDeviceIdRef.current = device.deviceId;
          setDeviceName(device.name || 'Relógio S12');
          await setupNativeConnection(device.deviceId, device.name);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Falha ao parear dispositivo';
          setStatus('disconnected');
          if (!msg.toLowerCase().includes('cancel')) {
            setLastError(msg);
            appendLog('SYS', 'COREBT', msg, undefined, true);
          }
        }
        return;
      }

      if (!navigator.bluetooth) {
        setStatus('disconnected');
        setLastError('Web Bluetooth API não disponível neste navegador.');
        return;
      }

      try {
        const requestOptions: RequestDeviceOptions = acceptAllFallback
          ? {
              acceptAllDevices: true,
              optionalServices: OPTIONAL_SERVICES,
            }
          : {
              filters: [{ namePrefix: BLE_DEVICE_NAME_PREFIX }],
              optionalServices: OPTIONAL_SERVICES,
            };

        const device = await navigator.bluetooth.requestDevice(requestOptions);

        if (webDeviceRef.current) {
          webDeviceRef.current.removeEventListener(
            'gattserverdisconnected',
            handleWebDisconnected,
          );
        }
        device.removeEventListener('gattserverdisconnected', handleWebDisconnected);

        webDeviceRef.current = device;
        setDeviceName(device.name || 'Relógio S12');
        device.addEventListener('gattserverdisconnected', handleWebDisconnected);

        await setupWebGattConnection(device);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha ao parear dispositivo';
        const isCancelled =
          msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('chooser');

        setStatus('disconnected');
        if (!isCancelled) {
          setLastError(msg);
          appendLog('SYS', 'BLE', msg, undefined, true);
        } else {
          appendLog('SYS', 'BLE', 'Pareamento cancelado pelo usuário.');
        }
      }
    },
    [
      appendLog,
      handleWebDisconnected,
      isNativeApp,
      setupNativeConnection,
      setupWebGattConnection,
    ],
  );

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    cancelPendingAckWaiter();
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (isNativeApp && nativeDeviceIdRef.current) {
      void BleClient.disconnect(nativeDeviceIdRef.current).finally(() => {
        nativeConnectedRef.current = false;
        setStatus('disconnected');
      });
      return;
    }

    const device = webDeviceRef.current;
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    } else {
      cleanupWebCharacteristics();
      setStatus('disconnected');
    }
  }, [cancelPendingAckWaiter, cleanupWebCharacteristics, isNativeApp]);

  const sendHexCommand = useCallback(
    async (hexInput: string): Promise<boolean> => {
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        bytes = hexStringToBytes(hexInput);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Hex inválido';
        setLastError(msg);
        appendLog('TX', 'FF02', msg, hexInput, true);
        return false;
      }

      const normalizedHex = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
        .join('');

      if (isNativeApp) {
        const deviceId = nativeDeviceIdRef.current;
        if (!deviceId || !nativeConnectedRef.current) {
          const msg = 'Conecte o relógio antes de enviar comandos para FF02.';
          setLastError(msg);
          appendLog('TX', 'FF02', msg, undefined, true);
          return false;
        }
        const dataView = new DataView(
          bytes.buffer,
          bytes.byteOffset,
          bytes.byteLength,
        );
        try {
          await BleClient.writeWithoutResponse(
            deviceId,
            GATT_SERVICES.PRIMARY,
            GATT_CHARACTERISTICS.TX,
            dataView,
          );
          setLastError(null);
          appendLog(
            'TX',
            'FF02',
            `Enviado (${bytes.byteLength} bytes): ${formatHexSpaced(normalizedHex)}`,
            normalizedHex,
          );
          return true;
        } catch {
          try {
            await BleClient.write(
              deviceId,
              GATT_SERVICES.PRIMARY,
              GATT_CHARACTERISTICS.TX,
              dataView,
            );
            setLastError(null);
            appendLog(
              'TX',
              'FF02',
              `Enviado via fallback (${bytes.byteLength} bytes): ${formatHexSpaced(normalizedHex)}`,
              normalizedHex,
            );
            return true;
          } catch (fallbackErr) {
            const msg =
              fallbackErr instanceof Error ? fallbackErr.message : 'Erro ao escrever em FF02';
            setLastError(msg);
            appendLog('TX', 'FF02', `Erro de escrita: ${msg}`, normalizedHex, true);
            return false;
          }
        }
      }

      const txChar = txCharRef.current;
      if (!txChar || !webDeviceRef.current?.gatt?.connected) {
        const msg = 'Conecte o relógio antes de enviar comandos para FF02.';
        setLastError(msg);
        appendLog('TX', 'FF02', msg, undefined, true);
        return false;
      }

      try {
        if (typeof txChar.writeValueWithoutResponse === 'function') {
          await txChar.writeValueWithoutResponse(bytes);
        } else if (typeof txChar.writeValueWithResponse === 'function') {
          await txChar.writeValueWithResponse(bytes);
        } else {
          await txChar.writeValue(bytes);
        }

        setLastError(null);
        appendLog(
          'TX',
          'FF02',
          `Enviado (${bytes.byteLength} bytes): ${formatHexSpaced(normalizedHex)}`,
          normalizedHex,
        );
        return true;
      } catch (err) {
        try {
          if (typeof txChar.writeValueWithResponse === 'function') {
            await txChar.writeValueWithResponse(bytes);
          } else {
            await txChar.writeValue(bytes);
          }
          setLastError(null);
          appendLog(
            'TX',
            'FF02',
            `Enviado via fallback (${bytes.byteLength} bytes): ${formatHexSpaced(normalizedHex)}`,
            normalizedHex,
          );
          return true;
        } catch (fallbackErr) {
          const msg =
            fallbackErr instanceof Error
              ? fallbackErr.message
              : err instanceof Error
                ? err.message
                : 'Erro ao escrever em FF02';
          setLastError(msg);
          appendLog('TX', 'FF02', `Erro de escrita: ${msg}`, normalizedHex, true);
          return false;
        }
      }
    },
    [appendLog, isNativeApp],
  );

  const sendRawBytesSilent = useCallback(
    async (
      bytes: Uint8Array<ArrayBuffer>,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (isNativeApp) {
        const deviceId = nativeDeviceIdRef.current;
        if (!deviceId || !nativeConnectedRef.current) {
          return { ok: false, error: 'Dispositivo desconectado' };
        }
        const dataView = new DataView(
          bytes.buffer,
          bytes.byteOffset,
          bytes.byteLength,
        );
        try {
          await BleClient.writeWithoutResponse(
            deviceId,
            GATT_SERVICES.PRIMARY,
            GATT_CHARACTERISTICS.TX,
            dataView,
          );
          return { ok: true };
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Erro CoreBluetooth',
          };
        }
      }

      const txChar = txCharRef.current;
      if (!txChar || !webDeviceRef.current?.gatt?.connected) {
        return { ok: false, error: 'Dispositivo desconectado' };
      }
      try {
        if (typeof txChar.writeValueWithoutResponse === 'function') {
          await txChar.writeValueWithoutResponse(bytes);
        } else {
          await txChar.writeValue(bytes);
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Erro Web Bluetooth',
        };
      }
    },
    [isNativeApp],
  );

  const waitForNotificationPrefix = useCallback(
    (prefix: string, timeoutMs: number): Promise<string | null> => {
      cancelPendingAckWaiter();
      return new Promise((resolve) => {
        const timer = window.setTimeout(() => {
          if (ackWaiterRef.current?.prefix === prefix) {
            ackWaiterRef.current = null;
          }
          resolve(null);
        }, timeoutMs);

        ackWaiterRef.current = {
          prefix,
          timer,
          resolve,
        };
      });
    },
    [cancelPendingAckWaiter],
  );

  const uploadWatchface = useCallback(
    async (binary: Uint8Array, label = 'Mostrador'): Promise<boolean> => {
      if (isUploadingRef.current) {
        setLastError('Já existe um envio de mostrador em andamento.');
        return false;
      }

      const connected = isNativeApp
        ? Boolean(nativeDeviceIdRef.current && nativeConnectedRef.current)
        : Boolean(txCharRef.current && webDeviceRef.current?.gatt?.connected);

      if (!connected) {
        setLastError('Conecte o relógio antes de enviar um mostrador.');
        return false;
      }

      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      let frames: ReturnType<typeof buildWatchfaceUploadFrames>;
      try {
        frames = buildWatchfaceUploadFrames(binary);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Arquivo inválido';
        setLastError(msg);
        appendLog('TX', 'FF02', msg, undefined, true);
        return false;
      }

      const { startFrame, chunkFrames, commitFrame } = frames;
      isUploadingRef.current = true;
      missingChunkRef.current = null;
      uploadAbortedByWatchRef.current = false;
      setUploadingName(label);
      setUploadProgress(0);
      setLastError(null);

      try {
        appendLog(
          'TX',
          'FF02',
          `Iniciando envio de mostrador (${binary.byteLength} bytes, ${chunkFrames.length} pacotes de 160B)...`,
        );

        const readyPromise = waitForNotificationPrefix('BCC803', 6000);
        const startRes = await sendRawBytesSilent(startFrame);
        if (!startRes.ok) {
          cancelPendingAckWaiter();
          const msg = `Falha ao iniciar mostrador: ${startRes.error ?? 'erro BLE'}`;
          setLastError(msg);
          appendLog('TX', 'FF02', msg, undefined, true);
          return false;
        }

        appendLog('SYS', 'FF03', 'Aguardando relógio preparar memória (BCC803)...');
        const readyAck = await readyPromise;
        if (!readyAck) {
          const msg = 'Relógio não respondeu BCC803 a tempo. Tente novamente mais perto.';
          setLastError(msg);
          appendLog('SYS', 'FF03', msg, undefined, true);
          return false;
        }
        appendLog('SYS', 'FF03', 'Relógio pronto! Enviando blocos BCC9 (160B)...', readyAck);

        let donePromise: Promise<string | null> | null = null;
        let retries = 0;
        const MAX_RETRIES = 25;

        for (let i = 0; i < chunkFrames.length; i++) {
          if (uploadAbortedByWatchRef.current) {
            const msg = 'O relógio cancelou o recebimento do mostrador (BCCA030304).';
            setLastError(msg);
            appendLog('SYS', 'FF03', msg, undefined, true);
            return false;
          }

          // If watch requested retransmission of an earlier chunk, rewind to it
          if (missingChunkRef.current !== null) {
            const targetIdx = missingChunkRef.current;
            missingChunkRef.current = null;
            if (targetIdx < chunkFrames.length && retries < MAX_RETRIES) {
              retries++;
              appendLog(
                'SYS',
                'FF03',
                `Relógio pediu reenvio a partir do bloco ${targetIdx + 1}/${chunkFrames.length} (tentativa ${retries})`,
              );
              i = targetIdx - 1;
              await sleep(40);
              continue;
            }
          }

          if (i === chunkFrames.length - 1) {
            donePromise = waitForNotificationPrefix('BCCA03', 4000);
          }

          const res = await sendRawBytesSilent(chunkFrames[i]);
          if (!res.ok) {
            cancelPendingAckWaiter();
            const msg = `Falha no pacote ${i + 1}/${chunkFrames.length}: ${res.error ?? 'erro BLE'}`;
            setLastError(msg);
            appendLog('TX', 'FF02', msg, undefined, true);
            return false;
          }

          if (i % 10 === 0 || i === chunkFrames.length - 1) {
            setUploadProgress(Math.round(((i + 1) / chunkFrames.length) * 100));
          }
          await sleep(25);
        }

        if (donePromise) {
          const doneAck = await donePromise;
          if (doneAck?.startsWith('BCCA030300')) {
            appendLog('SYS', 'FF03', 'Integridade 100% confirmada pelo relógio (BCCA030300).', doneAck);
          } else if (doneAck) {
            const msg = `Relógio retornou erro na verificação final (${doneAck}).`;
            setLastError(msg);
            appendLog('SYS', 'FF03', msg, doneAck, true);
            return false;
          } else {
            appendLog('SYS', 'FF03', 'Sem resposta BCCA03 final — tentando confirmar mesmo assim...', undefined, true);
          }
        }

        await sleep(100);
        const commitRes = await sendRawBytesSilent(commitFrame);
        if (commitRes.ok) {
          appendLog('TX', 'FF02', 'Mostrador enviado e aplicado com sucesso!');
          return true;
        }

        const msg = `Falha ao confirmar mostrador (BCCA): ${commitRes.error ?? 'erro BLE'}`;
        setLastError(msg);
        appendLog('TX', 'FF02', msg, undefined, true);
        return false;
      } finally {
        cancelPendingAckWaiter();
        missingChunkRef.current = null;
        uploadAbortedByWatchRef.current = false;
        isUploadingRef.current = false;
        setUploadProgress(null);
        setUploadingName(null);
      }
    },
    [
      appendLog,
      cancelPendingAckWaiter,
      isNativeApp,
      sendRawBytesSilent,
      waitForNotificationPrefix,
    ],
  );

  const startSniffing = useCallback(() => {
    setLastSniffedHex(null);
    setIsSniffing(true);
    appendLog('SYS', 'SNIFFER', 'Aguardando próximo pacote diferente de BC48...');
  }, [appendLog]);

  const cancelSniffing = useCallback(() => {
    setIsSniffing(false);
    appendLog('SYS', 'SNIFFER', 'Modo aprendizado cancelado.');
  }, [appendLog]);

  const clearSniffedHex = useCallback(() => setLastSniffedHex(null), []);

  useEffect(() => {
    return () => {
      cancelPendingAckWaiter();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (isNativeApp && nativeDeviceIdRef.current && nativeConnectedRef.current) {
        void BleClient.disconnect(nativeDeviceIdRef.current);
        return;
      }
      cleanupWebCharacteristics();
      const device = webDeviceRef.current;
      if (device?.gatt?.connected) {
        device.gatt.disconnect();
      }
    };
    // Run only on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    isSupported,
    isNativeApp,
    status,
    deviceName,
    lastError,
    lastHeartbeatAt,
    lastHeartbeatHex,
    logs,
    isSniffing,
    lastSniffedHex,
    uploadProgress,
    uploadingName,
    connect,
    disconnect,
    sendHexCommand,
    uploadWatchface,
    startSniffing,
    cancelSniffing,
    clearSniffedHex,
    appendLog,
    clearLogs,
  };
}
