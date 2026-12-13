import { useState } from 'react';
import { ChevronRight, Terminal, Trash2 } from 'lucide-react';
import type { BleLogEntry, LogDirection } from '../types/watch';
import { formatHexSpaced } from '../utils/hex';

interface HexDebugConsoleProps {
  logs: BleLogEntry[];
  onClearLogs: () => void;
}

function getDirectionBadge(direction: LogDirection, isError?: boolean) {
  if (isError) {
    return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
  }
  switch (direction) {
    case 'RX':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
    case 'TX':
      return 'bg-violet-500/15 text-violet-300 border-violet-500/30';
    case 'HB':
      return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25';
    case 'HOOK':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    default:
      return 'bg-zinc-800 text-zinc-300 border-zinc-700';
  }
}

export function HexDebugConsole({ logs, onClearLogs }: HexDebugConsoleProps) {
  const [hideHeartbeats, setHideHeartbeats] = useState(true);

  const visibleLogs = hideHeartbeats
    ? logs.filter((entry) => entry.direction !== 'HB')
    : logs;

  return (
    <section aria-labelledby="console-section-title">
      <h2 id="console-section-title" className="sr-only">
        Console de Debug Hexadecimal
      </h2>

      <details className="group rounded-2xl border border-zinc-800 bg-zinc-900/75">
        <summary className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 select-none">
          <span className="flex items-center gap-2.5 text-sm font-semibold text-zinc-100">
            <ChevronRight
              className="accordion-chevron h-4 w-4 text-zinc-400"
              aria-hidden="true"
            />
            <Terminal className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <span>Console Hexadecimal (Debug)</span>
          </span>

          <span className="rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-0.5 font-mono text-xs text-zinc-400">
            {visibleLogs.length} eventos
          </span>
        </summary>

        <div className="space-y-3 border-t border-zinc-800 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
              <input
                type="checkbox"
                checked={hideHeartbeats}
                onChange={(e) => setHideHeartbeats(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-cyan-400"
              />
              Ocultar Heartbeats (BC48)
            </label>

            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
            >
              <Trash2 className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
              Limpar Log
            </button>
          </div>

          <div className="hex-console-scroll max-h-72 space-y-1.5 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs">
            {visibleLogs.length === 0 ? (
              <p className="py-6 text-center font-sans text-xs text-zinc-500">
                Nenhum pacote registrado ainda.
              </p>
            ) : (
              visibleLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-col gap-0.5 border-b border-zinc-900 pb-1.5 last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-zinc-500">
                      {new Date(entry.timestamp).toLocaleTimeString('pt-BR')}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${getDirectionBadge(
                        entry.direction,
                        entry.isError,
                      )}`}
                    >
                      {entry.direction}
                    </span>
                    <span className="text-[11px] text-zinc-400">[{entry.channel}]</span>
                    {entry.hex && (
                      <span className="font-semibold text-cyan-300">
                        {formatHexSpaced(entry.hex)}
                      </span>
                    )}
                  </div>
                  <p className="font-sans text-xs text-zinc-300">{entry.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </details>
    </section>
  );
}
