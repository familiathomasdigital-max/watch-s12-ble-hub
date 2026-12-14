/**
 * Watch S12 (UA3 / Bluetrum-Jieli) BLE Hardware & GATT Protocol Constants
 * Extracted via nRF Connect from target device "Relógio Herbert".
 */

export const BLE_DEVICE_NAME_PREFIX = 'Relógio';
export const BLE_MANUFACTURER_ID = 0xbcbc;
export const BLE_SERVICE_DATA_ID = 0x01ff;

export const GATT_SERVICES = {
  PRIMARY: '000001ff-3c17-d293-8e48-14fe2e4da212',
  OTA: '0000ae00-0000-1000-8000-00805f9b34fb',
  TELEMETRY: 'cc353442-be58-4ea2-876e-11d8d6976366',
  DEVICE_INFO: '0000180a-0000-1000-8000-00805f9b34fb',
  BATTERY: '0000180f-0000-1000-8000-00805f9b34fb',
} as const;

export const GATT_CHARACTERISTICS = {
  /** Write, Write Without Response — Phone -> Watch commands */
  TX: '0000ff02-0000-1000-8000-00805f9b34fb',
  /** Notify — Watch -> Phone events/buttons */
  RX: '0000ff03-0000-1000-8000-00805f9b34fb',
  /** Write Without Response — NEVER write untested commands here (OTA/Watchfaces) */
  OTA_TX_RESTRICTED: '0000ae01-0000-1000-8000-00805f9b34fb',
  /** Notify — Secondary OTA/Data notifications */
  OTA_RX: '0000ae02-0000-1000-8000-00805f9b34fb',
  /** Notify — Extended telemetry */
  TELEMETRY_RX: 'c551c36a-0377-4a29-9657-74ffb655a188',
} as const;

export const OPTIONAL_SERVICES: BluetoothServiceUUID[] = [
  GATT_SERVICES.PRIMARY,
  GATT_SERVICES.OTA,
  GATT_SERVICES.TELEMETRY,
  GATT_SERVICES.DEVICE_INFO,
  GATT_SERVICES.BATTERY,
];

export const PACKET_PREFIXES = {
  HEARTBEAT: 'BC48',
} as const;

export const KNOWN_PACKETS = {
  TRIGGER_A: 'BC6403010202',
  TRIGGER_B: 'BC6A03010101',
} as const;

export const REAL_TX_COMMANDS = {
  FIND_WATCH: 'AA210000F0F0F0F0',
  QUERY_FIRMWARE: 'BC3E01010000',
  QUERY_MODEL: 'BC3C01010000',
  QUERY_HEARTBEAT: 'BC4801010000',
  WATCHFACE_COMMIT: 'BCCA02010505',
} as const;

export const STORAGE_KEYS = {
  TRIGGERS: 'watch_s12_triggers_v1',
  TX_FAVORITES: 'watch_s12_tx_favorites_v1',
  AUTO_RECONNECT: 'watch_s12_auto_reconnect_v1',
  QUICK_COMMANDS: 'watch_s12_quick_commands_v3',
} as const;
