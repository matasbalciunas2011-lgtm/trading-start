import { useState } from 'react';
import { Bell, BellOff, BellRing, Plus, RotateCcw, Trash2, Volume2, VolumeX } from 'lucide-react';
import { formatEur } from '../lib/indicators';
import type {
  AlertCondition,
  AlertRuleRecord,
  StockQuote,
  TriggeredAlertEvent,
} from '../types';

interface AlertsViewProps {
  alerts: AlertRuleRecord[];
  events: TriggeredAlertEvent[];
  quotesMap: Map<string, StockQuote>;
  notificationPermission: NotificationPermission | 'unsupported';
  soundEnabled: boolean;
  onToggleSound: () => void;
  onRequestNotificationPermission: () => void;
  onTestAlert: () => void;
  onCreateAlert: (input: {
    symbol: string;
    condition: AlertCondition;
    threshold: number;
    label: string;
  }) => Promise<void>;
  onToggleAlert: (id: string, active: boolean) => Promise<void>;
  onResetAlert: (id: string) => Promise<void>;
  onDeleteAlert: (id: string) => Promise<void>;
  onClearEvents: () => void;
  onSelectSymbol: (symbol: string) => void;
}

const CONDITION_LABEL: Record<AlertCondition, string> = {
  price_above: 'Price goes above (€)',
  price_below: 'Price falls below (€)',
  change_pct_above: 'Jumps more than today (%)',
  rel_volume_above: 'Trading activity higher than (x)',
};

