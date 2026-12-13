import { useState } from 'react';
import {
  BellRing,
  Camera,
  Clock,
  Play,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Watch,
} from 'lucide-react';
import type {
  QuickCommandsConfig,
  WatchTrigger,
  WatchfaceOption,
} from '../types/watch';

interface WatchDashboardProps {
  isConnected: boolean;
  triggers: WatchTrigger[];
  quickCommands: QuickCommandsConfig;
  onSendHex: (hex: string) => Promise<boolean>;
  onTestTrigger: (trigger: WatchTrigger) => void;
  onUpdateTrigger: (id: string, patch: Partial<WatchTrigger>) => void;
  onOpenAdvanced: () => void;
}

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
            ? 'Aguardando código'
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
  onSendHex,
  onTestTrigger,
  onUpdateTrigger,
  onOpenAdvanced,
}: WatchDashboardProps) {
  const [selectedFaceId, setSelectedFaceId] = useState<string>('wf-1');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleQuickCommand = async (hex: string, label: string) => {
    if (!hex.trim()) {
      setFeedback(
        `"${label}" ainda não está mapeado para o firmware UA3. Configure o comando na aba Avançado.`,
      );
      return;
    }
    if (!isConnected) {
      setFeedback('Conecte o relógio primeiro para enviar este comando.');
      return;
    }
    const ok = await onSendHex(hex);
    if (ok) {
      setFeedback(`Comando "${label}" enviado para o relógio!`);
    }
  };

  const handleSelectWatchface = async (face: WatchfaceOption) => {
    setSelectedFaceId(face.id);
    if (!face.hex.trim()) {
      setFeedback(
        `Mostrador "${face.name}" selecionado na prévia. Para trocar na tela física do Watch S12, mapeie o código do MActivePro na aba Avançado.`,
      );
      return;
    }
    if (!isConnected) {
      setFeedback('Conecte o relógio para aplicar este mostrador.');
      return;
    }
    const ok = await onSendHex(face.hex);
    if (ok) {
      setFeedback(`Mostrador "${face.name}" enviado para o relógio!`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Feedback Toast */}
      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-2xl border border-cyan-500/35 bg-cyan-950/35 px-4 py-3 text-xs leading-relaxed text-cyan-100"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={onOpenAdvanced}
            className="shrink-0 font-semibold text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
          >
            Abrir Avançado
          </button>
        </div>
      )}

      {/* Quick Watch Actions */}
      <section aria-labelledby="quick-actions-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="quick-actions-heading" className="text-base font-semibold text-zinc-100">
            Controles do Relógio
          </h2>
          <span className="text-xs text-zinc-400">
            {isConnected ? 'Pronto para envio' : 'Modo prévia'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              void handleQuickCommand(quickCommands.findWatchHex, 'Encontrar Relógio')
            }
            className="flex min-h-[84px] flex-col items-start justify-between rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 text-left transition hover:border-cyan-500/40 hover:bg-zinc-900"
          >
            <div className="flex w-full items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
                <BellRing className="h-4 w-4" aria-hidden="true" />
              </span>
              {!quickCommands.findWatchHex && (
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                  Calibrar
                </span>
              )}
            </div>
            <div className="mt-2">
              <p className="text-sm font-semibold text-zinc-100">Encontrar Relógio</p>
              <p className="text-xs text-zinc-400">Fazer o pulso vibrar</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              void handleQuickCommand(quickCommands.syncTimeHex, 'Sincronizar Hora')
            }
            className="flex min-h-[84px] flex-col items-start justify-between rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5 text-left transition hover:border-cyan-500/40 hover:bg-zinc-900"
          >
            <div className="flex w-full items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </span>
              {!quickCommands.syncTimeHex && (
                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                  Calibrar
                </span>
              )}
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
              Escolha a interface do mostrador do relógio.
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

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 px-4 py-3 text-xs text-zinc-400">
          <div className="flex items-center gap-2.5">
            <Watch className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
            <span>
              Protocolo <strong>MActivePro (UA3)</strong>: mapeie os códigos de mostrador na aba Avançado para aplicar no relógio.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAdvanced}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 font-medium text-zinc-200 hover:bg-zinc-700"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Configurar
          </button>
        </div>
      </section>

      {/* Consumer-Friendly Watch Buttons / Shortcuts */}
      <section aria-labelledby="buttons-heading" className="space-y-3">
        <div>
          <h2 id="buttons-heading" className="text-base font-semibold text-zinc-100">
            Botões do Relógio
          </h2>
          <p className="text-xs text-zinc-400">
            O que acontece no iPhone quando você aperta os botões no pulso.
          </p>
        </div>

        <div className="space-y-3">
          {triggers.map((trigger, index) => {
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

                {isWebhook && (
                  <div className="space-y-1">
                    <label htmlFor={urlId} className="block text-xs font-medium text-zinc-400">
                      Link do Atalho iOS / Webhook
                    </label>
                    <input
                      id={urlId}
                      type="url"
                      value={trigger.webhookUrl}
                      onChange={(e) =>
                        onUpdateTrigger(trigger.id, { webhookUrl: e.target.value })
                      }
                      placeholder="Cole aqui a URL do seu Atalho ou automação"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>
                    {isSound ? 'Toca alerta sonoro no celular' : 'Dispara automação na internet'}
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
