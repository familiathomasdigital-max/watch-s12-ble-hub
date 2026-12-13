import {
  Activity,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  Loader2,
  VolumeX,
  Watch,
} from 'lucide-react';
import type { ConnectionStatus } from '../types/watch';
import { formatHexSpaced } from '../utils/hex';

interface ConnectionHeaderProps {
  isSupported: boolean;
  status: ConnectionStatus;
  deviceName: string | null;
  lastError: string | null;
  lastHeartbeatAt: number | null;
  lastHeartbeatHex: string | null;
  autoReconnect: boolean;
  isAlertRinging: boolean;
  showTechnicalDetails?: boolean;
  onToggleAutoReconnect: (value: boolean) => void;
  onConnect: (acceptAllFallback?: boolean) => void;
  onDisconnect: () => void;
  onStopAlert: () => void;
}

function getStatusMeta(status: ConnectionStatus) {
  switch (status) {
    case 'connected':
      return {
        label: 'Conectado',
        badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
        dotClass: 'bg-emerald-400',
      };
    case 'connecting':
      return {
        label: 'Conectando…',
        badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
        dotClass: 'bg-cyan-400 animate-pulse',
      };
    case 'reconnecting':
      return {
        label: 'Reconectando…',
        badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
        dotClass: 'bg-amber-400 animate-pulse',
      };
    default:
      return {
        label: 'Desconectado',
        badgeClass: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
        dotClass: 'bg-zinc-500',
      };
  }
}

export function ConnectionHeader({
  isSupported,
  status,
  deviceName,
  lastError,
  lastHeartbeatAt,
  lastHeartbeatHex,
  autoReconnect,
  isAlertRinging,
  showTechnicalDetails = false,
  onToggleAutoReconnect,
  onConnect,
  onDisconnect,
  onStopAlert,
}: ConnectionHeaderProps) {
  const meta = getStatusMeta(status);
  const isConnected = status === 'connected';
  const isBusy = status === 'connecting' || status === 'reconnecting';

  return (
    <header className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 shadow-lg shadow-black/30">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Watch className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
              {deviceName || 'Relógio Herbert'}
            </h1>
            <p className="text-xs text-zinc-400">
              {showTechnicalDetails
                ? 'Watch S12 (UA3) • Prefixo BLE: Relógio'
                : 'Watch S12 • Controle Inteligente'}
            </p>
          </div>
        </div>

        <div
          aria-live="polite"
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${meta.badgeClass}`}
        >
          <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
          <span>{meta.label}</span>
        </div>
      </div>

      {/* Heartbeat & Auto-reconnect bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/70 px-3 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-zinc-300">
          <Activity
            className={`h-4 w-4 ${lastHeartbeatAt ? 'text-emerald-400' : 'text-zinc-500'}`}
            aria-hidden="true"
          />
          {lastHeartbeatAt ? (
            <span>
              {showTechnicalDetails ? (
                <>
                  Heartbeat <code className="font-mono text-emerald-300">BC48</code> às{' '}
                  {new Date(lastHeartbeatAt).toLocaleTimeString('pt-BR')}
                  {lastHeartbeatHex && (
                    <span className="ml-1.5 hidden font-mono text-[11px] text-zinc-500 sm:inline">
                      ({formatHexSpaced(lastHeartbeatHex)})
                    </span>
                  )}
                </>
              ) : (
                <>
                  Sinal ativo • atualizado às{' '}
                  {new Date(lastHeartbeatAt).toLocaleTimeString('pt-BR')}
                </>
              )}
            </span>
          ) : (
            <span className="text-zinc-500">
              {showTechnicalDetails
                ? 'Aguardando Heartbeat BC48…'
                : 'Aguardando conexão com o relógio…'}
            </span>
          )}
        </div>

        <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-zinc-300 select-none">
          <input
            type="checkbox"
            checked={autoReconnect}
            onChange={(e) => onToggleAutoReconnect(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-cyan-400"
          />
          <span>Auto-reconectar</span>
        </label>
      </div>

      {/* Active Find My Phone alert banner */}
      {isAlertRinging && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/50 bg-rose-950/50 px-3.5 py-2.5 text-sm text-rose-100"
        >
          <span className="font-medium">Alerta sonoro "Encontrar Celular" ativo!</span>
          <button
            type="button"
            onClick={onStopAlert}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
          >
            <VolumeX className="h-4 w-4" aria-hidden="true" />
            Parar Som
          </button>
        </div>
      )}

      {/* Primary Action Buttons */}
      <div className="flex flex-col gap-2 sm:flex-row">
        {isConnected ? (
          <button
            type="button"
            onClick={onDisconnect}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-700"
          >
            <BluetoothOff className="h-4 w-4 text-rose-400" aria-hidden="true" />
            Desconectar Relógio
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={!isSupported || isBusy}
              onClick={() => onConnect(false)}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Bluetooth className="h-4 w-4" aria-hidden="true" />
              )}
              {isBusy ? 'Conectando…' : 'Conectar "Relógio"'}
            </button>
            <button
              type="button"
              disabled={!isSupported || isBusy}
              onClick={() => onConnect(true)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800/80 px-4 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <BluetoothConnected className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              Listar Todos BLE
            </button>
          </>
        )}
      </div>

      {lastError && (
        <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
          {lastError}
        </p>
      )}
    </header>
  );
}