export function AlertsView({
  alerts,
  events,
  quotesMap,
  notificationPermission,
  soundEnabled,
  onToggleSound,
  onRequestNotificationPermission,
  onTestAlert,
  onCreateAlert,
  onToggleAlert,
  onResetAlert,
  onDeleteAlert,
  onClearEvents,
  onSelectSymbol,
}: AlertsViewProps) {
  const [symbol, setSymbol] = useState('SOUN');
  const [condition, setCondition] = useState<AlertCondition>('price_above');
  const [threshold, setThreshold] = useState('');
  const [label, setLabel] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const cleanSym = symbol.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
    const num = Number(threshold);
    if (!cleanSym) {
      setFormErr('Enter a valid stock symbol.');
      return;
    }
    if (!Number.isFinite(num)) {
      setFormErr('Enter a number for the alert trigger.');
      return;
    }
    const autoLabel =
      label.trim() ||
      (condition === 'price_above'
        ? `${cleanSym} went above ${formatEur(num)}`
        : condition === 'price_below'
        ? `${cleanSym} fell below ${formatEur(num)}`
        : condition === 'change_pct_above'
        ? `${cleanSym} jumped more than +${num}%`
        : `${cleanSym} activity higher than ${num}x normal`);
    try {
      await onCreateAlert({
        symbol: cleanSym,
        condition,
        threshold: num,
        label: autoLabel,
      });
      setThreshold('');
      setLabel('');
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Could not save alert.');
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-8 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Alerts</h1>
          <p className="text-xs text-zinc-400">
            Balt Trading checks every live price update automatically. Get a pop-up notification and optional sound when a stock moves how you want.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-500 transition-colors"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-white" /> : <VolumeX className="h-3.5 w-3.5 text-zinc-500" />}
            <span>{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
          </button>

          {notificationPermission === 'granted' ? (
            <button
              type="button"
              onClick={onTestAlert}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-400 bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>Test Alert</span>
            </button>
          ) : notificationPermission === 'unsupported' ? (
            <button
              type="button"
              onClick={onTestAlert}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Test Alert</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRequestNotificationPermission}
              className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>
                {notificationPermission === 'denied' ? 'Pop-ups Blocked (In-App Active)' : 'Turn On Notifications'}
              </span>
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-zinc-800 bg-[#111113] p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold text-white">Create a Simple Alert</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
          <label className="block">
            <span className="text-zinc-400 block mb-1">Stock symbol</span>
            <input
              type="text"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              placeholder="SOUN"
              className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-3 py-2 font-mono text-white focus:border-zinc-300 focus:outline-none"
              required
            />
          </label>

          <label className="block">
            <span className="text-zinc-400 block mb-1">Notify me when</span>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as AlertCondition)}
              className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-3 py-2 text-white focus:border-zinc-300 focus:outline-none"
            >
              {Object.entries(CONDITION_LABEL).map(([val, text]) => (
                <option key={val} value={val}>
                  {text}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-zinc-400 block mb-1">Number</span>
            <input
              type="number"
              step="any"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              placeholder={
                condition === 'change_pct_above'
                  ? 'e.g. 8'
                  : condition === 'rel_volume_above'
                  ? 'e.g. 2.5'
                  : 'e.g. 5.20'
              }
              className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-3 py-2 font-mono tabular-nums text-white focus:border-zinc-300 focus:outline-none"
              required
            />
          </label>

          <label className="block">
            <span className="text-zinc-400 block mb-1">Reminder note (optional)</span>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={120}
              placeholder="Ready to check chart"
              className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-3 py-2 text-white placeholder:text-zinc-500 focus:border-zinc-300 focus:outline-none"
            />
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Save Alert</span>
            </button>
          </div>
        </div>
        {formErr && <p className="text-xs text-zinc-200">{formErr}</p>}
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 space-y-3">
          <h2 className="text-sm font-semibold text-white">My Alerts ({alerts.length})</h2>
          <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#111113]">
            {alerts.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-1">
                <p className="text-sm text-zinc-200">No alerts yet.</p>
                <p className="text-xs text-zinc-500">
                  Create one above, or click a quick alert button on any stock’s Live Chart.
                </p>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                    <th className="py-3 pl-4 pr-3">Stock &amp; Rule</th>
                    <th className="py-3 px-3 text-right">Now</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {alerts.map((rule) => {
                    const q = quotesMap.get(rule.symbol);
                    const currentVal = !q
                      ? '—'
                      : rule.condition === 'change_pct_above'
                      ? `${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}%`
                      : rule.condition === 'rel_volume_above'
                      ? `${q.relVolume.toFixed(2)}x`
                      : formatEur(q.priceEur);
                    return (
                      <tr key={rule.id} className="hover:bg-zinc-800/40">
                        <td className="py-3 pl-4 pr-3">
                          <button
                            type="button"
                            onClick={() => onSelectSymbol(rule.symbol)}
                            className="font-mono text-sm font-semibold text-white hover:underline"
                          >
                            {rule.symbol}
                          </button>
                          <div className="text-[11px] text-zinc-400">{rule.label}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-300">
                          {currentVal}
                        </td>
                        <td className="py-3 px-3 text-xs font-medium text-zinc-200">
                          {rule.triggered ? 'HIT' : rule.active ? 'Watching' : 'Paused'}
                        </td>
                        <td className="py-3 pl-3 pr-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {rule.triggered ? (
                              <button
                                type="button"
                                onClick={() => void onResetAlert(rule.id)}
                                className="inline-flex items-center gap-1 text-zinc-200 hover:text-white"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Reset</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void onToggleAlert(rule.id, !rule.active)}
                                title={rule.active ? 'Pause alert' : 'Turn alert back on'}
                                className="text-zinc-400 hover:text-white"
                              >
                                {rule.active ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void onDeleteAlert(rule.id)}
                              aria-label={`Delete alert ${rule.label}`}
                              className="p-1 text-zinc-500 hover:text-white"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Alert History ({events.length})</h2>
            {events.length > 0 && (
              <button
                type="button"
                onClick={onClearEvents}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Clear list
              </button>
            )}
          </div>
          <div className="rounded-lg border border-zinc-800 bg-[#111113] divide-y divide-zinc-800">
            {events.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-zinc-500">
                Alerts that trigger will show up here automatically.
              </div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => onSelectSymbol(ev.symbol)}
                      className="font-mono text-sm font-semibold text-white hover:underline"
                    >
                      {ev.symbol} · {formatEur(ev.priceEur)}
                    </button>
                    <p className="text-xs text-zinc-200">{ev.label}</p>
                    <p className="text-[11px] text-zinc-400">{ev.message}</p>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-500 whitespace-nowrap shrink-0">
                    {new Date(ev.triggeredAtMs).toLocaleTimeString([], { hour12: false })}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
