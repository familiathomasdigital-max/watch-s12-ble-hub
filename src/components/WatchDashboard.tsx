import { useEffect, useState } from 'react';
import {
  BellRing,
  Camera,
  Check,
  Clock,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Smartphone,
  Sparkles,
  Volume2,
  Watch,
  X,
} from 'lucide-react';
import type {
  QuickCommandsConfig,
  TriggerActionType,
  WatchTrigger,
  WatchfaceOption,
} from '../types/watch';
import { buildUa3Packet } from '../utils/hex';

interface WatchDashboardProps {
  isConnected: boolean;
  triggers: WatchTrigger[];
  quickCommands: QuickCommandsConfig;
  isSniffing: boolean;
  lastSniffedHex: string | null;
  onSendHex: (hex: string) => Promise<boolean>;
  onUpdateQuickCommands: (next: QuickCommandsConfig) => void;
  onTestTrigger: (trigger: WatchTrigger) => void;
  onUpdateTrigger: (id: string, patch: Partial<WatchTrigger>) => void;
  onAddTrigger: (trigger: Omit<WatchTrigger, 'id' | 'triggerCount'>) => void;
  onStartSniffing: () => void;
  onCancelSniffing: () => void;
  onClearSniffedHex: () => void;
}

// Safe candidate opcodes to try for Find Watch / Sync Time / Watchfaces on FF02
const FIND_WATCH_CANDIDATE_OPCODES = [0x6a, 0x44, 0x45, 0x50, 0x51, 0x6b, 0x70, 0x20, 0x21, 0x05];
const SYNC_TIME_CANDIDATE_OPCODES = [0x01, 0x02, 0x10, 0x11, 0x30, 0x31, 0x40, 0x41];
const WATCHFACE_CANDIDATE_OPCODES = [0x74, 0x75, 0x76, 0x77, 0x80, 0x81, 0x82, 0x83];

type CalibrationTarget =
  | { type: 'findWatch'; label: string }
  | { type: 'syncTime'; label: string }
  | { type: 'watchface'; id: string; label: string };

