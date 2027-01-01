import { useMemo, useState } from 'react';
import { Bot, Play, Plus, RotateCcw, Server, Square, X } from 'lucide-react';
import { formatEur, formatSignedEur, roundPrice } from '../lib/indicators';
import { type AiStrategy } from '../lib/autoTrader';
import type { ServerAiPosition, ServerAiState, StockQuote } from '../types';

interface ServerAiPanelProps {
  aiState: ServerAiState | null;
  aiBusy: boolean;
  aiError: string | null;
  quotesMap: Map<string, StockQuote>;
  quotesCount: number;
  isSignedIn: boolean;
  userEmail?: string | null;
  onStartAi: () => void;
  onStopAi: () => void;
  onChangeStrategy: (strategy: AiStrategy) => void;
  onBuyTopPick: () => void;
  onManualBuy: (order: {
    symbol: string;
    amountEur?: number;
    shares?: number;
    stopLossEur?: number;
    target1Eur?: number;
    target2Eur?: number;
    notes?: string;
  }) => Promise<void>;
  onClosePosition: (positionId: string) => void;
  onResetBalance: (balanceEur: number, resetHistory: boolean) => Promise<void>;
  onSelectSymbol: (symbol: string) => void;
  onDismissError: () => void;
}

export function ServerAiPanel({
  aiState,
  aiBusy,
  aiError,
  quotesMap,
  quotesCount,
  isSignedIn,
  userEmail,
  onStartAi,
  onStopAi,
  onChangeStrategy,
  onBuyTopPick,
  onManualBuy,
  onClosePosition,
  onResetBalance,
  onSelectSymbol,
  onDismissError,
}: ServerAiPanelProps) {
  const [showReset, setShowReset] = useState(false);
  const [resetInput, setResetInput] = useState(String(aiState?.startingBalanceEur ?? 100));
  const [resetHistory, setResetHistory] = useState(false);
  const [resetErr, setResetErr] = useState<string | null>(null);

  const [showBuyForm, setShowBuyForm] = useState(false);
  const [buyMode, setBuyMode] = useState<'eur' | 'shares'>('eur');
  const [newSymbol, setNewSymbol] = useState('');
  const [newAmount, setNewAmount] = useState('32');
  const [newStop, setNewStop] = useState('');
  const [newT1, setNewT1] = useState('');
  const [newT2, setNewT2] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [buyErr, setBuyErr] = useState<string | null>(null);
  const [tradeFilter, setTradeFilter] = useState<'all' | 'open' | 'closed'>('all');

  const strategy: AiStrategy = aiState?.strategy ?? 'scalp5';
  const enabled = Boolean(aiState?.enabled);
  const openPositions = aiState?.openPositions ?? [];
  const closedPositions = aiState?.closedPositions ?? [];
  const logs = aiState?.logs ?? [];

  const metrics = useMemo(() => {
    const start = aiState?.startingBalanceEur ?? 100;
    const cash = aiState?.cashBalanceEur ?? start;
    let openVal = 0;
    let openPnl = 0;
    let invested = 0;
    for (const p of openPositions) {
      const live = quotesMap.get(p.symbol)?.priceEur ?? p.entryPriceEur;
      invested += p.shares * p.entryPriceEur;
      openVal += p.shares * live;
      openPnl += p.shares * (live - p.entryPriceEur);
    }
    const equity = cash + openVal;
    const totalReturnEur = equity - start;
    const totalReturnPct = start > 0 ? (totalReturnEur / start) * 100 : 0;
    const wins = aiState?.winsCount ?? 0;
    const losses = aiState?.lossesCount ?? 0;
    const totalClosed = aiState?.tradesCount ?? 0;
    const winRate = totalClosed > 0 ? Math.round((wins / totalClosed) * 100) : null;
    return {
      start,
      cash,
      invested,
      openVal,
      openPnl,
      equity,
      totalReturnEur,
      totalReturnPct,
      wins,
      losses,
      totalClosed,
      winRate,
    };
  }, [aiState, openPositions, quotesMap]);

  const combinedRows: ServerAiPosition[] = useMemo(() => {
    if (tradeFilter === 'open') return openPositions.slice(0, 20);
    if (tradeFilter === 'closed') return closedPositions.slice(0, 50);
    return [...openPositions, ...closedPositions].slice(0, 60);
  }, [openPositions, closedPositions, tradeFilter]);

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErr(null);
    const val = Number(resetInput);
    if (!Number.isFinite(val) || val < 1 || val > 10_000_000) {
      setResetErr('Enter a balance between €1 and €10,000,000.');
      return;
    }
    try {
      await onResetBalance(val, resetHistory);
      setShowReset(false);
    } catch (err) {
      setResetErr(err instanceof Error ? err.message : 'Could not update balance.');
    }
  };

  const handleManualBuySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBuyErr(null);
    const sym = newSymbol.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
    const rawAmt = Number(newAmount);
    if (!sym) {
      setBuyErr('Enter a valid stock symbol.');
      return;
    }
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
      setBuyErr('Amount must be greater than zero.');
      return;
    }
    try {
      await onManualBuy({
        symbol: sym,
        amountEur: buyMode === 'eur' ? rawAmt : undefined,
        shares: buyMode === 'shares' ? rawAmt : undefined,
        stopLossEur: Number(newStop) || undefined,
        target1Eur: Number(newT1) || undefined,
        target2Eur: Number(newT2) || undefined,
        notes: newNotes.trim() || undefined,
      });
      setShowBuyForm(false);
      setNewSymbol('');
      setNewStop('');
      setNewT1('');
      setNewT2('');
      setNewNotes('');
    } catch (err) {
      setBuyErr(err instanceof Error ? err.message : 'Could not place demo buy.');
    }
  };

  return (
    <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5 space-y-4">
      {/* Header & Single Account Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
              enabled
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                : 'border-zinc-700 bg-zinc-900 text-zinc-300'
            }`}
          >
            <Bot className="h-4.5 w-4.5" />
          </div>
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold text-white">Demo Account</h1>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  enabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                {enabled ? 'AI Mode ON' : 'AI Mode OFF'}
              </span>
              <span className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300">
                <Server className="h-2.5 w-2.5" />
                {isSignedIn && userEmail ? `${userEmail} · Auto-Saved` : 'Personal Account · Auto-Saved'}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              {enabled
                ? 'AI trades your personal demo account every second, auto-saves everything, and stays ON even if you log out or close this tab.'
                : 'Your private demo account (separate for every user). Turn AI ON to auto-trade every second, or trade manually — logging back in always resumes this exact account.'}
            </p>
            {aiState && !aiState.serverContinuousLoop && (
              <p className="text-[11px] text-amber-300">
                Serverless host detected: Vercel pauses background timers between visits unless triggered by a scheduled wake.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={strategy}
            onChange={(e) => onChangeStrategy(e.target.value as AiStrategy)}
            disabled={aiBusy}
            aria-label="AI strategy"
            className="rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
          >
            <option value="scalp5">5% Goal (up to 10 trades)</option>
            <option value="balanced">Balanced (up to 10 trades)</option>
            <option value="aggressive">Fast Movers (up to 10 trades)</option>
            <option value="conservative">Steady (up to 10 trades)</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setResetInput(String(metrics.start));
              setResetErr(null);
              setResetHistory(false);
              setShowBuyForm(false);
              setShowReset((v) => !v);
            }}
            disabled={aiBusy}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Balance</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBuyErr(null);
              setShowReset(false);
              setShowBuyForm((v) => !v);
            }}
            disabled={aiBusy}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white hover:border-zinc-500 disabled:opacity-50"
          >
            {showBuyForm ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
            <span>{showBuyForm ? 'Cancel' : 'Demo Buy'}</span>
          </button>

          <button
            type="button"
            onClick={onBuyTopPick}
            disabled={aiBusy}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:border-zinc-500 disabled:opacity-50"
          >
            <Play className="h-3 w-3" />
            <span>{aiBusy ? 'Working...' : 'Buy Top Pick'}</span>
          </button>

          <button
            type="button"
            onClick={enabled ? onStopAi : onStartAi}
            disabled={aiBusy}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
              enabled
                ? 'bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30'
                : 'bg-emerald-500 text-black hover:bg-emerald-400'
            }`}
          >
            {enabled ? <Square className="h-3 w-3" /> : <Bot className="h-3.5 w-3.5" />}
            <span>{enabled ? 'Stop AI' : 'Start AI'}</span>
          </button>
        </div>
      </div>

      {aiError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          <span>{aiError}</span>
          <button type="button" onClick={onDismissError} aria-label="Dismiss error">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Set Balance Drawer */}
      {showReset && (
        <form
          onSubmit={handleResetSubmit}
          className="rounded-md border border-zinc-700 bg-[#09090B] p-3.5 space-y-3 text-xs"
        >
          <div className="flex flex-wrap gap-2">
            {[100, 250, 500, 1000, 5000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setResetInput(String(preset))}
                className={`rounded border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                  Number(resetInput) === preset
                    ? 'border-white bg-white text-black font-semibold'
                    : 'border-zinc-700 bg-[#111113] text-zinc-200 hover:border-zinc-400'
                }`}
              >
                €{preset.toLocaleString()}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-zinc-300">
              <span>Starting balance (€):</span>
              <input
                type="number"
                min="1"
                max="10000000"
                step="any"
                value={resetInput}
                onChange={(e) => setResetInput(e.target.value)}
                className="w-28 rounded border border-zinc-700 bg-[#111113] px-2 py-1 font-mono text-white focus:border-zinc-400 focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={resetHistory}
                onChange={(e) => setResetHistory(e.target.checked)}
                className="rounded border-zinc-600"
              />
              <span>Clear all trades &amp; start fresh</span>
            </label>
            <button
              type="submit"
              disabled={aiBusy}
              className="rounded bg-white px-3 py-1 font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setShowReset(false)}
              className="text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
          {resetErr && <p className="text-red-300">{resetErr}</p>}
        </form>
      )}

      {/* Manual Demo Buy Drawer (same single account!) */}
      {showBuyForm && (
        <form
          onSubmit={handleManualBuySubmit}
          className="rounded-md border border-zinc-700 bg-[#09090B] p-3.5 space-y-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-white">Manual Demo Buy (same account)</span>
            <div className="inline-flex rounded border border-zinc-800 bg-[#111113] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setBuyMode('eur')}
                className={`rounded px-2.5 py-0.5 font-medium ${buyMode === 'eur' ? 'bg-white text-black' : 'text-zinc-400'}`}
              >
                By € Amount
              </button>
              <button
                type="button"
                onClick={() => setBuyMode('shares')}
                className={`rounded px-2.5 py-0.5 font-medium ${buyMode === 'shares' ? 'bg-white text-black' : 'text-zinc-400'}`}
              >
                By Shares
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            <label className="block">
              <span className="text-zinc-400 block mb-1">Symbol</span>
              <input
                type="text"
                value={newSymbol}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase();
                  setNewSymbol(v);
                  const found = quotesMap.get(v.trim());
                  if (found) {
                    setNewStop(String(roundPrice(found.priceEur * 0.94)));
                    setNewT1(String(roundPrice(found.priceEur * 1.08)));
                    setNewT2(String(roundPrice(found.priceEur * 1.16)));
                  }
                }}
                placeholder="SOUN"
                className="w-full rounded border border-zinc-700 bg-[#111113] px-2.5 py-1.5 font-mono text-white focus:border-zinc-300 focus:outline-none"
                required
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">{buyMode === 'eur' ? 'Amount (€)' : 'Shares'}</span>
              <input
                type="number"
                step="any"
                min="0.001"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="w-full rounded border border-zinc-700 bg-[#111113] px-2.5 py-1.5 font-mono text-white focus:border-zinc-300 focus:outline-none"
                required
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">Stop (€)</span>
              <input
                type="number"
                step="any"
                value={newStop}
                onChange={(e) => setNewStop(e.target.value)}
                placeholder="-6%"
                className="w-full rounded border border-zinc-700 bg-[#111113] px-2.5 py-1.5 font-mono text-white focus:border-zinc-300 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">Target 1 (€)</span>
              <input
                type="number"
                step="any"
                value={newT1}
                onChange={(e) => setNewT1(e.target.value)}
                placeholder="+8%"
                className="w-full rounded border border-zinc-700 bg-[#111113] px-2.5 py-1.5 font-mono text-white focus:border-zinc-300 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">Note</span>
              <input
                type="text"
                maxLength={120}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional"
                className="w-full rounded border border-zinc-700 bg-[#111113] px-2.5 py-1.5 text-white focus:border-zinc-300 focus:outline-none"
              />
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={aiBusy}
                className="w-full rounded bg-white px-3 py-1.5 font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
              >
                {aiBusy ? 'Buying...' : 'Buy Live'}
              </button>
            </div>
          </div>
          {buyErr && <p className="text-red-300">{buyErr}</p>}
        </form>
      )}

      {/* Single Unified Demo Account Summary Metrics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-md border border-zinc-800 bg-[#09090B] p-3">
          <div className="text-zinc-400">Total Value</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
            {formatEur(metrics.equity)}
          </div>
          <div className="font-mono text-[11px] text-zinc-400">
            Free cash: {formatEur(metrics.cash)}
          </div>
        </div>
        <div className="rounded-md border border-zinc-800 bg-[#09090B] p-3">
          <div className="text-zinc-400">Total Return</div>
          <div
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              metrics.totalReturnEur > 0
                ? 'text-emerald-400'
                : metrics.totalReturnEur < 0
                ? 'text-red-400'
                : 'text-white'
            }`}
          >
            {formatSignedEur(metrics.totalReturnEur)}
          </div>
          <div
            className={`font-mono text-[11px] ${
              metrics.totalReturnPct > 0
                ? 'text-emerald-400'
                : metrics.totalReturnPct < 0
                ? 'text-red-400'
                : 'text-zinc-400'
            }`}
          >
            {metrics.totalReturnPct >= 0 ? '+' : ''}
            {metrics.totalReturnPct.toFixed(2)}% vs {formatEur(metrics.start)}
          </div>
        </div>
        <div className="rounded-md border border-zinc-800 bg-[#09090B] p-3">
          <div className="text-zinc-400">Open P&amp;L / Win Rate</div>
          <div
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              metrics.openPnl > 0 ? 'text-emerald-400' : metrics.openPnl < 0 ? 'text-red-400' : 'text-white'
            }`}
          >
            {formatSignedEur(metrics.openPnl)}
          </div>
          <div className="font-mono text-[11px] text-zinc-400">
            {metrics.winRate !== null ? `${metrics.winRate}% win` : 'No closes'} ({metrics.wins}W/{metrics.losses}L) · {quotesCount} live
          </div>
        </div>
      </div>

      {/* Live heartbeat status strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-800 bg-[#09090B] px-3 py-2 text-[11px] font-mono">
        <div className="flex flex-wrap items-center gap-3 text-zinc-300">
          <span className={enabled ? 'text-emerald-400 font-semibold' : 'text-zinc-400'}>
            {enabled
              ? `● LIVE SERVER (1s · ${aiState?.totalTicks ?? 0} checks${
                  aiState?.lastTickAtMs
                    ? ` · ${new Date(aiState.lastTickAtMs).toLocaleTimeString([], { hour12: false })}`
                    : ''
                })`
              : '○ AI PAUSED (same demo account saved)'}
          </span>
        </div>
        {aiState?.lastStatusMsg && (
          <span className="text-zinc-300 truncate max-w-[440px]">{aiState.lastStatusMsg}</span>
        )}
      </div>

      {/* Unified Trades Table */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-medium text-zinc-400">
            Trades ({openPositions.length}/10 open · {closedPositions.length} closed)
          </div>
          <div className="inline-flex rounded-md border border-zinc-800 bg-[#09090B] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setTradeFilter('all')}
              className={`rounded px-2.5 py-0.5 font-medium transition-colors ${
                tradeFilter === 'all' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              All ({openPositions.length + closedPositions.length})
            </button>
            <button
              type="button"
              onClick={() => setTradeFilter('open')}
              className={`rounded px-2.5 py-0.5 font-medium transition-colors ${
                tradeFilter === 'open' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Open ({openPositions.length})
            </button>
            <button
              type="button"
              onClick={() => setTradeFilter('closed')}
              className={`rounded px-2.5 py-0.5 font-medium transition-colors ${
                tradeFilter === 'closed' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Closed ({closedPositions.length})
            </button>
          </div>
        </div>
        {combinedRows.length === 0 ? (
          <div className="rounded-md border border-zinc-800/80 bg-[#09090B] px-3 py-2.5 text-xs text-zinc-500">
            {tradeFilter === 'closed'
              ? 'No closed trades yet. When the AI or you sell a stock, it will appear here with the exact € and % result.'
              : tradeFilter === 'open'
              ? 'No open trades right now.'
              : (
                <>
                  No trades yet. Press <span className="text-zinc-200 font-medium">Start AI</span> to auto-trade this demo account, or click{' '}
                  <span className="text-zinc-200 font-medium">Demo Buy</span> / <span className="text-zinc-200 font-medium">Buy Top Pick</span>.
                </>
              )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-zinc-800 bg-[#09090B]">
            <table className="w-full min-w-[740px] border-collapse text-left text-[11px] font-mono">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400 font-sans">
                  <th className="py-2 pl-3 pr-2">Status</th>
                  <th className="py-2 px-2">Mode</th>
                  <th className="py-2 px-2">Stock</th>
                  <th className="py-2 px-2 text-right">Bought At</th>
                  <th className="py-2 px-2 text-right">Now / Sold</th>
                  <th className="py-2 px-2 text-right">Size</th>
                  <th className="py-2 px-2 text-right">P&amp;L (€)</th>
                  <th className="py-2 px-2 text-right">Return %</th>
                  <th className="py-2 px-2">Plan</th>
                  <th className="py-2 pl-2 pr-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {combinedRows.map((pos) => {
                  const isManual = pos.notes?.startsWith('MANUAL:');
                  const livePrice =
                    pos.status === 'open'
                      ? quotesMap.get(pos.symbol)?.priceEur ?? pos.entryPriceEur
                      : pos.exitPriceEur ?? pos.entryPriceEur;
                  const cost = pos.shares * pos.entryPriceEur;
                  const pnl =
                    pos.status === 'open'
                      ? pos.shares * (livePrice - pos.entryPriceEur)
                      : pos.realizedPnlEur ?? pos.shares * (livePrice - pos.entryPriceEur);
                  const pnlPct =
                    cost > 0
                      ? (pnl / cost) * 100
                      : pos.entryPriceEur > 0
                      ? ((livePrice - pos.entryPriceEur) / pos.entryPriceEur) * 100
                      : 0;
                  const toneClass =
                    pnl > 0 ? 'text-emerald-400' : pnl < 0 ? 'text-red-400' : 'text-zinc-300';
                  return (
                    <tr key={pos.id} className="hover:bg-zinc-900/70">
                      <td className="py-2 pl-3 pr-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                            pos.status === 'open'
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          {pos.status === 'open' ? 'HOLDING' : 'CLOSED'}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                            isManual ? 'bg-zinc-800 text-zinc-300' : 'bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {isManual ? 'MANUAL' : 'AI'}
                        </span>
                      </td>
                      <td className="py-2 px-2">
                        <button
                          type="button"
                          onClick={() => onSelectSymbol(pos.symbol)}
                          className="font-bold text-white hover:underline"
                        >
                          {pos.symbol}
                        </button>
                      </td>
                      <td className="py-2 px-2 text-right text-zinc-300">{formatEur(pos.entryPriceEur)}</td>
                      <td className="py-2 px-2 text-right text-white font-semibold">{formatEur(livePrice)}</td>
                      <td className="py-2 px-2 text-right text-zinc-300">{formatEur(cost)}</td>
                      <td className={`py-2 px-2 text-right font-semibold ${toneClass}`}>
                        {formatSignedEur(pnl)}
                      </td>
                      <td className={`py-2 px-2 text-right font-semibold tabular-nums ${toneClass}`}>
                        {pnlPct >= 0 ? '+' : ''}
                        {pnlPct.toFixed(2)}%
                      </td>
                      <td className="py-2 px-2 font-sans text-zinc-400 whitespace-nowrap">
                        {isManual ? 'Manual' : pos.holdHorizon === 'HOLD_1H' ? 'Hold 1h+' : '1–2m Scalp'}
                      </td>
                      <td className="py-2 pl-2 pr-3 text-right">
                        {pos.status === 'open' ? (
                          <button
                            type="button"
                            onClick={() => onClosePosition(pos.id)}
                            disabled={aiBusy}
                            className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] font-sans text-zinc-200 hover:border-zinc-500 hover:text-white disabled:opacity-50"
                          >
                            Sell
                          </button>
                        ) : (
                          <span className="text-[10px] font-sans text-zinc-500">Closed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Activity Log */}
      {logs.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-zinc-400">Recent Account Activity</div>
          <div className="max-h-36 overflow-y-auto rounded-md border border-zinc-800 bg-[#09090B] divide-y divide-zinc-800/60 text-[11px] font-mono">
            {logs.slice(0, 12).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`shrink-0 text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                      entry.action === 'BUY'
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : entry.action === 'SELL'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {entry.action}
                  </span>
                  <span className="font-bold text-white shrink-0">{entry.symbol}</span>
                  <span className="font-sans text-zinc-400 truncate">{entry.reason}</span>
                </div>
                <span className="text-zinc-500 shrink-0 tabular-nums">
                  {new Date(entry.timeMs).toLocaleTimeString([], { hour12: false })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-[10px] text-zinc-500">
        Real markets can always move against a trade, so no tool can guarantee +5%/day or zero losses — strict stops, breakeven shields &amp; profit locks limit risk.
      </p>
    </section>
  );
}
