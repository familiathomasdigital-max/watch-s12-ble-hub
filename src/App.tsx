import { useCallback, useRef, useState } from 'react';
import { Watch, Wrench } from 'lucide-react';
import { BluefyBanner } from './components/BluefyBanner';
import { ConnectionHeader } from './components/ConnectionHeader';
import { HexDebugConsole } from './components/HexDebugConsole';
import { QuickCalibrationSection } from './components/QuickCalibrationSection';
import { TriggersSection } from './components/TriggersSection';
import { TxConsoleSection } from './components/TxConsoleSection';
import { WatchDashboard } from './components/WatchDashboard';
import { STORAGE_KEYS } from './constants/ble';
import {
  DEFAULT_QUICK_COMMANDS,
  DEFAULT_TRIGGERS,
  DEFAULT_TX_FAVORITES,
} from './constants/defaults';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useWatchBLE } from './hooks/useWatchBLE';
import type {
  QuickCommandsConfig,
  TxFavorite,
  WatchTrigger,
} from './types/watch';
import {
  playConfirmBeep,
  playFindPhoneAlert,
  stopFindPhoneAlert,
} from './utils/audio';
import { triggerWebhook } from './utils/webhook';

type AppTab = 'watch' | 'advanced';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('watch');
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
  const [quickCommands, setQuickCommands] = useLocalStorage<QuickCommandsConfig>(
    STORAGE_KEYS.QUICK_COMMANDS,
    DEFAULT_QUICK_COMMANDS,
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
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-4 pb-12">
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
          showTechnicalDetails={activeTab === 'advanced'}
          onToggleAutoReconnect={setAutoReconnect}
          onConnect={(fallback) => void ble.connect(fallback)}
          onDisconnect={ble.disconnect}
          onStopAlert={handleStopAlert}
        />

        {/* Navigation Tabs */}
        <nav
          aria-label="Modos do aplicativo"
          role="tablist"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-900/90 p-1.5"
        >
          <button
            type="button"
            role="tab"
            id="tab-watch"
            aria-selected={activeTab === 'watch'}
            aria-controls="panel-watch"
            onClick={() => setActiveTab('watch')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition ${
              activeTab === 'watch'
                ? 'bg-cyan-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Watch className="h-4 w-4" aria-hidden="true" />
            Meu Relógio
          </button>

          <button
            type="button"
            role="tab"
            id="tab-advanced"
            aria-selected={activeTab === 'advanced'}
            aria-controls="panel-advanced"
            onClick={() => setActiveTab('advanced')}
            className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition ${
              activeTab === 'advanced'
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Wrench className="h-4 w-4" aria-hidden="true" />
            Avançado / Lab
          </button>
        </nav>

        <main>
          {activeTab === 'watch' ? (
            <div role="tabpanel" id="panel-watch" aria-labelledby="tab-watch">
              <WatchDashboard
                isConnected={ble.status === 'connected'}
                triggers={triggers}
                quickCommands={quickCommands}
                isSniffing={ble.isSniffing}
                lastSniffedHex={ble.lastSniffedHex}
                onSendHex={ble.sendHexCommand}
                onUpdateQuickCommands={setQuickCommands}
                onTestTrigger={(trigger) => void executeTriggerAction(trigger, 'SIMULADO')}
                onUpdateTrigger={handleUpdateTrigger}
                onAddTrigger={handleAddTrigger}
                onStartSniffing={ble.startSniffing}
                onCancelSniffing={ble.cancelSniffing}
                onClearSniffedHex={ble.clearSniffedHex}
              />
            </div>
          ) : (
            <div
              role="tabpanel"
              id="panel-advanced"
              aria-labelledby="tab-advanced"
              className="space-y-6"
            >
              <QuickCalibrationSection
                config={quickCommands}
                onChange={setQuickCommands}
              />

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
            </div>
          )}
        </main>

        <footer className="border-t border-zinc-900 pt-4 text-center text-xs text-zinc-500">
          Watch S12 (UA3) • MActivePro BLE Hub
        </footer>
      </div>
    </div>
  );
}
