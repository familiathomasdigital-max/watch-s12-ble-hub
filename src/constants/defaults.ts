import { KNOWN_PACKETS } from './ble';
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
  findWatchHex: '',
  syncTimeHex: '',
  watchfaces: [
    { id: 'wf-1', name: 'Digital Clássica', style: 'digital', hex: '' },
    { id: 'wf-2', name: 'Esportiva Pro', style: 'sport', hex: '' },
    { id: 'wf-3', name: 'Analógica Ouro', style: 'analog', hex: '' },
    { id: 'wf-4', name: 'Minimalista', style: 'minimal', hex: '' },
    { id: 'wf-5', name: 'Neon Cyber', style: 'neon', hex: '' },
    { id: 'wf-6', name: 'Executiva', style: 'classic', hex: '' },
  ],
};

export const DEFAULT_TX_FAVORITES: TxFavorite[] = [
  {
    id: 'fav-probe-01',
    label: 'Probe 0x01',
    hex: 'BC0101010001',
    note: 'Teste base Opcode 0x01 em FF02',
  },
  {
    id: 'fav-probe-02',
    label: 'Probe 0x02',
    hex: 'BC0201010001',
    note: 'Teste base Opcode 0x02 em FF02',
  },
  {
    id: 'fav-probe-vibrate-44',
    label: 'Probe 0x44',
    hex: 'BC4401010001',
    note: 'Candidato a alerta/vibração Bluetrum',
  },
  {
    id: 'fav-probe-find-6a',
    label: 'Eco 0x6A',
    hex: 'BC6A03010101',
    note: 'Espelho do pacote Encontrar',
  },
];
