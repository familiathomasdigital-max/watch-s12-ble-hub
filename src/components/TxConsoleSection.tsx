import { useState } from 'react';
import {
  BookmarkPlus,
  FlaskConical,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { TxFavorite } from '../types/watch';
import { buildProbePacket, formatHexSpaced, normalizeHexInput } from '../utils/hex';

interface TxConsoleSectionProps {
  isConnected: boolean;
  favorites: TxFavorite[];
  onSendHex: (hex: string) => Promise<boolean>;
  onAddFavorite: (fav: Omit<TxFavorite, 'id'>) => void;
  onRemoveFavorite: (id: string) => void;
}

export function TxConsoleSection({
  isConnected,
  favorites,
  onSendHex,
  onAddFavorite,
  onRemoveFavorite,
}: TxConsoleSectionProps) {
  const [manualHex, setManualHex] = useState('BC0101010001');
  const [favoriteLabel, setFavoriteLabel] = useState('');
  const [fuzzerOpcode, setFuzzerOpcode] = useState(1);
  const [txFeedback, setTxFeedback] = useState<string | null>(null);

  const probeHex = buildProbePacket(fuzzerOpcode);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxFeedback(null);
    const ok = await onSendHex(manualHex);
    if (ok) {
      setTxFeedback(`Enviado: ${formatHexSpaced(manualHex)}`);
    }
  };

  const handleSaveFavorite = () => {
    const clean = normalizeHexInput(manualHex);
    if (!clean || clean.length % 2 !== 0) {
      setTxFeedback('Informe um Hex válido (par) antes de favoritar.');
      return;
    }
    onAddFavorite({
      label: favoriteLabel.trim() || `Cmd ${clean.slice(0, 6)}`,
      hex: clean,
    });
    setFavoriteLabel('');
    setTxFeedback('Comando salvo nos favoritos!');
  };

  const handleProbeSend = async () => {
    setTxFeedback(null);
    const ok = await onSendHex(probeHex);
    if (ok) {
      setTxFeedback(`Probe 0x${fuzzerOpcode.toString(16).padStart(2, '0').toUpperCase()} enviado!`);
    }
  };

  return (
    <section
      aria-labelledby="tx-console-heading"
      className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="tx-console-heading" className="text-base font-semibold text-zinc-100">
            Console TX (Celular → Relógio)
          </h2>
          <p className="text-xs text-zinc-400">
            Escrita exclusiva em <code className="font-mono text-cyan-400">0000ff02</code> (WriteWithoutResponse / Write).
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          OTA AE01 Bloqueado
        </span>
      </div>

      {/* Quick Favorite Commands */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Comandos Rápidos (Favoritos)
        </h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {favorites.map((fav) => (
            <div
              key={fav.id}
              className="group relative flex items-stretch overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
            >
              <button
                type="button"
                disabled={!isConnected}
                onClick={() => void onSendHex(fav.hex)}
                className="flex min-h-[48px] flex-1 flex-col items-start justify-center px-3 py-2 text-left transition hover:bg-zinc-800/80 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="text-xs font-semibold text-zinc-100">{fav.label}</span>
                <span className="font-mono text-[11px] text-cyan-400">{fav.hex}</span>
              </button>
              <button
                type="button"
                onClick={() => onRemoveFavorite(fav.id)}
                aria-label={`Remover favorito ${fav.label}`}
                className="flex w-9 items-center justify-center border-l border-zinc-800 text-zinc-500 transition hover:bg-rose-950/50 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Manual Hex Sender */}
      <form onSubmit={handleManualSubmit} className="space-y-3 border-t border-zinc-800/80 pt-4">
        <div className="space-y-1">
          <label htmlFor="manual-hex-input" className="block text-xs font-medium text-zinc-300">
            Envio Manual Hexadecimal (ByteArray → FF02)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="manual-hex-input"
              type="text"
              value={manualHex}
              onChange={(e) => setManualHex(e.target.value)}
              placeholder="Ex: BC 44 01 01 00 01"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="min-h-[48px] flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 font-mono text-sm uppercase text-zinc-100 placeholder:text-zinc-600"
            />
            <button
              type="submit"
              disabled={!isConnected}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-cyan-500 px-5 text-sm font-semibold text-zinc-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Enviar
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="fav-label-input" className="sr-only">
            Nome para salvar favorito
          </label>
          <input
            id="fav-label-input"
            type="text"
            value={favoriteLabel}
            onChange={(e) => setFavoriteLabel(e.target.value)}
            placeholder="Nome opcional para salvar nos favoritos…"
            className="min-h-[44px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-200 placeholder:text-zinc-600"
          />
          <button
            type="button"
            onClick={handleSaveFavorite}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700"
          >
            <BookmarkPlus className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            Favoritar Hex
          </button>
        </div>
      </form>

      {/* Safe Opcode Fuzzer */}
      <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-violet-400" aria-hidden="true" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            Fuzzer Seguro de Opcodes (FF02)
          </h3>
        </div>
        <p className="text-xs text-zinc-400">
          Gera pacotes manuais no formato <code className="font-mono text-zinc-200">BC [OP] 01 01 00 01</code> para descobrir comandos de vibração ou alerta sem tocar no serviço OTA.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="fuzzer-op-input" className="text-xs text-zinc-300">
            Opcode (0–255):
          </label>
          <input
            id="fuzzer-op-input"
            type="number"
            min={0}
            max={255}
            value={fuzzerOpcode}
            onChange={(e) =>
              setFuzzerOpcode(Math.max(0, Math.min(255, Number(e.target.value) || 0)))
            }
            className="min-h-[44px] w-24 rounded-xl border border-zinc-700 bg-zinc-900 px-3 font-mono text-sm text-zinc-100"
          />

          <button
            type="button"
            onClick={() => setFuzzerOpcode((prev) => (prev + 1) % 256)}
            className="min-h-[44px] rounded-xl border border-zinc-700 bg-zinc-800 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            +1 Próximo
          </button>

          <button
            type="button"
            disabled={!isConnected}
            onClick={() => void handleProbeSend()}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3.5 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Enviar <code className="font-mono">{formatHexSpaced(probeHex)}</code>
          </button>
        </div>
      </div>

      {txFeedback && (
        <p aria-live="polite" className="text-xs font-medium text-cyan-300">
          {txFeedback}
        </p>
      )}
    </section>
  );
}
