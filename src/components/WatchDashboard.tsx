import { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Loader2,
  Palette,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Smartphone,
  Sparkles,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { REAL_TX_COMMANDS } from '../constants/ble';
import type {
  QuickCommandsConfig,
  TriggerActionType,
  WatchTrigger,
  WatchfaceOption,
} from '../types/watch';
import { buildSyncTimePacket, buildUa3Packet } from '../utils/hex';
import { WatchfaceStudio } from './WatchfaceStudio';

export type DashboardSection = 'device' | 'watchfaces' | 'automations';

interface WatchDashboardProps {
  section: DashboardSection;
  isConnected: boolean;
  triggers: WatchTrigger[];
  quickCommands: QuickCommandsConfig;
  isSniffing: boolean;
  lastSniffedHex: string | null;
  uploadProgress: number | null;
  uploadingName: string | null;
  onSendHex: (hex: string) => Promise<boolean>;
  onUploadWatchface: (binary: Uint8Array, label?: string) => Promise<boolean>;
  onUpdateQuickCommands: (next: QuickCommandsConfig) => void;
  onTestTrigger: (trigger: WatchTrigger) => void;
  onUpdateTrigger: (id: string, patch: Partial<WatchTrigger>) => void;
  onAddTrigger: (trigger: Omit<WatchTrigger, 'id' | 'triggerCount'>) => void;
  onStartSniffing: () => void;
  onCancelSniffing: () => void;
  onClearSniffedHex: () => void;
  onNavigateSection: (section: DashboardSection) => void;
}

const FIND_WATCH_CANDIDATE_OPCODES = [0x6a, 0x44, 0x45, 0x50, 0x51, 0x6b, 0x70, 0x20, 0x21, 0x05];
const SYNC_TIME_CANDIDATE_OPCODES = [0x01, 0x02, 0x10, 0x11, 0x30, 0x31, 0x40, 0x41];
const WATCHFACE_CANDIDATE_OPCODES = [0x74, 0x75, 0x76, 0x77, 0x80, 0x81, 0x82, 0x83];

type CalibrationTarget =
  | { type: 'findWatch'; label: string }
  | { type: 'syncTime'; label: string }
  | { type: 'watchface'; id: string; label: string };

function WatchfaceDial({ style }: { style: WatchfaceOption['style'] }) {
  switch (style) {
    case 'digital':
      return (
        <div className="flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-bold tracking-tight text-white">21:41</span>
          <span className="text-[10px] font-medium uppercase tracking-widest text-zinc-200">DOM 13</span>
        </div>
      );
    case 'sport':
      return (
        <div className="flex flex-col items-center justify-center gap-0.5">
          <span className="font-mono text-base font-extrabold text-emerald-300">21:41</span>
          <div className="flex items-center gap-1.5 text-[9px] text-zinc-400">
            <span>♥ 76</span>
            <span>• 5.4k</span>
          </div>
        </div>
      );
    case 'analog':
      return (
        <div className="relative flex h-11 w-11 items-center justify-center rounded-full border-2 border-amber-400/70 bg-zinc-900">
          <span className="absolute h-3.5 w-0.5 origin-bottom -translate-y-1.5 rotate-45 rounded-full bg-amber-300" />
          <span className="absolute h-2.5 w-0.5 origin-bottom -translate-y-1 -rotate-12 rounded-full bg-zinc-100" />
          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        </div>
      );
    case 'minimal':
      return (
        <div className="flex flex-col items-center justify-center">
          <span className="text-base font-light tracking-widest text-zinc-100">21 41</span>
          <span className="mt-1 h-0.5 w-6 rounded-full bg-cyan-400/70" />
        </div>
      );
    case 'neon':
      return (
        <div className="flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-black text-fuchsia-400">21:41</span>
          <span className="text-[9px] font-semibold tracking-widest text-cyan-300">CYBER</span>
        </div>
      );
    case 'classic':
      return (
        <div className="relative flex h-11 w-11 items-center justify-center rounded-full border border-zinc-500 bg-zinc-950">
          <span className="absolute h-3 w-0.5 origin-bottom -translate-y-1.5 rotate-90 rounded-full bg-zinc-200" />
          <span className="absolute h-4 w-0.5 origin-bottom -translate-y-2 rotate-12 rounded-full bg-cyan-400" />
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
        </div>
      );
  }
}

export function WatchDashboard({
  section,
  isConnected,
  triggers,
  quickCommands,
  isSniffing,
  lastSniffedHex,
  uploadProgress,
  uploadingName,
  onSendHex,
  onUploadWatchface,
  onUpdateQuickCommands,
  onTestTrigger,
  onUpdateTrigger,
  onAddTrigger,
  onStartSniffing,
  onCancelSniffing,
  onClearSniffedHex,
  onNavigateSection,
}: WatchDashboardProps) {
  const [selectedFaceId, setSelectedFaceId] = useState<string>('wf-1');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [expandedTriggerId, setExpandedTriggerId] = useState<string | null>(null);
  const [raiseToWakeOn, setRaiseToWakeOn] = useState<boolean>(false);
  const [raiseToWakeOpcode, setRaiseToWakeOpcode] = useState<'45' | '44' | '42'>('45');

  const [calibrating, setCalibrating] = useState<CalibrationTarget | null>(null);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [lastTestedPacket, setLastTestedPacket] = useState<string | null>(null);

  const [newBtnName, setNewBtnName] = useState('');
  const [newBtnAction, setNewBtnAction] = useState<TriggerActionType>('sound');
  const [newBtnWebhook, setNewBtnWebhook] = useState('');

  useEffect(() => {
    if (lastSniffedHex) {
      setNewBtnName('Novo Botão do Relógio');
    }
  }, [lastSniffedHex]);

  const getCandidateList = (target: CalibrationTarget) => {
    if (target.type === 'findWatch') return FIND_WATCH_CANDIDATE_OPCODES;
    if (target.type === 'syncTime') return SYNC_TIME_CANDIDATE_OPCODES;
    return WATCHFACE_CANDIDATE_OPCODES;
  };

  const handleTestNextCandidate = async () => {
    if (!calibrating) return;
    if (!isConnected) {
      setFeedback('Conecte o relógio acima primeiro para testar no pulso.');
      return;
    }

    const list = getCandidateList(calibrating);
    const opcode = list[candidateIndex % list.length];
    const packet = buildUa3Packet(opcode, [0x01]);
    setLastTestedPacket(packet);

    await onSendHex(packet);
    setCandidateIndex((prev) => prev + 1);
  };

  const handleSaveCalibrated = () => {
    if (!calibrating || !lastTestedPacket) return;

    if (calibrating.type === 'findWatch') {
      onUpdateQuickCommands({ ...quickCommands, findWatchHex: lastTestedPacket });
    } else if (calibrating.type === 'syncTime') {
      onUpdateQuickCommands({ ...quickCommands, syncTimeHex: lastTestedPacket });
    } else {
      onUpdateQuickCommands({
        ...quickCommands,
        watchfaces: quickCommands.watchfaces.map((wf) =>
          wf.id === calibrating.id ? { ...wf, hex: lastTestedPacket } : wf,
        ),
      });
    }

    setFeedback(`Pronto! "${calibrating.label}" foi salvo e já funciona com 1 toque.`);
    setCalibrating(null);
    setCandidateIndex(0);
    setLastTestedPacket(null);
  };

  const handleQuickCommand = async (hex: string, target: CalibrationTarget) => {
    if (!isConnected) {
      setFeedback('Conecte o relógio primeiro para enviar este comando.');
      return;
    }

    let packetToSend = hex.trim();
    if (target.type === 'findWatch' && !packetToSend) {
      packetToSend = REAL_TX_COMMANDS.FIND_WATCH;
    } else if (target.type === 'syncTime') {
      packetToSend =
        !packetToSend || packetToSend === 'DYNAMIC_SYNC_TIME'
          ? buildSyncTimePacket()
          : packetToSend;
    }

    if (!packetToSend) {
      setCalibrating(target);
      setCandidateIndex(0);
      setLastTestedPacket(null);
      return;
    }

    const ok = await onSendHex(packetToSend);
    if (ok) {
      setFeedback(`"${target.label}" enviado para o relógio!`);
    }
  };

  const handleSelectWatchface = async (face: WatchfaceOption) => {
    setSelectedFaceId(face.id);
    if (uploadProgress !== null) return;

    if (!isConnected) {
      setFeedback('Conecte o relógio primeiro para trocar a tela de hora.');
      return;
    }

    if (face.binUrl) {
      try {
        const resp = await fetch(face.binUrl);
        if (!resp.ok) throw new Error('Arquivo do mostrador não encontrado.');
        const buf = new Uint8Array(await resp.arrayBuffer());
        const ok = await onUploadWatchface(buf, face.name);
        setFeedback(
          ok
            ? `Mostrador "${face.name}" aplicado no seu Watch S12!`
            : `Falha ao enviar "${face.name}". Tente novamente perto do relógio.`,
        );
      } catch (err) {
        setFeedback(
          err instanceof Error ? err.message : 'Erro ao carregar mostrador.',
        );
      }
      return;
    }

    if (face.hex.trim()) {
      const ok = await onSendHex(face.hex);
      if (ok) {
        setFeedback(`Mostrador "${face.name}" aplicado!`);
      }
    }
  };

  const handleCustomBinFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadProgress !== null) return;
    if (!isConnected) {
      setFeedback('Conecte o relógio primeiro para enviar um mostrador .bin.');
      return;
    }
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const ok = await onUploadWatchface(buf, file.name);
      setFeedback(
        ok
          ? `Mostrador "${file.name}" aplicado no seu Watch S12!`
          : `Falha ao enviar "${file.name}".`,
      );
    } catch {
      setFeedback('Erro ao ler o arquivo .bin.');
    }
  };

  const handleToggleRaiseToWake = async (nextState: boolean, opcode = raiseToWakeOpcode) => {
    if (!isConnected) {
      setFeedback('Conecte o relógio primeiro para alterar "Girar o Pulso".');
      return;
    }
    const val = nextState ? '01' : '00';
    const packet = `BC${opcode}0201${val}${val}`;
    const ok = await onSendHex(packet);
    if (ok) {
      setRaiseToWakeOn(nextState);
      setFeedback(
        nextState
          ? `Girar o pulso ativado (perfil 0x${opcode}). Gire o pulso para testar!`
          : `Girar o pulso desativado (perfil 0x${opcode}).`,
      );
    }
  };

  const handleSaveNewButton = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastSniffedHex) return;

    onAddTrigger({
      name: newBtnName.trim() || 'Botão Personalizado',
      description: 'Botão configurado direto pelo relógio.',
      hex: lastSniffedHex,
      actionType: newBtnAction,
      webhookUrl: newBtnWebhook.trim(),
      webhookMethod: 'POST',
      enabled: true,
    });

    setNewBtnName('');
    setNewBtnWebhook('');
    onClearSniffedHex();
    setFeedback('Novo botão salvo com sucesso!');
  };

  const cameraTrigger =
    triggers.find((t) => t.id === 'trigger-a-0x64') ?? triggers[0];
  const findPhoneTrigger =
    triggers.find((t) => t.id === 'trigger-b-0x6a') ?? triggers[1];

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-3 rounded-2xl border border-cyan-500/35 bg-cyan-950/35 px-4 py-3 text-xs leading-relaxed text-cyan-100"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="rounded-lg p-1 text-cyan-300 hover:bg-cyan-900/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {uploadProgress !== null && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-2 rounded-2xl border border-cyan-500/40 bg-zinc-900 p-4"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-cyan-300">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Enviando {uploadingName} para o relógio…
            </span>
            <span className="font-mono font-bold text-white">{uploadProgress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
            <div
              className="h-full rounded-full bg-cyan-400 transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {calibrating && (
        <section
          aria-label="Assistente de configuração rápida"
          className="space-y-3 rounded-2xl border border-cyan-500/50 bg-cyan-950/30 p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Configuração Rápida
              </p>
              <h2 className="mt-0.5 text-sm font-semibold text-white">
                {calibrating.label}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setCalibrating(null)}
              aria-label="Fechar assistente"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-zinc-300">
            Toque em <strong>Testar no Relógio</strong>. Quando o relógio responder no pulso, toque em <strong>Funcionou! Salvar</strong>.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void handleTestNextCandidate()}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-cyan-400"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Testar no Relógio
            </button>
            {lastTestedPacket && (
              <button
                type="button"
                onClick={handleSaveCalibrated}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Funcionou! Salvar
              </button>
            )}
          </div>
        </section>
      )}

      {/* DEVICE HOME SECTION (MActivePro-style) */}
      {section === 'device' && (
        <>
          {/* Watchfaces Preview Strip */}
          <section aria-labelledby="home-faces-heading" className="space-y-3 rounded-3xl border border-zinc-800/80 bg-zinc-900/60 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                <h2 id="home-faces-heading" className="text-sm font-semibold text-zinc-100">
                  Mercado de Mostradores
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('watchfaces')}
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                Ver todos
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {quickCommands.watchfaces.slice(0, 3).map((face) => (
                <button
                  key={face.id}
                  type="button"
                  onClick={() => void handleSelectWatchface(face)}
                  className={`flex flex-col items-center gap-2 rounded-2xl border p-2.5 transition ${
                    selectedFaceId === face.id
                      ? 'border-cyan-400 bg-cyan-500/10'
                      : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex h-16 w-14 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-950">
                    <WatchfaceDial style={face.style} />
                  </div>
                  <span className="truncate text-[11px] font-medium text-zinc-200">
                    {face.name}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* MActivePro-style Feature Grid */}
          <section aria-labelledby="features-grid-heading" className="space-y-3">
            <h2 id="features-grid-heading" className="px-1 text-sm font-semibold text-zinc-300">
              Funções do Dispositivo
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  void handleQuickCommand(quickCommands.findWatchHex, {
                    type: 'findWatch',
                    label: 'Encontrar Relógio',
                  })
                }
                className="flex min-h-[76px] items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3.5 text-left transition hover:border-cyan-500/40"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-400">
                  <BellRing className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-zinc-100">Encontrar</p>
                  <p className="text-[11px] text-zinc-400">Vibrar relógio</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleQuickCommand(quickCommands.syncTimeHex, {
                    type: 'syncTime',
                    label: 'Sincronizar Hora',
                  })
                }
                className="flex min-h-[76px] items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3.5 text-left transition hover:border-violet-500/40"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-zinc-100">Sincronizar</p>
                  <p className="text-[11px] text-zinc-400">Data e hora</p>
                </div>
              </button>

              {cameraTrigger && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('automations')}
                  className="flex min-h-[76px] items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3.5 text-left transition hover:border-amber-500/40"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
                    <Camera className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-zinc-100">Câmera / Atalho</p>
                    <p className="text-[11px] text-zinc-400">
                      {cameraTrigger.triggerCount} disparos
                    </p>
                  </div>
                </button>
              )}

              {findPhoneTrigger && (
                <button
                  type="button"
                  onClick={() => onTestTrigger(findPhoneTrigger)}
                  className="flex min-h-[76px] items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3.5 text-left transition hover:border-emerald-500/40"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                    <Smartphone className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-zinc-100">Achar Celular</p>
                    <p className="text-[11px] text-zinc-400">Testar alarme</p>
                  </div>
                </button>
              )}
            </div>
          </section>

          {/* MActivePro-style Settings List */}
          <section aria-labelledby="settings-list-heading" className="overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900/70">
            <h2 id="settings-list-heading" className="sr-only">
              Configurações rápidas
            </h2>

            {/* Raise to Wake (Girar o Pulso para Acender a Tela) */}
            <div className="space-y-2.5 border-b border-zinc-800/80 px-4 py-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-zinc-100">
                      Girar o pulso para acender
                    </p>
                    <p className="text-xs text-zinc-400">
                      Acende a tela ao levantar o braço
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={raiseToWakeOn}
                  onClick={() => void handleToggleRaiseToWake(!raiseToWakeOn)}
                  className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition ${
                    raiseToWakeOn ? 'bg-cyan-500' : 'bg-zinc-700'
                  }`}
                >
                  <span className="sr-only">Alternar girar o pulso para acender</span>
                  <span
                    className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                      raiseToWakeOn ? 'translate-x-7' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Perfil do firmware:</span>
                {(['45', '44', '42'] as const).map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => {
                      setRaiseToWakeOpcode(op);
                      if (isConnected) {
                        void handleToggleRaiseToWake(true, op);
                      }
                    }}
                    className={`min-h-[30px] rounded-lg border px-2 font-mono transition ${
                      raiseToWakeOpcode === op
                        ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    0x{op}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateSection('automations')}
              className="flex min-h-[56px] w-full items-center justify-between border-b border-zinc-800/80 px-4 py-3 text-left transition hover:bg-zinc-800/50"
            >
              <span className="flex items-center gap-3 text-sm font-medium text-zinc-100">
                <Bell className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                Botões do Relógio e Atalhos iOS
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                {triggers.length} configurados
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('watchfaces')}
              className="flex min-h-[56px] w-full items-center justify-between px-4 py-3 text-left transition hover:bg-zinc-800/50"
            >
              <span className="flex items-center gap-3 text-sm font-medium text-zinc-100">
                <Sparkles className="h-4 w-4 text-violet-400" aria-hidden="true" />
                Configuração de Mostradores
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                {quickCommands.watchfaces.length} estilos
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          </section>
        </>
      )}

      {/* WATCHFACES GALLERY SECTION */}
      {section === 'watchfaces' && (
        <div className="space-y-6">
          <WatchfaceStudio
            isConnected={isConnected}
            isUploading={uploadProgress !== null}
            onUploadWatchface={onUploadWatchface}
            onFeedback={setFeedback}
          />

          <section aria-labelledby="watchfaces-gallery-heading" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 id="watchfaces-gallery-heading" className="text-base font-semibold text-zinc-100">
                  Mostradores Prontos
                </h2>
                <p className="text-xs text-zinc-400">
                  Ou aplique um mostrador pronto / arquivo .bin salvo.
                </p>
              </div>
              <Sparkles className="h-5 w-5 text-cyan-400" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {quickCommands.watchfaces.map((face) => (
                <button
                  key={face.id}
                  type="button"
                  aria-pressed={selectedFaceId === face.id}
                  disabled={uploadProgress !== null}
                  onClick={() => void handleSelectWatchface(face)}
                  className={`flex flex-col items-center gap-3 rounded-3xl border p-4 text-center transition disabled:cursor-not-allowed disabled:opacity-55 ${
                    selectedFaceId === face.id
                      ? 'border-cyan-400 bg-cyan-500/10 shadow-lg shadow-cyan-950/30'
                      : 'border-zinc-800 bg-zinc-900/75 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex h-24 w-20 items-center justify-center rounded-2xl border-2 border-zinc-700 bg-zinc-950 shadow-inner">
                    <WatchfaceDial style={face.style} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-zinc-100">{face.name}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {face.binUrl || face.hex
                        ? `Aplicar${face.sizeLabel ? ` (${face.sizeLabel})` : ''}`
                        : 'Aguardando pacote'}
                    </p>
                  </div>
                </button>
              ))}
            </div>

            <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/50 px-4 py-3 text-xs font-semibold text-zinc-200 transition hover:border-cyan-500/50 hover:bg-zinc-900 focus-within:outline-2 focus-within:outline-cyan-400 focus-within:outline-offset-2">
              <Upload className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              <span>Enviar outro mostrador (.bin BCSDIAL)</span>
              <input
                type="file"
                accept=".bin"
                disabled={uploadProgress !== null}
                onChange={(e) => void handleCustomBinFile(e)}
                className="sr-only"
              />
            </label>
          </section>
        </div>
      )}

      {/* AUTOMATIONS / WATCH BUTTONS SECTION */}
      {section === 'automations' && (
        <section aria-labelledby="automations-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="automations-heading" className="text-base font-semibold text-zinc-100">
                Botões do Relógio
              </h2>
              <p className="text-xs text-zinc-400">
                Configure o que o iPhone executa ao apertar o relógio.
              </p>
            </div>

            {isSniffing ? (
              <button
                type="button"
                onClick={onCancelSniffing}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200"
              >
                <Radio className="h-3.5 w-3.5 animate-pulse text-amber-400" aria-hidden="true" />
                Aperte no relógio… (Cancelar)
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartSniffing}
                disabled={!isConnected}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Aprender Botão
              </button>
            )}
          </div>

          {lastSniffedHex && (
            <form
              onSubmit={handleSaveNewButton}
              className="space-y-3 rounded-2xl border border-cyan-500/50 bg-cyan-950/25 p-4"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-cyan-200">
                  Botão detectado! Configure abaixo:
                </p>
                <button
                  type="button"
                  onClick={onClearSniffedHex}
                  aria-label="Cancelar"
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="auto-btn-name" className="block text-xs font-medium text-zinc-300">
                    Nome do Botão
                  </label>
                  <input
                    id="auto-btn-name"
                    type="text"
                    required
                    value={newBtnName}
                    onChange={(e) => setNewBtnName(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="auto-btn-action" className="block text-xs font-medium text-zinc-300">
                    Ação
                  </label>
                  <select
                    id="auto-btn-action"
                    value={newBtnAction}
                    onChange={(e) => setNewBtnAction(e.target.value as TriggerActionType)}
                    className="min-h-[44px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                  >
                    <option value="sound">Tocar Alarme no iPhone</option>
                    <option value="webhook">Disparar Atalho / Link</option>
                    <option value="both">Alarme + Atalho</option>
                  </select>
                </div>
              </div>
              {(newBtnAction === 'webhook' || newBtnAction === 'both') && (
                <div className="space-y-1">
                  <label htmlFor="auto-btn-url" className="block text-xs font-medium text-zinc-300">
                    Link do Atalho / Automação
                  </label>
                  <input
                    id="auto-btn-url"
                    type="url"
                    value={newBtnWebhook}
                    onChange={(e) => setNewBtnWebhook(e.target.value)}
                    placeholder="https://..."
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="min-h-[44px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                  />
                </div>
              )}
              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-zinc-950 hover:bg-cyan-400"
              >
                Salvar Botão
              </button>
            </form>
          )}

          <div className="space-y-3">
            {triggers.map((trigger, index) => {
              const isExpanded = expandedTriggerId === trigger.id;
              const nameId = `auto-name-${trigger.id}`;
              const actionId = `auto-action-${trigger.id}`;
              const urlId = `auto-url-${trigger.id}`;
              const isSound = trigger.actionType === 'sound' || trigger.actionType === 'both';
              const isWebhook = trigger.actionType === 'webhook' || trigger.actionType === 'both';

              return (
                <article
                  key={trigger.id}
                  className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/75"
                >
                  <div className="flex items-center justify-between gap-3 p-4">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedTriggerId(isExpanded ? null : trigger.id)
                      }
                      className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-cyan-400">
                        {index === 0 ? (
                          <Camera className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <Smartphone className="h-5 w-5" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-zinc-100">
                          {trigger.name}
                        </h3>
                        <p className="inline-flex items-center gap-1 text-xs text-zinc-400">
                          {isSound && <Volume2 className="h-3 w-3 text-emerald-400" aria-hidden="true" />}
                          <span>{trigger.triggerCount} acionamentos • Toque para editar</span>
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onTestTrigger(trigger)}
                      className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
                    >
                      <Play className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                      Testar
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="space-y-3 border-t border-zinc-800/80 bg-zinc-950/50 p-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label htmlFor={nameId} className="block text-xs font-medium text-zinc-400">
                            Nome
                          </label>
                          <input
                            id={nameId}
                            type="text"
                            value={trigger.name}
                            onChange={(e) => onUpdateTrigger(trigger.id, { name: e.target.value })}
                            className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                          />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={actionId} className="block text-xs font-medium text-zinc-400">
                            O que fazer ao apertar
                          </label>
                          <select
                            id={actionId}
                            value={trigger.actionType}
                            onChange={(e) =>
                              onUpdateTrigger(trigger.id, {
                                actionType: e.target.value as TriggerActionType,
                              })
                            }
                            className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                          >
                            <option value="sound">Tocar Alarme no iPhone</option>
                            <option value="webhook">Executar Atalho / Link</option>
                            <option value="both">Alarme + Atalho / Link</option>
                            <option value="log">Apenas Contar</option>
                          </select>
                        </div>
                      </div>

                      {isWebhook && (
                        <div className="space-y-1">
                          <label htmlFor={urlId} className="block text-xs font-medium text-zinc-400">
                            Link do Atalho / Automação
                          </label>
                          <input
                            id={urlId}
                            type="url"
                            value={trigger.webhookUrl}
                            onChange={(e) =>
                              onUpdateTrigger(trigger.id, { webhookUrl: e.target.value })
                            }
                            placeholder="https://..."
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
