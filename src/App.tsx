import { useCallback, useRef, useState } from 'react';
import { BluefyBanner } from './components/BluefyBanner';
import { ConnectionHeader } from './components/ConnectionHeader';
import { HexDebugConsole } from './components/HexDebugConsole';
import { TriggersSection } from './components/TriggersSection';
import { TxConsoleSection } from './components/TxConsoleSection';
import { STORAGE_KEYS } from './constants/ble';
import { DEFAULT_TRIGGERS, DEFAULT_TX_FAVORITES } from './constants/defaults';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useWatchBLE } from './hooks/useWatchBLE';
import type { TxFavorite, WatchTrigger } from './types/watch';
import { playConfirmBeep, playFindPhoneAlert, stopFindPhoneAlert } from './utils/audio';
import { triggerWebhook } from './utils/webhook';

export default function App() {
  const [autoReconnect, setAutoReconnect] = useLocalStorage<boolean>(
    STORAGE_KEYS.AUTO_RECONNECT,
    true,
  );
  const [triggers, setTriggers] = useLocalStorage<WatchTrigger[]>(
    STORAGE_KEYS.TRIGGERS,
    DEFAULT_TRIGGERS,
  );
  const [txFavorites, setTxFavorites] = useLocalStorage<TxFavorite[]>(
    STORAGE_KEYS.TX_FAVORITES,
    DEFAULT_TX_FAVORITES,
  );
  const [isAlertRinging, setIsAlertRinging] = useState(false);

  const triggersRef = useRef(triggers);
  triggersRef.current = triggers;

  const appendLogRef = useRef<
    ((
      direction: 'RX' | 'TX' | 'HB' | 'SYS' | 'HOOK',
      channel: string,
      message: string,
      hex?: string,
      isError?: boolean,
    ) => void) | null
  >(null);

  const executeTriggerAction = useCallback(
    async (trigger: WatchTrigger, source: 'BLE' | 'SIMULADO') => {
      setTriggers((prev) =>
        prev.map((item) =>
          item.id === trigger.id
            ? {
                ...item,
                triggerCount: item.triggerCount + 1,
                lastTriggeredAt: Date.now(),
              }
            : item,
        ),
      );

      appendLogRef.current?.(
        'SYS',
        source,
        `Gatilho "${trigger.name}" acionado (${trigger.actionType})`,
        trigger.hex,
      );

      if (trigger.actionType === 'sound' || trigger.actionType === 'both') {
        setIsAlertRinging(true);
        playFindPhoneAlert(() => setIsAlertRinging(false));
      } else {
        playConfirmBeep();
      }

      if (trigger.actionType === 'webhook' || trigger.actionType === 'both') {
        if (!trigger.webhookUrl.trim()) {
          appendLogRef.current?.(
            'HOOK',
            'WEBHOOK',
            `URL não configurada para "${trigger.name}"`,
            trigger.hex,
            true,
          );
          return;
        }

        const result = await triggerWebhook(trigger.webhookUrl, trigger.webhookMethod, {
          event: 'watch_trigger',
          triggerId: trigger.id,
          triggerName: trigger.name,
          hex: trigger.hex,
          source,
          timestamp: new Date().toISOString(),
        });

        appendLogRef.current?.(
          'HOOK',
          trigger.webhookMethod,
          `${trigger.name}: ${result.statusText} (${result.durationMs}ms)`,
          undefined,
          !result.ok,
        );
      }
    },
    [setTriggers],
  );

  const handlePacketReceived = useCallback(
    (hex: string, channel: 'FF03' | 'AE02' | 'TELEMETRY') => {
      const matched = triggersRef.current.find(
        (t) => t.enabled && t.hex.toUpperCase() === hex.toUpperCase(),
      );

      if (matched) {
        void executeTriggerAction(matched, 'BLE');
      } else {
        appendLogRef.current?.(
          'SYS',
          channel,
          'Pacote não mapeado. Use "Capturar Novo Botão" para registrá-lo.',
          hex,
        );
      }
    },
    [executeTriggerAction],
  );

  const ble = useWatchBLE({
    autoReconnect,
    onPacketReceived: handlePacketReceived,
  });

  appendLogRef.current = ble.appendLog;

  const handleAddTrigger = useCallback(
    (newTrigger: Omit<WatchTrigger, 'id' | 'triggerCount'>) => {
      setTriggers((prev) => [
        ...prev,
        {
          ...newTrigger,
          id: `trigger-${Date.now()}`,
          triggerCount: 0,
        },
      ]);
    },
    [setTriggers],
  );

  const handleUpdateTrigger = useCallback(
    (id: string, patch: Partial<WatchTrigger>) => {
      setTriggers((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [setTriggers],
  );

  const handleDeleteTrigger = useCallback(
    (id: string) => {
      setTriggers((prev) => prev.filter((item) => item.id !== id));
    },
    [setTriggers],
  );

  const handleAddFavorite = useCallback(
    (fav: Omit<TxFavorite, 'id'>) => {
      setTxFavorites((prev) => [
        ...prev,
        {
          ...fav,
          id: `fav-${Date.now()}`,
        },
      ]);
    },
    [setTxFavorites],
  );

  const handleRemoveFavorite = useCallback(
    (id: string) => {
      setTxFavorites((prev) => prev.filter((item) => item.id !== id));
    },
    [setTxFavorites],
  );

  const handleStopAlert = useCallback(() => {
    stopFindPhoneAlert();
    setIsAlertRinging(false);
  }, []);

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-4 pb-10">
        {!ble.isSupported && <BluefyBanner />}

        <ConnectionHeader
          isSupported={ble.isSupported}
          status={ble.status}
          deviceName={ble.deviceName}
          lastError={ble.lastError}
          lastHeartbeatAt={ble.lastHeartbeatAt}
          lastHeartbeatHex={ble.lastHeartbeatHex}
          autoReconnect={autoReconnect}
          isAlertRinging={isAlertRinging}
          onToggleAutoReconnect={setAutoReconnect}
          onConnect={(fallback) => void ble.connect(fallback)}
          onDisconnect={ble.disconnect}
          onStopAlert={handleStopAlert}
        />

        <main className="space-y-6">
          <TriggersSection
            triggers={triggers}
            isConnected={ble.status === 'connected'}
            isSniffing={ble.isSniffing}
            lastSniffedHex={ble.lastSniffedHex}
            onStartSniffing={ble.startSniffing}
            onCancelSniffing={ble.cancelSniffing}
            onClearSniffedHex={ble.clearSniffedHex}
            onAddTrigger={handleAddTrigger}
            onUpdateTrigger={handleUpdateTrigger}
            onDeleteTrigger={handleDeleteTrigger}
            onTestTrigger={(trigger) => void executeTriggerAction(trigger, 'SIMULADO')}
          />

          <TxConsoleSection
            isConnected={ble.status === 'connected'}
            favorites={txFavorites}
            onSendHex={ble.sendHexCommand}
            onAddFavorite={handleAddFavorite}
            onRemoveFavorite={handleRemoveFavorite}
          />

          <HexDebugConsole logs={ble.logs} onClearLogs={ble.clearLogs} />
        </main>

        <footer className="border-t border-zinc-900 pt-4 text-center text-xs text-zinc-500">
          Watch S12 (UA3) • Protocolo Bluetrum/Jieli • Serviço Principal{' '}
          <code className="font-mono text-zinc-400">0x01FF</code> (RX{' '}
          <code className="font-mono text-zinc-400">FF03</code> / TX{' '}
          <code className="font-mono text-zinc-400">FF02</code>)
        </footer>
      </div>
    </div>
  );
}
