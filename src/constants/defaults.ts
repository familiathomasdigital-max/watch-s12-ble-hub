import { KNOWN_PACKETS, REAL_TX_COMMANDS } from './ble';
import type { QuickCommandsConfig, TxFavorite, WatchTrigger } from '../types/watch';

export const DEFAULT_TRIGGERS: WatchTrigger[] = [
  {
    id: 'trigger-a-0x64',
    name: 'Botão Câmera / Atalho',
    description: 'Acionado pelo botão de controle remoto do relógio.',
    hex: KNOWN_PACKETS.TRIGGER_A,
    actionType: 'webhook',
    webhookUrl: '',
    webhookMethod: 'POST',
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
  {
    id: 'trigger-b-0x6a',
    name: 'Botão Encontrar Celular',
    description: 'Faz o iPhone tocar um alerta sonoro para você encontrá-lo.',
    hex: KNOWN_PACKETS.TRIGGER_B,
    actionType: 'sound',
    webhookUrl: '',
    webhookMethod: 'POST',
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
];

export const DEFAULT_QUICK_COMMANDS: QuickCommandsConfig = {
  findWatchHex: REAL_TX_COMMANDS.FIND_WATCH,
  syncTimeHex: 'DYNAMIC_SYNC_TIME',
  watchfaces: [
    {
      id: 'wf-1',
      name: 'Preto Minimal',
      style: 'digital',
      hex: '',
      binUrl: './watchfaces/minimal-white.bin',
      sizeLabel: '28 KB',
    },
    {
      id: 'wf-2',
      name: 'Mostrador 2',
      style: 'sport',
      hex: '',
      binUrl: './watchfaces/dial-1.bin',
      sizeLabel: '135 KB',
    },
    {
      id: 'wf-3',
      name: 'Mostrador 3',
      style: 'minimal',
      hex: '',
      binUrl: './watchfaces/dial-3.bin',
      sizeLabel: '112 KB',
    },
  ],
};

export const DEFAULT_TX_FAVORITES: TxFavorite[] = [
  {
    id: 'fav-find-watch',
    label: 'Vibrar Relógio',
    hex: REAL_TX_COMMANDS.FIND_WATCH,
    note: 'Comando real MActivePro (Encontrar)',
  },
  {
    id: 'fav-fw',
    label: 'Ver Firmware',
    hex: REAL_TX_COMMANDS.QUERY_FIRMWARE,
    note: 'Consulta versão (NJ-LJ5-2.2.1)',
  },
  {
    id: 'fav-hb',
    label: 'Pedir Status',
    hex: REAL_TX_COMMANDS.QUERY_HEARTBEAT,
    note: 'Solicita heartbeat BC48',
  },
  {
    id: 'fav-model',
    label: 'Ver Modelo',
    hex: REAL_TX_COMMANDS.QUERY_MODEL,
    note: 'Consulta modelo (LJ5)',
  },
];