function WatchfacePreview({
  option,
  isActive,
  isConfigured,
  isConnected,
  onSelect,
}: {
  option: WatchfaceOption;
  isActive: boolean;
  isConfigured: boolean;
  isConnected: boolean;
  onSelect: () => void;
}) {
  const renderDial = () => {
    switch (option.style) {
      case 'digital':
        return (
          <div className="flex flex-col items-center justify-center">
            <span className="font-mono text-lg font-bold tracking-tight text-cyan-300">
              20:06
            </span>
            <span className="text-[10px] uppercase tracking-widest text-zinc-400">
              DOM 13
            </span>
          </div>
        );
      case 'sport':
        return (
          <div className="flex flex-col items-center justify-center gap-0.5">
            <span className="font-mono text-base font-extrabold text-emerald-300">
              20:06
            </span>
            <div className="flex items-center gap-1.5 text-[9px] text-zinc-400">
              <span>♥ 78</span>
              <span>• 4.2k</span>
            </div>
          </div>
        );
      case 'analog':
        return (
          <div className="relative flex h-11 w-11 items-center justify-center rounded-full border-2 border-amber-400/60 bg-zinc-900">
            <span className="absolute h-3.5 w-0.5 origin-bottom -translate-y-1.5 rotate-45 rounded-full bg-amber-300" />
            <span className="absolute h-2.5 w-0.5 origin-bottom -translate-y-1 -rotate-12 rounded-full bg-zinc-100" />
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
          </div>
        );
      case 'minimal':
        return (
          <div className="flex flex-col items-center justify-center">
            <span className="text-base font-light tracking-widest text-zinc-100">
              20 06
            </span>
            <span className="mt-1 h-0.5 w-6 rounded-full bg-cyan-400/70" />
          </div>
        );
    }
  };

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex flex-col items-center gap-2.5 rounded-2xl border p-3 text-center transition ${
        isActive
          ? 'border-cyan-400 bg-cyan-500/10 shadow-md shadow-cyan-950/40'
          : 'border-zinc-800 bg-zinc-900/75 hover:border-zinc-700 hover:bg-zinc-900'
      }`}
    >
      <div className="flex h-20 w-16 items-center justify-center rounded-2xl border-2 border-zinc-700 bg-zinc-950 shadow-inner">
        {renderDial()}
      </div>

      <div className="space-y-0.5">
        <p className="text-xs font-semibold text-zinc-100">{option.name}</p>
        <p className="text-[11px] text-zinc-400">
          {!isConfigured
            ? 'Toque para configurar'
            : isConnected
              ? 'Toque para aplicar'
              : 'Conecte para aplicar'}
        </p>
      </div>
    </button>
  );
}

export function WatchDashboard({
  isConnected,
  triggers,
  quickCommands,
  isSniffing,
  lastSniffedHex,
  onSendHex,
  onUpdateQuickCommands,
  onTestTrigger,
  onUpdateTrigger,
  onAddTrigger,
  onStartSniffing,
  onCancelSniffing,
  onClearSniffedHex,
}: WatchDashboardProps) {
  const [selectedFaceId, setSelectedFaceId] = useState<string>('wf-1');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Guided 1-tap calibration wizard state (zero hex shown to user)
  const [calibrating, setCalibrating] = useState<CalibrationTarget | null>(null);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [lastTestedPacket, setLastTestedPacket] = useState<string | null>(null);

  // Easy "Add Watch Button" state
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

  const startCalibration = (target: CalibrationTarget) => {
    setCalibrating(target);
    setCandidateIndex(0);
    setLastTestedPacket(null);
    setFeedback(null);
  };

  const handleQuickCommand = async (
    hex: string,
    target: CalibrationTarget,
  ) => {
    if (!hex.trim()) {
      startCalibration(target);
      return;
    }
    if (!isConnected) {
      setFeedback('Conecte o relógio primeiro para usar este controle.');
      return;
    }
    const ok = await onSendHex(hex);
    if (ok) {
      setFeedback(`"${target.label}" enviado para o relógio!`);
    }
  };

  const handleSelectWatchface = async (face: WatchfaceOption) => {
    setSelectedFaceId(face.id);
    if (!face.hex.trim()) {
      startCalibration({
        type: 'watchface',
        id: face.id,
        label: `Mostrador ${face.name}`,
      });
      return;
    }
    if (!isConnected) {
      setFeedback('Conecte o relógio para aplicar este mostrador.');
      return;
    }
    const ok = await onSendHex(face.hex);
    if (ok) {
      setFeedback(`Mostrador "${face.name}" aplicado!`);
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
    setFeedback('Novo botão do relógio salvo com sucesso!');
  };

  return (
    <div className="space-y-6">
      {/* Friendly Feedback Banner */}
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

      {/* Guided 1-Tap Calibration Wizard (No Hex Required!) */}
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
                Descobrir comando para: {calibrating.label}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setCalibrating(null)}
              aria-label="Fechar assistente"
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-xs leading-relaxed text-zinc-300">
            Olhe para o relógio no seu pulso e toque em <strong>Testar no Relógio</strong>. Quando o relógio responder (vibrar ou mudar a tela), toque em <strong>Funcionou! Salvar</strong>.
          </p>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void handleTestNextCandidate()}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-zinc-950 transition hover:bg-cyan-400"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {lastTestedPacket
                ? `Testar Próximo (${candidateIndex}/${getCandidateList(calibrating).length})`
                : 'Testar no Relógio'}
            </button>

            {lastTestedPacket && (
              <button
                type="button"
                onClick={handleSaveCalibrated}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Funcionou! Salvar
              </button>
            )}
          </div>
        </section>
      )}

      {/* Quick Watch Actions */}
      <section aria-labelledby="quick-actions-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="quick-actions-heading" className="text-base font-semibold text-zinc-100">
            Controles do Relógio
          </h2>
          <span className="text-xs text-zinc-400">
            {isConnected ? 'Conectado ao pulso' : 'Conecte acima para enviar'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              void handleQuickCommand(quickCommands.findWatchHex, {
                type: 'findWatch',
                label: 'Encontrar Relógio',
              })
            }
            className="flex min-h-[88px] flex-col items-start justify-between rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 text-left transition hover:border-cyan-500/40 hover:bg-zinc-900"
          >
            <div className="flex w-full items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                <BellRing className="h-4 w-4" aria-hidden="true" />
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  quickCommands.findWatchHex
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {quickCommands.findWatchHex ? 'Pronto' : 'Configurar'}
              </span>
            </div>
            <div className="mt-2">
              <p className="text-sm font-semibold text-zinc-100">Encontrar Relógio</p>
              <p className="text-xs text-zinc-400">Fazer o pulso vibrar</p>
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
            className="flex min-h-[88px] flex-col items-start justify-between rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 text-left transition hover:border-cyan-500/40 hover:bg-zinc-900"
          >
            <div className="flex w-full items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  quickCommands.syncTimeHex
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {quickCommands.syncTimeHex ? 'Pronto' : 'Configurar'}
              </span>
            </div>
            <div className="mt-2">
              <p className="text-sm font-semibold text-zinc-100">Sincronizar Hora</p>
              <p className="text-xs text-zinc-400">Ajustar data e relógio</p>
            </div>
          </button>
        </div>
      </section>

      {/* Watchfaces Gallery */}
      <section aria-labelledby="watchfaces-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="watchfaces-heading" className="text-base font-semibold text-zinc-100">
              Tela de Hora (Watchfaces)
            </h2>
            <p className="text-xs text-zinc-400">
              Toque em um mostrador para aplicar ou configurar no seu relógio.
            </p>
          </div>
          <Sparkles className="h-4 w-4 text-cyan-400" aria-hidden="true" />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {quickCommands.watchfaces.map((face) => (
            <WatchfacePreview
              key={face.id}
              option={face}
              isActive={selectedFaceId === face.id}
              isConfigured={Boolean(face.hex.trim())}
              isConnected={isConnected}
              onSelect={() => void handleSelectWatchface(face)}
            />
          ))}
        </div>

        <p className="flex items-center gap-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-3.5 py-2.5 text-xs text-zinc-400">
          <Watch className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
          <span>
            Dica: você pode alternar entre os mostradores salvos no relógio usando o assistente acima.
          </span>
        </p>
      </section>

      {/* Consumer-Friendly Watch Buttons / Shortcuts */}
      <section aria-labelledby="buttons-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="buttons-heading" className="text-base font-semibold text-zinc-100">
              Botões do Relógio
            </h2>
            <p className="text-xs text-zinc-400">
              Personalize o que o iPhone faz quando você aperta o relógio.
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
              title={!isConnected ? 'Conecte o relógio acima para aprender um botão' : undefined}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Aprender Botão
            </button>
          )}
        </div>

        {/* Friendly New Button Form (No Hex Displayed) */}
        {lastSniffedHex && (
          <form
            onSubmit={handleSaveNewButton}
            className="space-y-3 rounded-2xl border border-cyan-500/50 bg-cyan-950/25 p-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-cyan-200">
                Botão detectado! Escolha o que ele vai fazer:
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
                <label htmlFor="easy-btn-name" className="block text-xs font-medium text-zinc-300">
                  Nome do Botão
                </label>
                <input
                  id="easy-btn-name"
                  type="text"
                  required
                  value={newBtnName}
                  onChange={(e) => setNewBtnName(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="easy-btn-action" className="block text-xs font-medium text-zinc-300">
                  Ação no Celular
                </label>
                <select
                  id="easy-btn-action"
                  value={newBtnAction}
                  onChange={(e) => setNewBtnAction(e.target.value as TriggerActionType)}
                  className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                >
                  <option value="sound">Tocar Alarme no iPhone</option>
                  <option value="webhook">Disparar Atalho iOS / Link</option>
                  <option value="both">Alarme + Atalho iOS</option>
                </select>
              </div>
            </div>

            {(newBtnAction === 'webhook' || newBtnAction === 'both') && (
              <div className="space-y-1">
                <label htmlFor="easy-btn-url" className="block text-xs font-medium text-zinc-300">
                  Link da Automação / Atalho
                </label>
                <input
                  id="easy-btn-url"
                  type="url"
                  value={newBtnWebhook}
                  onChange={(e) => setNewBtnWebhook(e.target.value)}
                  placeholder="https://..."
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600"
                />
              </div>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-zinc-950 hover:bg-cyan-400"
            >
              Salvar Botão
            </button>
          </form>
        )}

        <div className="space-y-3">
          {triggers.map((trigger, index) => {
            const nameId = `simple-name-${trigger.id}`;
            const actionId = `simple-action-${trigger.id}`;
            const urlId = `simple-url-${trigger.id}`;
            const isSound = trigger.actionType === 'sound' || trigger.actionType === 'both';
            const isWebhook = trigger.actionType === 'webhook' || trigger.actionType === 'both';

            return (
              <article
                key={trigger.id}
                className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-950 text-cyan-400">
                      {index === 0 ? (
                        <Camera className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Smartphone className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-zinc-100">{trigger.name}</h3>
                      <p className="text-xs text-zinc-400">{trigger.description}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onTestTrigger(trigger)}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
                  >
                    <Play className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                    Testar
                  </button>
                </div>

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
                      <option value="log">Desativado / Apenas Contar</option>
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
                      className="min-h-[44px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span className="inline-flex items-center gap-1.5">
                    {isSound ? (
                      <>
                        <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        Alerta sonoro ativo
                      </>
                    ) : (
                      'Pronto para disparar'
                    )}
                  </span>
                  <span>{trigger.triggerCount} acionamentos</span>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
