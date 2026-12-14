import { useEffect, useState } from 'react';
import {
  Bluetooth,
  BluetoothOff,
  Loader2,
  Signal,
  VolumeX,
} from 'lucide-react';
import type { ConnectionStatus } from '../types/watch';

interface DeviceHeroCardProps {
  isSupported: boolean;
  status: ConnectionStatus;
  deviceName: string | null;
  lastError: string | null;
  lastHeartbeatAt: number | null;
  autoReconnect: boolean;
  isAlertRinging: boolean;
  onToggleAutoReconnect: (value: boolean) => void;
  onConnect: (acceptAllFallback?: boolean) => void;
  onDisconnect: () => void;
  onStopAlert: () => void;
}

export function DeviceHeroCard({
  isSupported,
  status,
  deviceName,
  lastError,
  lastHeartbeatAt,
  autoReconnect,
  isAlertRinging,
  onToggleAutoReconnect,
  onConnect,
  onDisconnect,
  onStopAlert,
}: DeviceHeroCardProps) {
  const [nowLabel, setNowLabel] = useState(() =>
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowLabel(
        new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
      );
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  const isConnected = status === 'connected';
  const isBusy = status === 'connecting' || status === 'reconnecting';

  const statusLabel =
    status === 'connected'
      ? 'Conectado'
      : status === 'connecting'
        ? 'Conectando…'
        : status === 'reconnecting'
          ? 'Reconectando…'
          : 'Desconectado';

  return (
    <header className="space-y-3 rounded-3xl border border-zinc-800/90 bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 p-4 shadow-xl shadow-black/40">
      <div className="flex items-center gap-4">
        {/* Stylized Smartwatch Hardware Preview */}
        <div className="relative flex h-24 w-20 shrink-0 items-center justify-center">
          <div className="absolute top-0 h-3 w-10 rounded-t-md bg-zinc-800" />
          <div className="absolute bottom-0 h-3 w-10 rounded-b-md bg-zinc-800" />
          <div
            className={`relative flex h-20 w-16 flex-col items-center justify-center rounded-2xl border-2 bg-zinc-950 shadow-inner transition ${
              isConnected ? 'border-cyan-400/80' : 'border-zinc-700'
            }`}
          >
            <span className="font-mono text-sm font-bold tracking-tight text-zinc-100">
              {nowLabel}
            </span>
            <span
              className={`mt-1 inline-flex items-center gap-1 text-[9px] font-medium ${
                isConnected ? 'text-emerald-400' : 'text-zinc-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isConnected
                    ? 'bg-emerald-400'
                    : isBusy
                      ? 'animate-pulse bg-amber-400'
                      : 'bg-zinc-600'
                }`}
              />
              {isConnected ? 'BLE' : 'OFF'}
            </span>
          </div>
        </div>

        {/* Device Info & Primary Action */}
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h1 className="truncate text-lg font-bold tracking-tight text-white">
                {deviceName || 'Relógio Herbert'}
              </h1>
              <span
                aria-live="polite"
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isConnected
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : isBusy
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {statusLabel}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Watch S12 •{' '}
              {lastHeartbeatAt
                ? `Sinal ativo (${new Date(lastHeartbeatAt).toLocaleTimeString('pt-BR')})`
                : 'Pronto para parear'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConnected ? (
              <button
                type="button"
                onClick={onDisconnect}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700"
              >
                <BluetoothOff className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                Desconectar
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!isSupported || isBusy}
                  onClick={() => onConnect(false)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-cyan-500 px-4 text-xs font-semibold text-zinc-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Bluetooth className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isBusy ? 'Conectando…' : 'Conectar'}
                </button>
                <button
                  type="button"
                  disabled={!isSupported || isBusy}
                  onClick={() => onConnect(true)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-800/80 px-3 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  Outros
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Subtle Signal & Auto-reconnect Footer */}
      <div className="flex items-center justify-between border-t border-zinc-800/80 pt-2.5 text-xs text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <Signal
            className={`h-3.5 w-3.5 ${isConnected ? 'text-emerald-400' : 'text-zinc-600'}`}
            aria-hidden="true"
          />
          {isConnected ? 'Conexão estável' : 'Sem conexão ativa'}
        </span>

        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 select-none">
          <input
            type="checkbox"
            checked={autoReconnect}
            onChange={(e) => onToggleAutoReconnect(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-cyan-400"
          />
          <span>Reconectar automático</span>
        </label>
      </div>

      {isAlertRinging && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/50 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-100"
        >
          <span className="font-semibold">Alerta "Encontrar Celular" tocando!</span>
          <button
            type="button"
            onClick={onStopAlert}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 font-semibold text-white hover:bg-rose-500"
          >
            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            Parar
          </button>
        </div>
      )}

      {lastError && (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
          {lastError}
        </p>
      )}
    </header>
  );
}
