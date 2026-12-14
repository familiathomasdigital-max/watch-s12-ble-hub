import { useCallback, useRef, useState } from 'react';
import { Palette, Sparkles, Watch, Wrench } from 'lucide-react';
import { BluefyBanner } from './components/BluefyBanner';
import { ConnectionHeader } from './components/ConnectionHeader';
import { DeviceHeroCard } from './components/DeviceHeroCard';
import { HexDebugConsole } from './components/HexDebugConsole';
import { QuickCalibrationSection } from './components/QuickCalibrationSection';
import { TriggersSection } from './components/TriggersSection';
import { TxConsoleSection } from './components/TxConsoleSection';
import {
  WatchDashboard,
  type DashboardSection,
} from './components/WatchDashboard';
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

type AppTab = DashboardSection | 'advanced';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('device');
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
          'Pacote não mapeado. Use "Aprender Botão" para registrá-lo.',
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

  const navItems: { id: AppTab; label: string; icon: typeof Watch }[] = [
    { id: 'device', label: 'Dispositivo', icon: Watch },
    { id: 'watchfaces', label: 'Mostradores', icon: Palette },
    { id: 'automations', label: 'Atalhos', icon: Sparkles },
    { id: 'advanced', label: 'Avançado', icon: Wrench },
  ];

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pt-4 pb-28">
        {!ble.isSupported && <BluefyBanner />}

        {activeTab === 'advanced' ? (
          <ConnectionHeader
            isSupported={ble.isSupported}
            status={ble.status}
            deviceName={ble.deviceName}
            lastError={ble.lastError}
            lastHeartbeatAt={ble.lastHeartbeatAt}
            lastHeartbeatHex={ble.lastHeartbeatHex}
            autoReconnect={autoReconnect}
            isAlertRinging={isAlertRinging}
            showTechnicalDetails
            onToggleAutoReconnect={setAutoReconnect}
            onConnect={(fallback) => void ble.connect(fallback)}
            onDisconnect={ble.disconnect}
            onStopAlert={handleStopAlert}
          />
        ) : (
          <DeviceHeroCard
            isSupported={ble.isSupported}
            status={ble.status}
            deviceName={ble.deviceName}
            lastError={ble.lastError}
            lastHeartbeatAt={ble.lastHeartbeatAt}
            autoReconnect={autoReconnect}
            isAlertRinging={isAlertRinging}
            onToggleAutoReconnect={setAutoReconnect}
            onConnect={(fallback) => void ble.connect(fallback)}
            onDisconnect={ble.disconnect}
            onStopAlert={handleStopAlert}
          />
        )}

        <main>
          {activeTab !== 'advanced' ? (
            <WatchDashboard
              section={activeTab}
              isConnected={ble.status === 'connected'}
              triggers={triggers}
              quickCommands={quickCommands}
              isSniffing={ble.isSniffing}
              lastSniffedHex={ble.lastSniffedHex}
              onSendHex={ble.sendHexCommand}
              onUploadWatchface={ble.uploadWatchface}
              onUpdateQuickCommands={setQuickCommands}
              onTestTrigger={(trigger) => void executeTriggerAction(trigger, 'SIMULADO')}
              onUpdateTrigger={handleUpdateTrigger}
              onAddTrigger={handleAddTrigger}
              onStartSniffing={ble.startSniffing}
              onCancelSniffing={ble.cancelSniffing}
              onClearSniffedHex={ble.clearSniffedHex}
              onNavigateSection={(section) => setActiveTab(section)}
            />
          ) : (
            <div className="space-y-6">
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
      </div>

      {/* Mobile Bottom Navigation Bar (MActivePro-style) */}
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-800/90 bg-zinc-950/95 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-4 px-2 py-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition ${
                  isActive
                    ? 'text-cyan-400'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <Icon
                  className={`h-5 w-5 ${isActive ? 'text-cyan-400' : 'text-zinc-500'}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
