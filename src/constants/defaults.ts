import { KNOWN_PACKETS } from './ble';
import type { TxFavorite, WatchTrigger } from '../types/watch';

export const DEFAULT_TRIGGERS: WatchTrigger[] = [
  {
    id: 'trigger-a-0x64',
    name: 'Gatilho A — Botão Câmera / Ação 1',
    description: 'Opcode 0x64 interceptado em FF03. Ideal para disparar Atalho iOS / Webhook.',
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
    name: 'Gatilho B — Encontrar Celular / Ação 2',
    description: 'Opcode 0x6A interceptado em FF03. Toca alerta sonoro local e/ou Webhook.',
    hex: KNOWN_PACKETS.TRIGGER_B,
    actionType: 'sound',
    webhookUrl: '',
    webhookMethod: 'POST',
    enabled: true,
    triggerCount: 0,
    isBuiltin: true,
  },
];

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
