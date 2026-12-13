import { useState, useRef, useCallback, useEffect } from 'react';
import {
  BLE_DEVICE_NAME_PREFIX,
  GATT_CHARACTERISTICS,
  GATT_SERVICES,
  OPTIONAL_SERVICES,
  PACKET_PREFIXES,
} from '../constants/ble';
import type { BleLogEntry, ConnectionStatus, LogDirection } from '../types/watch';
import { dataViewToHex, formatHexSpaced, hexStringToBytes } from '../utils/hex';

const MAX_LOG_ENTRIES = 150;
const MAX_RECONNECT_ATTEMPTS = 5;

export interface UseWatchBLEOptions {
  autoReconnect: boolean;
  onPacketReceived: (hex: string, channel: 'FF03' | 'AE02' | 'TELEMETRY') => void;
}

export interface UseWatchBLEReturn {
  isSupported: boolean;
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
  const isSupported = typeof navigator !== 'undefined' && Boolean(navigator.bluetooth);

  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<number | null>(null);
  const [lastHeartbeatHex, setLastHeartbeatHex] = useState<string | null>(null);
  const [logs, setLogs] = useState<BleLogEntry[]>([]);
  const [isSniffing, setIsSniffing] = useState(false);
  const [lastSniffedHex, setLastSniffedHex] = useState<string | null>(null);

  const deviceRef = useRef<BluetoothDevice | null>(null);
  const txCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const rxCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const otaRxCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
  const telemetryCharRef = useRef<BluetoothRemoteGATTCharacteristic | null>(null);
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

  const handleCharacteristicValueChanged = useCallback(
    (channel: 'FF03' | 'AE02' | 'TELEMETRY') => (event: Event) => {
      const target = event.target as BluetoothRemoteGATTCharacteristic | null;
      if (!target?.value) return;

      const hex = dataViewToHex(target.value);
      if (!hex) return;

      // Heartbeat packets (BC48...) are logged as HB and do not trigger actions or sniffer
      if (hex.startsWith(PACKET_PREFIXES.HEARTBEAT)) {
        setLastHeartbeatAt(Date.now());
        setLastHeartbeatHex(hex);
        appendLog('HB', channel, 'Heartbeat / Keep-Alive recebido', hex);
        return;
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

  const setupGattConnection = useCallback(
    async (device: BluetoothDevice) => {
      if (!device.gatt) {
        throw new Error('Dispositivo não expõe servidor GATT.');
      }

      const server = await device.gatt.connect();
      appendLog('SYS', 'GATT', `Conectado a ${device.name || 'Dispositivo BLE'}`);

      // 1. Primary Service (000001ff...)
      const primaryService = await server.getPrimaryService(GATT_SERVICES.PRIMARY);
      const txChar = await primaryService.getCharacteristic(GATT_CHARACTERISTICS.TX);
      const rxChar = await primaryService.getCharacteristic(GATT_CHARACTERISTICS.RX);

      txCharRef.current = txChar;
      rxCharRef.current = rxChar;

      const onFf03 = handleCharacteristicValueChanged('FF03');
      rxChar.addEventListener('characteristicvaluechanged', onFf03);
      await rxChar.startNotifications();
      appendLog('SYS', 'FF03', 'Notificações ativadas (Notify 0x2902)');

      // 2. Optional Secondary OTA RX (AE02) for packet discovery (Read/Notify only — never write AE01!)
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
        // Optional channel; ignore if unavailable
      }

      // 3. Optional Extended Telemetry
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
        // Optional channel; ignore if unavailable
      }

      reconnectAttemptRef.current = 0;
      setStatus('connected');
      setLastError(null);
    },
    [appendLog, handleCharacteristicValueChanged],
  );

  const handleDisconnected = useCallback(() => {
    txCharRef.current = null;
    rxCharRef.current = null;
    otaRxCharRef.current = null;
    telemetryCharRef.current = null;

    if (manualDisconnectRef.current) {
      setStatus('disconnected');
      appendLog('SYS', 'BLE', 'Desconectado manualmente.');
      return;
    }

    const device = deviceRef.current;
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
        await setupGattConnection(device);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao reconectar';
        appendLog('SYS', 'BLE', `Falha na reconexão: ${msg}`, undefined, true);
        handleDisconnected();
      }
    }, delayMs);
  }, [appendLog, setupGattConnection]);

  const connect = useCallback(
    async (acceptAllFallback = false) => {
      if (!navigator.bluetooth) {
        setLastError('Web Bluetooth API não disponível neste navegador.');
        return;
      }

      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      manualDisconnectRef.current = false;
      reconnectAttemptRef.current = 0;
      setStatus('connecting');
      setLastError(null);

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

        if (deviceRef.current && deviceRef.current !== device) {
          deviceRef.current.removeEventListener('gattserverdisconnected', handleDisconnected);
        }

        deviceRef.current = device;
        setDeviceName(device.name || 'Relógio S12');
        device.addEventListener('gattserverdisconnected', handleDisconnected);

        await setupGattConnection(device);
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
    [appendLog, handleDisconnected, setupGattConnection],
  );

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    const device = deviceRef.current;
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    } else {
      setStatus('disconnected');
    }
    txCharRef.current = null;
  }, []);

  const sendHexCommand = useCallback(
    async (hexInput: string): Promise<boolean> => {
      const txChar = txCharRef.current;
      if (!txChar || !deviceRef.current?.gatt?.connected) {
        const msg = 'Conecte o relógio antes de enviar comandos para FF02.';
        setLastError(msg);
        appendLog('TX', 'FF02', msg, undefined, true);
        return false;
      }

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
        // Fallback to writeValueWithResponse / writeValue if writeWithoutResponse is rejected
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
    [appendLog],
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
      const device = deviceRef.current;
      if (device) {
        device.removeEventListener('gattserverdisconnected', handleDisconnected);
        if (device.gatt?.connected) {
          device.gatt.disconnect();
        }
      }
    };
  }, [handleDisconnected]);

  return {
    isSupported,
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
    startSniffing,
    cancelSniffing,
    clearSniffedHex,
    appendLog,
    clearLogs,
  };
}
