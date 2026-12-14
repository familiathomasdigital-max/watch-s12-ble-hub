export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export type TriggerActionType = 'webhook' | 'sound' | 'both' | 'log';

export type WebhookMethod = 'GET' | 'POST';

export interface WatchTrigger {
  id: string;
  name: string;
  description: string;
  hex: string;
  actionType: TriggerActionType;
  webhookUrl: string;
  webhookMethod: WebhookMethod;
  enabled: boolean;
  triggerCount: number;
  lastTriggeredAt?: number;
  isBuiltin?: boolean;
}

export interface TxFavorite {
  id: string;
  label: string;
  hex: string;
  note?: string;
}

export type LogDirection = 'RX' | 'TX' | 'HB' | 'SYS' | 'HOOK';

export interface BleLogEntry {
  id: string;
  timestamp: number;
  direction: LogDirection;
  channel: string;
  hex?: string;
  message: string;
  isError?: boolean;
}

export interface WatchfaceOption {
  id: string;
  name: string;
  style: 'digital' | 'sport' | 'analog' | 'minimal' | 'neon' | 'classic';
  hex: string;
  binUrl?: string;
  sizeLabel?: string;
}

export interface QuickCommandsConfig {
  findWatchHex: string;
  syncTimeHex: string;
  watchfaces: WatchfaceOption[];
}
