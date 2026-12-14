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
  connect: (acceptAllFallback?: boolean) => Promise<void>;
  disconnect: () => void;
  sendHexCommand: (hex: string) => Promise<boolean>;
  uploadWatchface: (
    binary: Uint8Array,
    onProgress?: (pct: number) => void,
  ) => Promise<boolean>;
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

  // Web Bluetooth refs
  const webDeviceRef = useRef<BluetoothDevice | null>(null);
  const txCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const rxCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const otaRxCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const telemetryCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);

  // Capacitor Native BLE refs
  const nativeDeviceIdRef = useRef<string | null>(null);
  const nativeConnectedRef = useRef(false);

  // Handshake waiter for dial upload (BCC803 / BCCA03)
  const ackWaiterRef = useRef<{
    prefix: string;
    resolve: (hex: string) => void;
  } | null>(null);

  const manualDisconnectRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);

  const isSniffingRef = useRef(isSniffing);
  isSniffingRef.current = isSniffing;

  const autoReconnectRef = useRef(autoReconnect);
  autoReconnectRef.current = autoReconnect;

  const onPacketReceivedRef = useRef(onPacketReceived);
  onPacketReceivedRef.current = onPacketReceived;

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

      if (ackWaiterRef.current && hex.startsWith(ackWaiterRef.current.prefix)) {
        const waiter = ackWaiterRef.current;
        ackWaiterRef.current = null;
        waiter.resolve(hex);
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

  const handleCharacteristicValueChanged = useCallback(
    (channel: 'FF03' | 'AE02' | 'TELEMETRY') => (event: Event) => {
      const target = event.target as BluetoothRemoteGATTCharacteristic | null;
      if (!target?.value) return;
      processIncomingDataView(channel, target.value);
    },
    [processIncomingDataView],
  );

  const setupNativeConnection = useCallback(
    async (deviceId: string, name?: string) => {
      await BleClient.connect(deviceId, () => {
        nativeConnectedRef.current = false;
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
          `Sinal perdido. Reconectando em ${(delayMs / 1000).toFixed(1)}s...`,
        );
        reconnectTimerRef.current = window.setTimeout(() => {
          void setupNativeConnection(deviceId, name).catch((err) => {
            const msg = err instanceof Error ? err.message : 'Erro ao reconectar';
            appendLog('SYS', 'BLE', `Falha na reconexão: ${msg}`, undefined, true);
            setStatus('disconnected');
          });
        }, delayMs);
      });

      nativeConnectedRef.current = true;
      appendLog('SYS', 'COREBT', `Conectado nativamente a ${name || deviceId}`);

      await BleClient.startNotifications(
        deviceId,
        GATT_SERVICES.PRIMARY,
        GATT_CHARACTERISTICS.RX,
        (value) => processIncomingDataView('FF03', value),
      );
      appendLog('SYS', 'FF03', 'Notificações ativadas (CoreBluetooth)');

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
    [appendLog, processIncomingDataView],
  );

  const setupWebGattConnection = useCallback(
    async (device: BluetoothDevice) => {
      if (!device.gatt) {
        throw new Error('Dispositivo não expõe servidor GATT.');
      }

      const server = await device.gatt.connect();
      appendLog('SYS', 'GATT', `Conectado a ${device.name || 'Dispositivo BLE'}`);

      const primaryService = await server.getPrimaryService(GATT_SERVICES.PRIMARY);
      const txChar = await primaryService.getCharacteristic(GATT_CHARACTERISTICS.TX);
      const rxChar = await primaryService.getCharacteristic(GATT_CHARACTERISTICS.RX);

      txCharRef.current = txChar;
      rxCharRef.current = rxChar;

      rxChar.addEventListener(
        'characteristicvaluechanged',
        handleCharacteristicValueChanged('FF03'),
      );
      await rxChar.startNotifications();
      appendLog('SYS', 'FF03', 'Notificações ativadas (Notify 0x2902)');

      try {
        const otaService = await server.getPrimaryService(GATT_SERVICES.OTA);
        const otaRxChar = await otaService.getCharacteristic(GATT_CHARACTERISTICS.OTA_RX);
        otaRxCharRef.current = otaRxChar;
        otaRxChar.addEventListener(
          'characteristicvaluechanged',
          handleCharacteristicValueChanged('AE02'),
        );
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
        telemetryChar.addEventListener(
          'characteristicvaluechanged',
          handleCharacteristicValueChanged('TELEMETRY'),
        );
        await telemetryChar.startNotifications();
        appendLog('SYS', 'TELEM', 'Telemetria estendida ativada');
      } catch {
        // Optional channel
      }

      reconnectAttemptRef.current = 0;
      setStatus('connected');
      setLastError(null);
    },
    [appendLog, handleCharacteristicValueChanged],
  );

  const handleWebDisconnected = useCallback(() => {
    txCharRef.current = null;
    rxCharRef.current = null;
    otaRxCharRef.current = null;
    telemetryCharRef.current = null;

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
  }, [appendLog, setupWebGattConnection]);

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

        if (webDeviceRef.current && webDeviceRef.current !== device) {
          webDeviceRef.current.removeEventListener(
            'gattserverdisconnected',
            handleWebDisconnected,
          );
        }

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
      setStatus('disconnected');
    }
    txCharRef.current = null;
  }, [isNativeApp]);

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
        const dataView = new DataView(bytes.buffer);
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
      withResponse = false,
    ): Promise<boolean> => {
      if (isNativeApp) {
        const deviceId = nativeDeviceIdRef.current;
        if (!deviceId || !nativeConnectedRef.current) return false;
        const dataView = new DataView(bytes.buffer);
        try {
          if (withResponse) {
            await BleClient.write(
              deviceId,
              GATT_SERVICES.PRIMARY,
              GATT_CHARACTERISTICS.TX,
              dataView,
            );
          } else {
            await BleClient.writeWithoutResponse(
              deviceId,
              GATT_SERVICES.PRIMARY,
              GATT_CHARACTERISTICS.TX,
              dataView,
            );
          }
          return true;
        } catch {
          return false;
        }
      }

      const txChar = txCharRef.current;
      if (!txChar || !webDeviceRef.current?.gatt?.connected) return false;
      try {
        if (withResponse && typeof txChar.writeValueWithResponse === 'function') {
          await txChar.writeValueWithResponse(bytes);
        } else if (typeof txChar.writeValueWithoutResponse === 'function') {
          await txChar.writeValueWithoutResponse(bytes);
        } else {
          await txChar.writeValue(bytes);
        }
        return true;
      } catch {
        return false;
      }
    },
    [isNativeApp],
  );

  const waitForNotificationPrefix = useCallback(
    (prefix: string, timeoutMs: number): Promise<string | null> => {
      return new Promise((resolve) => {
        const timer = window.setTimeout(() => {
          if (ackWaiterRef.current?.prefix === prefix) {
            ackWaiterRef.current = null;
          }
          resolve(null);
        }, timeoutMs);

        ackWaiterRef.current = {
          prefix,
          resolve: (hex) => {
            window.clearTimeout(timer);
            resolve(hex);
          },
        };
      });
    },
    [],
  );

  const uploadWatchface = useCallback(
    async (
      binary: Uint8Array,
      onProgress?: (pct: number) => void,
    ): Promise<boolean> => {
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const { startFrame, chunkFrames, commitFrame } =
        buildWatchfaceUploadFrames(binary);

      appendLog(
        'TX',
        'FF02',
        `Iniciando envio de mostrador (${binary.byteLength} bytes, ${chunkFrames.length} pacotes)...`,
      );

      // Register waiter for BCC803 BEFORE sending BCC802
      const readyPromise = waitForNotificationPrefix('BCC803', 6000);

      if (!(await sendRawBytesSilent(startFrame))) {
        ackWaiterRef.current = null;
        appendLog('TX', 'FF02', 'Falha ao iniciar envio de mostrador.', undefined, true);
        return false;
      }

      appendLog('SYS', 'FF03', 'Aguardando relógio preparar memória (BCC803)...');
      const readyAck = await readyPromise;
      if (readyAck) {
        appendLog('SYS', 'FF03', 'Relógio pronto! Enviando blocos BCC9...', readyAck);
      } else {
        appendLog('SYS', 'FF03', 'Timeout BCC803 — continuando envio...', undefined, true);
      }

      let donePromise: Promise<string | null> | null = null;

      for (let i = 0; i < chunkFrames.length; i++) {
        if (i === chunkFrames.length - 1) {
          donePromise = waitForNotificationPrefix('BCCA03', 3000);
        }
        // Use writeWithResponse every 16 chunks to flush the iOS/Bluefy BLE queue
        const syncBarrier = i % 16 === 15;
        const ok = await sendRawBytesSilent(chunkFrames[i], syncBarrier);
        if (!ok) {
          ackWaiterRef.current = null;
          appendLog(
            'TX',
            'FF02',
            `Falha no pacote ${i + 1}/${chunkFrames.length} do mostrador.`,
            undefined,
            true,
          );
          return false;
        }
        if (i % 10 === 0 || i === chunkFrames.length - 1) {
          onProgress?.(Math.round(((i + 1) / chunkFrames.length) * 100));
        }
        await sleep(20);
      }

      if (donePromise) await donePromise;
      await sleep(100);
      const committed = await sendRawBytesSilent(commitFrame);
      if (committed) {
        appendLog('TX', 'FF02', 'Mostrador enviado e aplicado com sucesso!');
      } else {
        appendLog('TX', 'FF02', 'Falha ao confirmar mostrador (BCCA).', undefined, true);
      }
      return committed;
    },
    [appendLog, sendRawBytesSilent, waitForNotificationPrefix],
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
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (isNativeApp && nativeDeviceIdRef.current && nativeConnectedRef.current) {
        void BleClient.disconnect(nativeDeviceIdRef.current);
        return;
      }
      const device = webDeviceRef.current;
      if (device) {
        device.removeEventListener('gattserverdisconnected', handleWebDisconnected);
        if (device.gatt?.connected) {
          device.gatt.disconnect();
        }
      }
    };
  }, [handleWebDisconnected, isNativeApp]);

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
