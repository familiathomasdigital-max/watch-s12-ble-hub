import { useState } from 'react';
import { Download, Loader2, Sparkles, Wand2 } from 'lucide-react';
import {
  generateCustomBcsdial,
  type FontWeightOption,
  type WatchfaceStudioConfig,
} from '../utils/bcsdialGenerator';

interface WatchfaceStudioProps {
  isConnected: boolean;
  isUploading: boolean;
  onUploadWatchface: (binary: Uint8Array, label?: string) => Promise<boolean>;
  onFeedback: (msg: string) => void;
}

const TIME_COLOR_PRESETS = [
  { label: 'Branco', hex: '#FFFFFF' },
  { label: 'Ciano', hex: '#22D3EE' },
  { label: 'Verde', hex: '#34D399' },
  { label: 'Âmbar', hex: '#FBBF24' },
  { label: 'Coral', hex: '#FB7185' },
  { label: 'Lilás', hex: '#C084FC' },
];

const BG_COLOR_PRESETS = [
  { label: 'Preto OLED', hex: '#000000' },
  { label: 'Grafite', hex: '#111827' },
  { label: 'Meia-Noite', hex: '#091026' },
  { label: 'Esmeralda', hex: '#061A14' },
];

const WEEKDAYS_PT = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];

export function WatchfaceStudio({
  isConnected,
  isUploading,
  onUploadWatchface,
  onFeedback,
}: WatchfaceStudioProps) {
  const [config, setConfig] = useState<WatchfaceStudioConfig>({
    bgColor: '#000000',
    timeColor: '#FFFFFF',
    dateColor: '#E4E4E7',
    weight: 'regular',
    showDate: true,
  });
  const [isGenerating, setIsGenerating] = useState(false);

  const now = new Date();
  const previewTime = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const previewDate = `${WEEKDAYS_PT[now.getDay()]} ${String(now.getDate()).padStart(2, '0')}`;

  const previewWeightClass =
    config.weight === 'thin'
      ? 'font-light'
      : config.weight === 'bold'
        ? 'font-extrabold'
        : 'font-semibold';

  const handleApplyToWatch = async () => {
    if (isUploading || isGenerating) return;
    if (!isConnected) {
      onFeedback('Conecte o relógio acima primeiro para aplicar o mostrador personalizado.');
      return;
    }

    setIsGenerating(true);
    // Let React paint the generating state before synchronous SDF encoding (~80ms)
    await new Promise((r) => setTimeout(r, 30));
    try {
      const bin = generateCustomBcsdial(config);
      setIsGenerating(false);
      const ok = await onUploadWatchface(bin, 'Mostrador do Estúdio');
      onFeedback(
        ok
          ? 'Mostrador personalizado aplicado no seu Watch S12!'
          : 'Falha ao enviar o mostrador personalizado. Tente novamente.',
      );
    } catch (err) {
      setIsGenerating(false);
      onFeedback(
        err instanceof Error ? err.message : 'Erro ao gerar o mostrador.',
      );
    }
  };

  const handleDownloadBin = () => {
    const bin = generateCustomBcsdial(config);
    const ab = new ArrayBuffer(bin.byteLength);
    new Uint8Array(ab).set(bin);
    const blob = new Blob([ab], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `watch-s12-custom-${config.weight}.bin`;
    a.click();
    URL.revokeObjectURL(url);
    onFeedback(`Arquivo salvo (${Math.round(bin.byteLength / 1024)} KB).`);
  };

  return (
    <section
      aria-labelledby="studio-heading"
      className="space-y-4 rounded-3xl border border-cyan-500/30 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 shadow-lg shadow-black/30"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wand2 className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <div>
            <h2 id="studio-heading" className="text-base font-semibold text-white">
              Estúdio de Mostradores
            </h2>
            <p className="text-xs text-zinc-400">
              Crie sua tela de hora arredondada e envie em segundos.
            </p>
          </div>
        </div>
        <Sparkles className="h-4 w-4 text-cyan-400" aria-hidden="true" />
      </div>

      {/* Live Proportional Watch S12 Preview (240x294 ratio) */}
      <div className="flex justify-center py-2">
        <div className="relative flex h-44 w-36 flex-col items-center justify-center rounded-[28px] border-[3px] border-zinc-700 p-3 shadow-2xl shadow-black/70">
          <div
            className="flex h-full w-full flex-col items-center justify-center rounded-[22px] px-2 transition-colors"
            style={{ backgroundColor: config.bgColor }}
          >
            <span
              className={`text-4xl tracking-tight ${previewWeightClass}`}
              style={{
                color: config.timeColor,
                fontFamily: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif',
              }}
            >
              {previewTime}
            </span>
            {config.showDate && (
              <span
                className="mt-2 text-sm font-medium tracking-widest uppercase"
                style={{
                  color: config.dateColor,
                  fontFamily: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif',
                }}
              >
                {previewDate}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="space-y-4">
        {/* Time Color */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-300">Cor da Hora</span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-400">
              <span>Outra:</span>
              <input
                type="color"
                aria-label="Escolher cor personalizada da hora"
                value={config.timeColor}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    timeColor: e.target.value.toUpperCase(),
                  }))
                }
                className="h-7 w-7 cursor-pointer rounded border border-zinc-700 bg-transparent"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {TIME_COLOR_PRESETS.map((c) => (
              <button
                key={c.hex}
                type="button"
                aria-label={`Cor da hora ${c.label}`}
                aria-pressed={config.timeColor.toUpperCase() === c.hex}
                onClick={() =>
                  setConfig((prev) => ({ ...prev, timeColor: c.hex }))
                }
                className={`h-10 w-10 rounded-full border-2 transition ${
                  config.timeColor.toUpperCase() === c.hex
                    ? 'scale-110 border-cyan-400 ring-2 ring-cyan-400/40'
                    : 'border-zinc-700'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>

        {/* Date Color & Toggle */}
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 px-3.5 py-2.5">
          <div>
            <p className="text-sm font-medium text-zinc-100">Mostrar Data abaixo da hora</p>
            <p className="text-xs text-zinc-400">Exibe dia da semana e dia ({previewDate})</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={config.showDate}
            onClick={() =>
              setConfig((prev) => ({ ...prev, showDate: !prev.showDate }))
            }
            className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition ${
              config.showDate ? 'bg-cyan-500' : 'bg-zinc-700'
            }`}
          >
            <span className="sr-only">Alternar exibição da data</span>
            <span
              className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition ${
                config.showDate ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {config.showDate && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-zinc-300">Cor da Data</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({ ...prev, dateColor: prev.timeColor }))
                }
                className="min-h-[36px] rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-zinc-200 hover:bg-zinc-800"
              >
                Igual à hora
              </button>
              <input
                type="color"
                aria-label="Escolher cor personalizada da data"
                value={config.dateColor}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    dateColor: e.target.value.toUpperCase(),
                  }))
                }
                className="h-9 w-9 cursor-pointer rounded-lg border border-zinc-700 bg-transparent"
              />
            </div>
          </div>
        )}

        {/* Background Color */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-zinc-300">Cor de Fundo</span>
          <div className="grid grid-cols-4 gap-2">
            {BG_COLOR_PRESETS.map((bg) => (
              <button
                key={bg.hex}
                type="button"
                aria-pressed={config.bgColor === bg.hex}
                onClick={() =>
                  setConfig((prev) => ({ ...prev, bgColor: bg.hex }))
                }
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition ${
                  config.bgColor === bg.hex
                    ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-zinc-600"
                  style={{ backgroundColor: bg.hex }}
                  aria-hidden="true"
                />
                <span className="truncate">{bg.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Font Weight */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-zinc-300">
            Espessura da Fonte Arredondada
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'thin', label: 'Fina' },
                { id: 'regular', label: 'Média' },
                { id: 'bold', label: 'Negrito' },
              ] as { id: FontWeightOption; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={config.weight === opt.id}
                onClick={() =>
                  setConfig((prev) => ({ ...prev, weight: opt.id }))
                }
                className={`min-h-[44px] rounded-xl border text-xs font-semibold transition ${
                  config.weight === opt.id
                    ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-2 pt-1 sm:flex-row">
          <button
            type="button"
            disabled={isUploading || isGenerating}
            onClick={() => void handleApplyToWatch()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-4 text-sm font-semibold text-zinc-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGenerating || isUploading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Wand2 className="h-4 w-4" aria-hidden="true" />
            )}
            {isGenerating ? 'Gerando…' : 'Gerar e Aplicar no Relógio'}
          </button>

          <button
            type="button"
            disabled={isGenerating}
            onClick={handleDownloadBin}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-900 px-4 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
          >
            <Download className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            Baixar .bin
          </button>
        </div>
      </div>
    </section>
  );
}
