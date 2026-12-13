import { useState, useEffect } from 'react';
import {
  Play,
  Plus,
  Radio,
  Trash2,
  Volume2,
  Webhook,
  X,
} from 'lucide-react';
import type {
  TriggerActionType,
  WatchTrigger,
  WebhookMethod,
} from '../types/watch';
import { formatHexSpaced } from '../utils/hex';

interface TriggersSectionProps {
  triggers: WatchTrigger[];
  isConnected: boolean;
  isSniffing: boolean;
  lastSniffedHex: string | null;
  onStartSniffing: () => void;
  onCancelSniffing: () => void;
  onClearSniffedHex: () => void;
  onAddTrigger: (trigger: Omit<WatchTrigger, 'id' | 'triggerCount'>) => void;
  onUpdateTrigger: (id: string, patch: Partial<WatchTrigger>) => void;
  onDeleteTrigger: (id: string) => void;
  onTestTrigger: (trigger: WatchTrigger) => void;
}

export function TriggersSection({
  triggers,
  isConnected,
  isSniffing,
  lastSniffedHex,
  onStartSniffing,
  onCancelSniffing,
  onClearSniffedHex,
  onAddTrigger,
  onUpdateTrigger,
  onDeleteTrigger,
  onTestTrigger,
}: TriggersSectionProps) {
  const [newName, setNewName] = useState('');
  const [newActionType, setNewActionType] = useState<TriggerActionType>('webhook');
  const [newWebhookUrl, setNewWebhookUrl] = useState('');
  const [newWebhookMethod, setNewWebhookMethod] = useState<WebhookMethod>('POST');

  useEffect(() => {
    if (lastSniffedHex) {
      setNewName(`Botão ${lastSniffedHex.slice(0, 6)}`);
    }
  }, [lastSniffedHex]);

  const handleSaveSniffed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastSniffedHex) return;

    onAddTrigger({
      name: newName.trim() || `Gatilho ${lastSniffedHex}`,
      description: 'Capturado via Modo Aprendizado (Sniffer)',
      hex: lastSniffedHex,
      actionType: newActionType,
      webhookUrl: newWebhookUrl.trim(),
      webhookMethod: newWebhookMethod,
      enabled: true,
    });

    setNewName('');
    setNewWebhookUrl('');
    onClearSniffedHex();
  };

  return (
    <section aria-labelledby="triggers-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="triggers-heading" className="text-base font-semibold text-zinc-100">
            Gatilhos RX (Relógio → Celular)
          </h2>
          <p className="text-xs text-zinc-400">
            Escuta pacotes em <code className="font-mono text-cyan-400">FF03</code> e dispara ações ou Apple Shortcuts.
          </p>
        </div>

        {isSniffing ? (
          <button
            type="button"
            onClick={onCancelSniffing}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
          >
            <Radio className="h-4 w-4 animate-pulse text-amber-400" aria-hidden="true" />
            Aguardando botão… (Cancelar)
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartSniffing}
            disabled={!isConnected}
            title={!isConnected ? 'Conecte o relógio para capturar novos botões' : undefined}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/20 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Capturar Novo Botão
          </button>
        )}
      </div>

      {/* Sniffer Captured Packet Form */}
      {lastSniffedHex && (
        <form
          onSubmit={handleSaveSniffed}
          className="space-y-3 rounded-2xl border border-cyan-500/50 bg-cyan-950/25 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Novo Pacote Capturado
              </p>
              <p className="mt-0.5 font-mono text-sm font-bold text-white">
                {formatHexSpaced(lastSniffedHex)}
              </p>
            </div>
            <button
              type="button"
              onClick={onClearSniffedHex}
              aria-label="Descartar pacote capturado"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="sniff-name" className="block text-xs font-medium text-zinc-300">
                Nome do Gatilho
              </label>
              <input
                id="sniff-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Botão Mídia / Atalho Luz"
                className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="sniff-action" className="block text-xs font-medium text-zinc-300">
                Ação ao Receber
              </label>
              <select
                id="sniff-action"
                value={newActionType}
                onChange={(e) => setNewActionType(e.target.value as TriggerActionType)}
                className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
              >
                <option value="webhook">Webhook HTTP</option>
                <option value="sound">Som Encontrar Celular</option>
                <option value="both">Webhook + Som</option>
                <option value="log">Apenas Registrar Log</option>
              </select>
            </div>
          </div>

          {(newActionType === 'webhook' || newActionType === 'both') && (
            <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
              <div className="space-y-1">
                <label htmlFor="sniff-url" className="block text-xs font-medium text-zinc-300">
                  URL do Webhook (Shortcuts / n8n / Make)
                </label>
                <input
                  id="sniff-url"
                  type="url"
                  value={newWebhookUrl}
                  onChange={(e) => setNewWebhookUrl(e.target.value)}
                  placeholder="https://..."
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-500"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="sniff-method" className="block text-xs font-medium text-zinc-300">
                  Método
                </label>
                <select
                  id="sniff-method"
                  value={newWebhookMethod}
                  onChange={(e) => setNewWebhookMethod(e.target.value as WebhookMethod)}
                  className="min-h-[48px] w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-100"
                >
                  <option value="POST">POST</option>
                  <option value="GET">GET</option>
                </select>
              </div>
            </div>
          )}

          <button
            type="submit"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-sm font-semibold text-zinc-950 transition hover:bg-cyan-400"
          >
            Salvar Novo Gatilho
          </button>
        </form>
      )}

      {/* Configured Trigger Cards */}
      <div className="space-y-3">
        {triggers.map((trigger) => {
          const nameId = `trigger-name-${trigger.id}`;
          const actionId = `trigger-action-${trigger.id}`;
          const urlId = `trigger-url-${trigger.id}`;
          const methodId = `trigger-method-${trigger.id}`;
          const showWebhook =
            trigger.actionType === 'webhook' || trigger.actionType === 'both';

          return (
            <article
              key={trigger.id}
              className={`space-y-3 rounded-2xl border p-4 transition ${
                trigger.enabled
                  ? 'border-zinc-800 bg-zinc-900/75'
                  : 'border-zinc-800/50 bg-zinc-900/35 opacity-75'
              }`}
            >
              {/* Card Header */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-300">
                      {formatHexSpaced(trigger.hex)}
                    </span>
                    <span className="text-xs text-zinc-400">
                      Disparos: <strong className="text-zinc-200">{trigger.triggerCount}</strong>
                    </span>
                    {trigger.lastTriggeredAt && (
                      <span className="text-xs text-zinc-500">
                        • Último às {new Date(trigger.lastTriggeredAt).toLocaleTimeString('pt-BR')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">{trigger.description}</p>
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-xs text-zinc-300 select-none">
                    <input
                      type="checkbox"
                      checked={trigger.enabled}
                      onChange={(e) =>
                        onUpdateTrigger(trigger.id, { enabled: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-cyan-400"
                    />
                    Ativo
                  </label>

                  {!trigger.isBuiltin && (
                    <button
                      type="button"
                      onClick={() => onDeleteTrigger(trigger.id)}
                      aria-label={`Remover gatilho ${trigger.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-400 transition hover:border-rose-500/40 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {/* Editable Name & Action */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor={nameId} className="block text-xs font-medium text-zinc-400">
                    Nome do Gatilho
                  </label>
                  <input
                    id={nameId}
                    type="text"
                    value={trigger.name}
                    onChange={(e) => onUpdateTrigger(trigger.id, { name: e.target.value })}
                    className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor={actionId} className="block text-xs font-medium text-zinc-400">
                    Ação Local / Remota
                  </label>
                  <select
                    id={actionId}
                    value={trigger.actionType}
                    onChange={(e) =>
                      onUpdateTrigger(trigger.id, {
                        actionType: e.target.value as TriggerActionType,
                      })
                    }
                    className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                  >
                    <option value="webhook">Webhook HTTP</option>
                    <option value="sound">Som Encontrar Celular</option>
                    <option value="both">Webhook + Som</option>
                    <option value="log">Apenas Log</option>
                  </select>
                </div>
              </div>

              {/* Webhook Fields */}
              {showWebhook && (
                <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
                  <div className="space-y-1">
                    <label htmlFor={urlId} className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                      <Webhook className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                      URL Webhook (iOS Shortcuts / API)
                    </label>
                    <input
                      id={urlId}
                      type="url"
                      value={trigger.webhookUrl}
                      onChange={(e) =>
                        onUpdateTrigger(trigger.id, { webhookUrl: e.target.value })
                      }
                      placeholder="https://api.exemplo.com/hook"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100 placeholder:text-zinc-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor={methodId} className="block text-xs font-medium text-zinc-400">
                      Método
                    </label>
                    <select
                      id={methodId}
                      value={trigger.webhookMethod}
                      onChange={(e) =>
                        onUpdateTrigger(trigger.id, {
                          webhookMethod: e.target.value as WebhookMethod,
                        })
                      }
                      className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-sm text-zinc-100"
                    >
                      <option value="POST">POST</option>
                      <option value="GET">GET</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Test Trigger Row */}
              <div className="flex items-center justify-between pt-1">
                <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                  {trigger.actionType === 'sound' || trigger.actionType === 'both' ? (
                    <>
                      <Volume2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      Web Audio API pronto
                    </>
                  ) : (
                    'Disparo automático via FF03'
                  )}
                </span>

                <button
                  type="button"
                  onClick={() => onTestTrigger(trigger)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
                >
                  <Play className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  Simular Gatilho
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
