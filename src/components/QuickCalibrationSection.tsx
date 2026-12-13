import { Sliders } from 'lucide-react';
import type { QuickCommandsConfig } from '../types/watch';

interface QuickCalibrationSectionProps {
  config: QuickCommandsConfig;
  onChange: (next: QuickCommandsConfig) => void;
}

export function QuickCalibrationSection({
  config,
  onChange,
}: QuickCalibrationSectionProps) {
  const updateWatchfaceHex = (id: string, hex: string) => {
    onChange({
      ...config,
      watchfaces: config.watchfaces.map((wf) =>
        wf.id === id ? { ...wf, hex: hex.toUpperCase() } : wf,
      ),
    });
  };

  return (
    <section
      aria-labelledby="calibration-heading"
      className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4"
    >
      <div className="flex items-center gap-2">
        <Sliders className="h-4 w-4 text-cyan-400" aria-hidden="true" />
        <div>
          <h2 id="calibration-heading" className="text-base font-semibold text-zinc-100">
            Calibrar Botões da Tela Inicial
          </h2>
          <p className="text-xs text-zinc-400">
            Associe os códigos hexadecimais descobertos no MActivePro (FF02) aos botões amigáveis da aba Meu Relógio.
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="cal-find-watch" className="block text-xs font-medium text-zinc-300">
            Hex — Encontrar Relógio
          </label>
          <input
            id="cal-find-watch"
            type="text"
            value={config.findWatchHex}
            onChange={(e) =>
              onChange({ ...config, findWatchHex: e.target.value.toUpperCase() })
            }
            placeholder="Ex: BC4401010001"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 font-mono text-sm uppercase text-zinc-100 placeholder:text-zinc-600"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="cal-sync-time" className="block text-xs font-medium text-zinc-300">
            Hex — Sincronizar Hora
          </label>
          <input
            id="cal-sync-time"
            type="text"
            value={config.syncTimeHex}
            onChange={(e) =>
              onChange({ ...config, syncTimeHex: e.target.value.toUpperCase() })
            }
            placeholder="Ex: BC..."
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 font-mono text-sm uppercase text-zinc-100 placeholder:text-zinc-600"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {config.watchfaces.map((wf) => {
          const inputId = `cal-${wf.id}`;
          return (
            <div key={wf.id} className="space-y-1">
              <label htmlFor={inputId} className="block text-xs font-medium text-zinc-400">
                Hex — {wf.name}
              </label>
              <input
                id={inputId}
                type="text"
                value={wf.hex}
                onChange={(e) => updateWatchfaceHex(wf.id, e.target.value)}
                placeholder="Código FF02 do mostrador"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="min-h-[48px] w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 font-mono text-sm uppercase text-zinc-100 placeholder:text-zinc-600"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
