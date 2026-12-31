import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Search,
  Square,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { formatEur, formatSignedEur, roundPrice } from '../lib/indicators';
import {
  AI_STRATEGY_CONFIG,
  evaluateHoldHorizon,
  getAiRiskState,
  isAiPosition,
  type AiLogEntry,
  type AiPick,
  type AiStrategy,
} from '../lib/autoTrader';
import { MiniLiveChart } from './MiniLiveChart';
import type { DemoAccountRecord, PositionRecord, StockQuote } from '../types';

interface PortfolioViewProps {
  demoAccount: DemoAccountRecord | null;
  positions: PositionRecord[];
  quotes: StockQuote[];
  quotesMap: Map<string, StockQuote>;
  isSignedIn: boolean;
  emailVerified: boolean;
  aiEnabled: boolean;
  aiStrategy: AiStrategy;
  aiBusy: boolean;
  aiStatusMsg: string | null;
  aiLogs: AiLogEntry[];
  lastAiCheckMs: number | null;
  topAiPicks: AiPick[];
  onToggleAi: () => void;
  onChangeAiStrategy: (strategy: AiStrategy) => void;
  onRunAiPickNow: () => void;
  onExecuteAiBuy: (pick: AiPick) => Promise<boolean>;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onResendVerification: () => Promise<void>;
  onCheckVerification: () => Promise<void>;
  onSetBalance: (newBalanceEur: number, resetHistory: boolean) => Promise<void>;
  onSelectSymbol: (symbol: string) => void;
  onCreatePosition: (input: {
    symbol: string;
    name: string;
    shares: number;
    entryPriceEur: number;
    stopLossEur: number;
    target1Eur: number;
    target2Eur: number;
    notes?: string;
  }) => Promise<void>;
  onClosePosition: (pos: PositionRecord, exitPriceEur: number) => Promise<void>;
  onDeletePosition: (id: string) => Promise<void>;
  onUpdateLevels: (
    id: string,
    updates: { shares: number; stopLossEur: number; target1Eur: number; target2Eur: number; notes?: string }
  ) => Promise<void>;
}

function formatHoldDuration(startMs: number, endMs = Date.now()): string {
  const diffMin = Math.max(0, Math.floor((endMs - startMs) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) return `${hours}h ${mins}m`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return `${days}d ${remH}h`;
}

export function PortfolioView({
  demoAccount,
  positions,
  quotes,
  quotesMap,
  isSignedIn,
  emailVerified,
  aiEnabled,
  aiStrategy,
  aiBusy,
  aiStatusMsg,
  aiLogs,
  lastAiCheckMs,
  topAiPicks,
  onToggleAi,
  onChangeAiStrategy,
  onRunAiPickNow,
  onExecuteAiBuy,
  onOpenAuth,
  onResendVerification,
  onCheckVerification,
  onSetBalance,
  onSelectSymbol,
  onCreatePosition,
  onClosePosition,
  onDeletePosition,
  onUpdateLevels,
}: PortfolioViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBalanceModal, setShowBalanceModal] = useState(false);
  const [balanceInput, setBalanceInput] = useState(String(demoAccount?.startingBalanceEur ?? 100));
  const [resetOnSave, setResetOnSave] = useState(false);
  const [balanceBusy, setBalanceBusy] = useState(false);
  const [balanceErr, setBalanceErr] = useState<string | null>(null);

  const [newSymbol, setNewSymbol] = useState('');
  const [buyMode, setBuyMode] = useState<'eur' | 'shares'>('eur');
  const [newAmount, setNewAmount] = useState('25');
  const [newEntry, setNewEntry] = useState('');
  const [newStop, setNewStop] = useState('');
  const [newT1, setNewT1] = useState('');
  const [newT2, setNewT2] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [formErr, setFormErr] = useState<string | null>(null);

  const [closingPosId, setClosingPosId] = useState<string | null>(null);
  const [exitPriceInput, setExitPriceInput] = useState('');
  const [editingPosId, setEditingPosId] = useState<string | null>(null);
  const [editStop, setEditStop] = useState('');
  const [editT1, setEditT1] = useState('');
  const [editT2, setEditT2] = useState('');
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);

  const [chartViewMode, setChartViewMode] = useState<'ai' | 'all'>('ai');
  const [chartSearch, setChartSearch] = useState('');
  const [allChartsLimit, setAllChartsLimit] = useState(12);

  const openPositions = useMemo(() => positions.filter((p) => p.status === 'open'), [positions]);
  const closedPositions = useMemo(() => positions.filter((p) => p.status === 'closed'), [positions]);
  const openAiPositions = useMemo(() => openPositions.filter(isAiPosition), [openPositions]);
  const allAiPositions = useMemo(() => positions.filter(isAiPosition), [positions]);
  const aiStrategyCfg = AI_STRATEGY_CONFIG[aiStrategy];

  const filteredAllQuotes = useMemo(() => {
    const q = chartSearch.trim().toLowerCase();
    const list = quotes.filter((item) => item.priceEur > 0 && item.priceEur <= 20);
    const matched = q
      ? list.filter(
          (item) =>
            item.symbol.toLowerCase().includes(q) ||
            item.name.toLowerCase().includes(q)
        )
      : list;
    // Show held stocks first, then highest live absolute movers
    const heldSet = new Set(openPositions.map((p) => p.symbol));
    return matched.slice().sort((a, b) => {
      const ah = heldSet.has(a.symbol) ? 1 : 0;
      const bh = heldSet.has(b.symbol) ? 1 : 0;
      if (ah !== bh) return bh - ah;
      return Math.abs(b.changePct) - Math.abs(a.changePct);
    });
  }, [quotes, chartSearch, openPositions]);

  const stats = useMemo(() => {
    const startingBalanceEur = demoAccount?.startingBalanceEur ?? 100;
    const cashBalanceEur = demoAccount?.cashBalanceEur ?? startingBalanceEur;

    let investedEur = 0;
    let openValueEur = 0;
    let openPnlEur = 0;
    for (const p of openPositions) {
      const live = quotesMap.get(p.symbol)?.priceEur ?? p.entryPriceEur;
      investedEur += p.shares * p.entryPriceEur;
      openValueEur += p.shares * live;
      openPnlEur += p.shares * (live - p.entryPriceEur);
    }

    const totalAccountValueEur = cashBalanceEur + openValueEur;
    const totalReturnEur = totalAccountValueEur - startingBalanceEur;
    const totalReturnPct = startingBalanceEur > 0 ? (totalReturnEur / startingBalanceEur) * 100 : 0;

    let realizedEur = 0;
    let wins = 0;
    let losses = 0;
    let bestTrade = 0;
    let worstTrade = 0;
    let winSum = 0;
    let lossSum = 0;

    for (const p of closedPositions) {
      const pnl = p.realizedPnlEur ?? 0;
      realizedEur += pnl;
      if (pnl > 0) {
        wins += 1;
        winSum += pnl;
        if (pnl > bestTrade) bestTrade = pnl;
      } else if (pnl < 0) {
        losses += 1;
        lossSum += pnl;
        if (pnl < worstTrade) worstTrade = pnl;
      }
    }

    const totalClosed = closedPositions.length;
    const winRate = totalClosed > 0 ? Math.round((wins / totalClosed) * 100) : null;
    const avgWin = wins > 0 ? winSum / wins : null;
    const avgLoss = losses > 0 ? lossSum / losses : null;

    return {
      startingBalanceEur,
      cashBalanceEur,
      investedEur,
      openValueEur,
      openPnlEur,
      totalAccountValueEur,
      totalReturnEur,
      totalReturnPct,
      realizedEur,
      wins,
      losses,
      totalClosed,
      winRate,
      bestTrade: wins > 0 ? bestTrade : null,
      worstTrade: losses > 0 ? worstTrade : null,
      avgWin,
      avgLoss,
    };
  }, [demoAccount, openPositions, closedPositions, quotesMap]);

  if (!isSignedIn) {
    return (
      <div className="mx-auto max-w-[760px] px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-zinc-800 bg-[#111113] p-8 text-center space-y-5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900">
            <Lock className="h-5 w-5 text-white" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-white">Your Personal Demo Account</h1>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Sign in or create an account to set your own demo balance, place live practice trades, and track your statistics on the server.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="rounded-md bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-zinc-200 transition-colors"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="rounded-md border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:border-zinc-500 transition-colors"
            >
              Create account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    setBalanceErr(null);
    const val = Number(balanceInput);
    if (!Number.isFinite(val) || val < 1 || val > 10_000_000) {
      setBalanceErr('Enter a balance between €1 and €10,000,000.');
      return;
    }
    setBalanceBusy(true);
    try {
      await onSetBalance(val, resetOnSave);
      setShowBalanceModal(false);
      setResetOnSave(false);
    } catch (err) {
      setBalanceErr(err instanceof Error ? err.message : 'Could not update balance.');
    } finally {
      setBalanceBusy(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const sym = newSymbol.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
    const q = quotesMap.get(sym);
    const entry = Number(newEntry) || q?.priceEur || 0;
    const rawAmt = Number(newAmount);
    if (!sym) {
      setFormErr('Enter a valid stock symbol.');
      return;
    }
    if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(rawAmt) || rawAmt <= 0) {
      setFormErr('Amount and price must be greater than zero.');
      return;
    }
    const shares = buyMode === 'eur' ? Math.round((rawAmt / entry) * 10000) / 10000 : rawAmt;
    const cost = shares * entry;
    if (cost > stats.cashBalanceEur + 0.01) {
      setFormErr(`Not enough cash. Cost is ${formatEur(cost)}, available is ${formatEur(stats.cashBalanceEur)}.`);
      return;
    }
    const stop = Number(newStop) || roundPrice(entry * 0.94);
    const t1 = Number(newT1) || roundPrice(entry * 1.1);
    const t2 = Number(newT2) || roundPrice(entry * 1.2);
    try {
      await onCreatePosition({
        symbol: sym,
        name: q?.name || sym,
        shares,
        entryPriceEur: entry,
        stopLossEur: stop,
        target1Eur: t1,
        target2Eur: t2,
        notes: newNotes.trim() || undefined,
      });
      setShowAddForm(false);
      setNewSymbol('');
      setNewEntry('');
      setNewStop('');
      setNewT1('');
      setNewT2('');
      setNewNotes('');
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Failed to open demo trade.');
    }
  };

  const openClosePrompt = (pos: PositionRecord) => {
    const live = quotesMap.get(pos.symbol)?.priceEur ?? pos.entryPriceEur;
    setClosingPosId(pos.id);
    setExitPriceInput(String(live));
  };

  const confirmClose = async (pos: PositionRecord) => {
    const exit = Number(exitPriceInput);
    if (!Number.isFinite(exit) || exit <= 0) return;
    await onClosePosition(pos, exit);
    setClosingPosId(null);
  };

  const openEditPrompt = (pos: PositionRecord) => {
    setEditingPosId(pos.id);
    setEditStop(String(pos.stopLossEur));
    setEditT1(String(pos.target1Eur));
    setEditT2(String(pos.target2Eur));
  };

  const saveEdit = async (pos: PositionRecord) => {
    const s = Number(editStop);
    const t1 = Number(editT1);
    const t2 = Number(editT2);
    if (s <= 0 || t1 <= 0 || t2 <= 0) return;
    await onUpdateLevels(pos.id, {
      shares: pos.shares,
      stopLossEur: s,
      target1Eur: t1,
      target2Eur: t2,
      notes: pos.notes,
    });
    setEditingPosId(null);
  };

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6">
      {!emailVerified && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span>
            Please verify your email address before saving demo trades or changing your balance.
            {verifyMsg ? ` (${verifyMsg})` : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                try {
                  await onResendVerification();
                  setVerifyMsg('Email sent');
                } catch {
                  setVerifyMsg('Try again in a moment');
                }
              }}
              className="rounded border border-amber-400/50 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-400/20"
            >
              Resend email
            </button>
            <button
              type="button"
              onClick={() => void onCheckVerification()}
              className="rounded bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-zinc-200"
            >
              I verified
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white">My Trades</h1>
          <div className="text-xs text-zinc-400">
            Demo Account with live market prices · Starting balance {formatEur(stats.startingBalanceEur)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setBalanceInput(String(stats.startingBalanceEur));
              setResetOnSave(false);
              setBalanceErr(null);
              setShowBalanceModal((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:border-zinc-500 transition-colors"
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Set Balance</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFormErr(null);
              setShowAddForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors"
          >
            {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{showAddForm ? 'Cancel' : 'Demo Buy'}</span>
          </button>
        </div>
      </div>

      {/* Trading 212 Practice Balance Summary */}
      <div className="grid grid-cols-2 rounded-lg border border-zinc-800 bg-[#111113] lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800">
        <div className="p-4">
          <div className="text-xs text-zinc-400">Total Value</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
            {formatEur(stats.totalAccountValueEur)}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
            Free cash: {formatEur(stats.cashBalanceEur)}
          </div>
        </div>

        <div className="p-4 border-l border-zinc-800 lg:border-l-0">
          <div className="text-xs text-zinc-400">Total Return</div>
          <div
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              stats.totalReturnEur > 0
                ? 'text-emerald-400'
                : stats.totalReturnEur < 0
                ? 'text-red-400'
                : 'text-white'
            }`}
          >
            {formatSignedEur(stats.totalReturnEur)}
          </div>
          <div
            className={`mt-0.5 text-[11px] font-mono tabular-nums ${
              stats.totalReturnPct > 0
                ? 'text-emerald-400'
                : stats.totalReturnPct < 0
                ? 'text-red-400'
                : 'text-zinc-400'
            }`}
          >
            {stats.totalReturnPct >= 0 ? '+' : ''}
            {stats.totalReturnPct.toFixed(2)}% vs start
          </div>
        </div>

        <div className="p-4">
          <div className="text-xs text-zinc-400">Open Trades P&amp;L</div>
          <div
            className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
              stats.openPnlEur > 0
                ? 'text-emerald-400'
                : stats.openPnlEur < 0
                ? 'text-red-400'
                : 'text-white'
            }`}
          >
            {formatSignedEur(stats.openPnlEur)}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
            Invested: {formatEur(stats.investedEur)}
          </div>
        </div>

        <div className="p-4 border-l border-zinc-800 lg:border-l-0">
          <div className="text-xs text-zinc-400">Win Rate</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
            {stats.winRate !== null ? `${stats.winRate}%` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
            {stats.wins}W / {stats.losses}L ({stats.totalClosed} closed)
          </div>
        </div>
      </div>

      {/* Personal Trading Statistics Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
        <StatCard
          label="Realized P&L"
          value={formatSignedEur(stats.realizedEur)}
          color={stats.realizedEur > 0 ? 'text-emerald-400' : stats.realizedEur < 0 ? 'text-red-400' : 'text-white'}
        />
        <StatCard
          label="Best Trade"
          value={stats.bestTrade !== null ? formatSignedEur(stats.bestTrade) : '—'}
          color={stats.bestTrade !== null ? 'text-emerald-400' : 'text-zinc-400'}
        />
        <StatCard
          label="Worst Trade"
          value={stats.worstTrade !== null ? formatSignedEur(stats.worstTrade) : '—'}
          color={stats.worstTrade !== null ? 'text-red-400' : 'text-zinc-400'}
        />
        <StatCard
          label="Avg Win"
          value={stats.avgWin !== null ? formatSignedEur(stats.avgWin) : '—'}
          color={stats.avgWin !== null ? 'text-emerald-400' : 'text-zinc-400'}
        />
        <StatCard
          label="Avg Loss"
          value={stats.avgLoss !== null ? formatSignedEur(stats.avgLoss) : '—'}
          color={stats.avgLoss !== null ? 'text-red-400' : 'text-zinc-400'}
        />
      </div>

      {/* AI Auto-Trading Panel (Real Live Prices + News Sentiment) */}
      <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                aiEnabled
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300'
              }`}
            >
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">AI Trading (Demo)</h2>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    aiEnabled
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-zinc-800 text-zinc-400'
                  }`}
                >
                  {aiEnabled ? 'Active' : 'Off'}
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                {aiStrategyCfg.description} · Uses real live prices, measured swings &amp; news headlines.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={aiStrategy}
              onChange={(e) => onChangeAiStrategy(e.target.value as AiStrategy)}
              aria-label="AI strategy"
              className="rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-zinc-400 focus:outline-none"
            >
              <option value="scalp5">5% Goal (Capital Shield)</option>
              <option value="balanced">Balanced</option>
              <option value="aggressive">Fast Movers (7 max)</option>
              <option value="conservative">Steady</option>
            </select>

            <button
              type="button"
              onClick={onRunAiPickNow}
              disabled={aiBusy || quotes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:border-zinc-500 disabled:opacity-50 transition-colors"
            >
              <Play className="h-3 w-3" />
              <span>{aiBusy ? 'Buying...' : 'Buy Top Pick'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAi}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                aiEnabled
                  ? 'bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30'
                  : 'bg-emerald-500 text-black hover:bg-emerald-400'
              }`}
            >
              {aiEnabled ? <Square className="h-3 w-3" /> : <Bot className="h-3.5 w-3.5" />}
              <span>{aiEnabled ? 'Stop AI' : 'Start AI'}</span>
            </button>
          </div>
        </div>

        {/* Live AI Status Strip & +5% Target Tracker (1-2 day goal, real prices only) */}
        <div className="space-y-2 rounded-md border border-zinc-800 bg-[#09090B] px-3 py-2.5 text-[11px] font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 text-zinc-300">
              <span className={aiEnabled ? 'text-emerald-400 font-semibold' : 'text-zinc-400'}>
                {aiEnabled
                  ? `● LIVE (1s check${lastAiCheckMs ? ` · ${new Date(lastAiCheckMs).toLocaleTimeString([], { hour12: false })}` : ''})`
                  : '○ PAUSED'}
              </span>
              <span>Watching {quotes.length} live stocks</span>
              <span>
                AI holdings: {openAiPositions.length}/{aiStrategyCfg.maxOpenPositions}
              </span>
              <span>Cash: {formatEur(stats.cashBalanceEur)}</span>
            </div>
            {aiStatusMsg && <span className="text-emerald-300 truncate max-w-[380px]">{aiStatusMsg}</span>}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-zinc-400">
                1–2 Day Goal: +{aiStrategyCfg.dailyTargetPct}% ({formatEur(stats.startingBalanceEur * (aiStrategyCfg.dailyTargetPct / 100))})
              </span>
              <span
                className={
                  stats.totalReturnPct >= aiStrategyCfg.dailyTargetPct
                    ? 'text-emerald-400 font-semibold'
                    : stats.totalReturnPct > 0
                    ? 'text-emerald-300'
                    : stats.totalReturnPct < 0
                    ? 'text-red-400'
                    : 'text-zinc-400'
                }
              >
                Current: {stats.totalReturnPct >= 0 ? '+' : ''}
                {stats.totalReturnPct.toFixed(2)}% ({formatSignedEur(stats.totalReturnEur)})
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className={`h-full transition-all ${
                  stats.totalReturnPct < 0 ? 'bg-red-500' : 'bg-emerald-400'
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(0, (stats.totalReturnPct / aiStrategyCfg.dailyTargetPct) * 100)
                  )}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-sans">
              <span className="text-zinc-500">
                Real markets can always move against a trade, so no tool can guarantee +5%/day or zero losses — strict stops, breakeven shields &amp; profit locks limit risk.
              </span>
              {(() => {
                const riskState = getAiRiskState(aiStrategy, stats.totalReturnPct);
                return (
                  <span
                    className={`font-medium whitespace-nowrap ${
                      riskState.mode === 'profit_lock'
                        ? 'text-emerald-400'
                        : riskState.mode === 'drawdown_brake'
                        ? 'text-amber-400'
                        : 'text-zinc-300'
                    }`}
                  >
                    {riskState.label}
                  </span>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Live AI Buy & Holdings Feed (Persisted from Firestore + Live Prices) */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-medium text-zinc-400">
              Live AI Purchases &amp; Sales ({allAiPositions.length})
            </div>
          </div>
          {allAiPositions.length === 0 ? (
            <div className="rounded-md border border-zinc-800/80 bg-[#09090B] px-3 py-2.5 text-xs text-zinc-500">
              No AI trades yet. Click <span className="text-zinc-200 font-medium">Buy Top Pick</span> or <span className="text-zinc-200 font-medium">Start AI</span> to watch it buy the top live stock with exact buy price, live price &amp; chart.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-zinc-800 bg-[#09090B]">
              <table className="w-full min-w-[660px] border-collapse text-left text-[11px] font-mono">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400 font-sans">
                    <th className="py-2 pl-3 pr-2">Status</th>
                    <th className="py-2 px-2">Stock</th>
                    <th className="py-2 px-2 text-right">Bought At</th>
                    <th className="py-2 px-2 text-right">Price Now / Sold</th>
                    <th className="py-2 px-2 text-right">Amount</th>
                    <th className="py-2 px-2 text-right">Live P&amp;L</th>
                    <th className="py-2 pl-2 pr-3">Why AI Bought</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {allAiPositions.slice(0, 10).map((pos) => {
                    const livePrice =
                      pos.status === 'open'
                        ? quotesMap.get(pos.symbol)?.priceEur ?? pos.entryPriceEur
                        : pos.exitPriceEur ?? pos.entryPriceEur;
                    const costEur = pos.shares * pos.entryPriceEur;
                    const pnlEur =
                      pos.status === 'open'
                        ? pos.shares * (livePrice - pos.entryPriceEur)
                        : pos.realizedPnlEur ?? 0;
                    const pnlPct =
                      pos.entryPriceEur > 0
                        ? ((livePrice - pos.entryPriceEur) / pos.entryPriceEur) * 100
                        : 0;
                    return (
                      <tr key={pos.id} className="hover:bg-zinc-900/70">
                        <td className="py-2 pl-3 pr-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                              pos.status === 'open'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {pos.status === 'open' ? 'HOLDING' : 'SOLD'}
                          </span>
                          {pos.status === 'open' && (() => {
                            const liveQ = quotesMap.get(pos.symbol);
                            if (!liveQ) return null;
                            const hz = evaluateHoldHorizon(liveQ);
                            return (
                              <div className="mt-0.5 text-[9px] font-sans text-zinc-400 whitespace-nowrap">
                                {hz.horizon === 'HOLD_1H' ? 'Hold 1h+' : '1–2m Scalp'}
                              </div>
                            );
                          })()}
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
                        <td className="py-2 px-2 text-right text-zinc-200">
                          {formatEur(pos.entryPriceEur)}
                        </td>
                        <td className="py-2 px-2 text-right text-white font-semibold">
                          {formatEur(livePrice)}
                        </td>
                        <td className="py-2 px-2 text-right text-zinc-300">
                          {formatEur(costEur)}
                        </td>
                        <td
                          className={`py-2 px-2 text-right font-semibold ${
                            pnlEur > 0 ? 'text-emerald-400' : pnlEur < 0 ? 'text-red-400' : 'text-zinc-300'
                          }`}
                        >
                          {formatSignedEur(pnlEur)} ({pnlPct >= 0 ? '+' : ''}
                          {pnlPct.toFixed(1)}%)
                        </td>
                        <td className="py-2 pl-2 pr-3 font-sans text-zinc-400 truncate max-w-[240px]">
                          {(pos.notes || '').replace(/^AI:\s*/, '') || 'Live signal'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Charts Mode Switcher: AI Holdings + Top Picks OR All Live Charts */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-md border border-zinc-800 bg-[#09090B] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartViewMode('ai')}
                className={`rounded px-3 py-1 font-medium transition-colors ${
                  chartViewMode === 'ai' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                AI &amp; Top Picks Charts
              </button>
              <button
                type="button"
                onClick={() => setChartViewMode('all')}
                className={`rounded px-3 py-1 font-medium transition-colors ${
                  chartViewMode === 'all' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                All Live Charts ({filteredAllQuotes.length})
              </button>
            </div>

            {chartViewMode === 'all' && (
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={chartSearch}
                  onChange={(e) => {
                    setChartSearch(e.target.value);
                    setAllChartsLimit(12);
                  }}
                  placeholder="Filter charts by ticker..."
                  aria-label="Filter live charts"
                  className="w-full rounded-md border border-zinc-800 bg-[#09090B] pl-8 pr-3 py-1 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
                />
              </div>
            )}
          </div>

          {chartViewMode === 'ai' ? (
            <div className="space-y-4">
              {/* Open AI Holdings with live candlestick charts + buy/stop/goal lines */}
              {openAiPositions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-emerald-400">
                    Open AI Positions — Live Candles, Buy Price &amp; Stop/Goal Lines
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {openAiPositions.map((pos) => (
                      <MiniLiveChart
                        key={pos.id}
                        symbol={pos.symbol}
                        liveQuote={quotesMap.get(pos.symbol) ?? null}
                        position={pos}
                        badge="AI HOLDING"
                        badgeTone="ai"
                        actionLabel="Sell Now"
                        onAction={() => {
                          const live = quotesMap.get(pos.symbol)?.priceEur ?? pos.entryPriceEur;
                          void onClosePosition(pos, live);
                        }}
                        onOpenFullChart={onSelectSymbol}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Top Live Picks Charts */}
              <div className="space-y-2">
                <div className="text-[11px] font-medium text-zinc-400">
                  Top Stocks AI Is Watching Right Now (Live 5m Charts &amp; Prices)
                </div>
                {topAiPicks.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-3">Loading live market charts...</div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {topAiPicks.map((pick) => {
                      const heldPos = openPositions.find((p) => p.symbol === pick.quote.symbol) ?? null;
                      const buyAmt = Math.min(
                        stats.cashBalanceEur,
                        Math.max(5, Math.round(stats.cashBalanceEur * pick.allocationPct * 100) / 100)
                      );
                      return (
                        <MiniLiveChart
                          key={pick.quote.symbol}
                          symbol={pick.quote.symbol}
                          liveQuote={pick.quote}
                          position={heldPos}
                          badge={heldPos ? 'HELD' : pick.side}
                          badgeTone={heldPos ? 'ai' : pick.side === 'BUY' ? 'buy' : pick.side === 'AVOID' ? 'avoid' : 'hold'}
                          score={pick.score}
                          reason={pick.reasons.join(' · ')}
                          actionLabel={heldPos ? 'Already Held' : `Buy ~${formatEur(buyAmt)}`}
                          actionDisabled={Boolean(heldPos) || aiBusy || stats.cashBalanceEur < 2}
                          onAction={() => void onExecuteAiBuy(pick)}
                          onOpenFullChart={onSelectSymbol}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredAllQuotes.slice(0, allChartsLimit).map((q) => {
                  const heldPos = openPositions.find((p) => p.symbol === q.symbol) ?? null;
                  const buyAmt = Math.min(
                    stats.cashBalanceEur,
                    Math.max(5, Math.round(stats.cashBalanceEur * 0.25 * 100) / 100)
                  );
                  return (
                    <MiniLiveChart
                      key={q.symbol}
                      symbol={q.symbol}
                      liveQuote={q}
                      position={heldPos}
                      badge={heldPos ? (isAiPosition(heldPos) ? 'AI' : 'HELD') : q.region}
                      badgeTone={heldPos ? 'ai' : 'hold'}
                      reason={q.driverLabel || q.sector}
                      actionLabel={heldPos ? 'Already Held' : `Buy ~${formatEur(buyAmt)}`}
                      actionDisabled={Boolean(heldPos) || aiBusy || stats.cashBalanceEur < 2}
                      onAction={() => {
                        const shares = Math.round((buyAmt / q.priceEur) * 10000) / 10000;
                        if (shares <= 0 || q.priceEur <= 0) return;
                        void onCreatePosition({
                          symbol: q.symbol,
                          name: q.name,
                          shares,
                          entryPriceEur: q.priceEur,
                          stopLossEur: roundPrice(q.priceEur * 0.94),
                          target1Eur: roundPrice(q.priceEur * 1.12),
                          target2Eur: roundPrice(q.priceEur * 1.2),
                        });
                      }}
                      onOpenFullChart={onSelectSymbol}
                    />
                  );
                })}
              </div>

              {filteredAllQuotes.length > allChartsLimit && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setAllChartsLimit((n) => n + 12)}
                    className="rounded-md border border-zinc-700 bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:border-zinc-500 transition-colors"
                  >
                    Show 12 More Charts ({filteredAllQuotes.length - allChartsLimit} remaining)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Live Session Action Log */}
        {aiLogs.length > 0 && (
          <div className="border-t border-zinc-800 pt-3 space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400">Live Activity Feed</div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {aiLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono bg-[#09090B] rounded px-2.5 py-1.5 border border-zinc-800/70"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-zinc-500">
                      {new Date(log.timeMs).toLocaleTimeString([], { hour12: false })}
                    </span>
                    <span
                      className={
                        log.action === 'BUY' ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'
                      }
                    >
                      {log.action}
                    </span>
                    <span className="text-white font-semibold">{log.symbol}</span>
                    <span className="text-zinc-300">@ {formatEur(log.priceEur)}</span>
                    {log.amountEur !== undefined && (
                      <span className="text-zinc-400">({formatEur(log.amountEur)})</span>
                    )}
                    {log.pnlEur !== undefined && (
                      <span className={log.pnlEur >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                        ({formatSignedEur(log.pnlEur)})
                      </span>
                    )}
                  </div>
                  <span className="text-zinc-400 font-sans truncate max-w-[360px]">{log.reason}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Set Custom Demo Balance Drawer */}
      {showBalanceModal && (
        <form
          onSubmit={handleSaveBalance}
          className="rounded-lg border border-zinc-700 bg-[#111113] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Set Your Demo Balance</h2>
            <button
              type="button"
              onClick={() => setShowBalanceModal(false)}
              className="text-zinc-500 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {[100, 250, 500, 1000, 5000, 10000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setBalanceInput(String(preset))}
                className={`rounded border px-3 py-1.5 font-mono text-xs transition-colors ${
                  Number(balanceInput) === preset
                    ? 'border-white bg-white text-black font-semibold'
                    : 'border-zinc-700 bg-[#09090B] text-zinc-200 hover:border-white'
                }`}
              >
                €{preset.toLocaleString()}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <label className="flex-1 text-xs">
              <span className="text-zinc-400 block mb-1">Custom Starting Balance (€)</span>
              <input
                type="number"
                step="any"
                min="1"
                max="10000000"
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-3 py-2 font-mono text-sm text-white focus:border-white focus:outline-none"
                required
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300 sm:mt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={resetOnSave}
                onChange={(e) => setResetOnSave(e.target.checked)}
                className="accent-white"
              />
              <span className="inline-flex items-center gap-1">
                <RotateCcw className="h-3 w-3" /> Reset all trades &amp; stats
              </span>
            </label>
            <button
              type="submit"
              disabled={balanceBusy}
              className="sm:mt-5 rounded-md bg-white px-5 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-60 transition-colors"
            >
              {balanceBusy ? 'Saving...' : 'Save Balance'}
            </button>
          </div>
          {balanceErr && <p className="text-xs text-red-400">{balanceErr}</p>}
        </form>
      )}

      {/* Demo Buy Order Ticket */}
      {showAddForm && (
        <form
          onSubmit={handleAddSubmit}
          className="rounded-lg border border-zinc-700 bg-[#111113] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Open Demo Trade</h2>
            <div className="inline-flex rounded border border-zinc-800 bg-[#09090B] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setBuyMode('eur')}
                className={`rounded px-2.5 py-1 font-medium ${buyMode === 'eur' ? 'bg-white text-black' : 'text-zinc-400'}`}
              >
                By € Amount
              </button>
              <button
                type="button"
                onClick={() => setBuyMode('shares')}
                className={`rounded px-2.5 py-1 font-medium ${buyMode === 'shares' ? 'bg-white text-black' : 'text-zinc-400'}`}
              >
                By Shares
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-6 text-xs">
            <label className="block">
              <span className="text-zinc-400 block mb-1">Stock symbol</span>
              <input
                type="text"
                value={newSymbol}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase();
                  setNewSymbol(v);
                  const found = quotesMap.get(v.trim());
                  if (found) {
                    setNewEntry(String(found.priceEur));
                    setNewStop(String(found.plan.stopLossEur));
                    setNewT1(String(found.plan.target1Eur));
                    setNewT2(String(found.plan.target2Eur));
                  }
                }}
                placeholder="SOUN"
                className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-2 font-mono text-white focus:border-zinc-300 focus:outline-none"
                required
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">
                {buyMode === 'eur' ? 'Amount (€)' : 'Shares'}
              </span>
              <input
                type="number"
                step="any"
                min="0.001"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-2 font-mono tabular-nums text-white focus:border-zinc-300 focus:outline-none"
                required
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">Buy price (€)</span>
              <input
                type="number"
                step="any"
                value={newEntry}
                onChange={(e) => setNewEntry(e.target.value)}
                placeholder="Live"
                className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-2 font-mono tabular-nums text-white focus:border-zinc-300 focus:outline-none"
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
                className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-2 font-mono tabular-nums text-white focus:border-zinc-300 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">Goal 1 (€)</span>
              <input
                type="number"
                step="any"
                value={newT1}
                onChange={(e) => setNewT1(e.target.value)}
                placeholder="+10%"
                className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-2 font-mono tabular-nums text-white focus:border-zinc-300 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="text-zinc-400 block mb-1">Goal 2 (€)</span>
              <input
                type="number"
                step="any"
                value={newT2}
                onChange={(e) => setNewT2(e.target.value)}
                placeholder="+20%"
                className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-2 font-mono tabular-nums text-white focus:border-zinc-300 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              maxLength={300}
              placeholder="Optional note"
              className="flex-1 rounded-md border border-zinc-700 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-300 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-emerald-500 px-5 py-2 text-xs font-bold text-black hover:bg-emerald-400 transition-colors"
            >
              Buy (Demo)
            </button>
          </div>
          {formErr && <p className="text-xs text-red-400">{formErr}</p>}
        </form>
      )}

      {/* Open Positions */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Open Trades ({openPositions.length})</h2>
        <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#111113]">
          {openPositions.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm text-zinc-200">No open demo trades yet.</p>
              <p className="text-xs text-zinc-500">
                Click &ldquo;Demo Buy&rdquo; above or click any stock on the Stocks tab to practice with your {formatEur(stats.cashBalanceEur)} balance.
              </p>
            </div>
          ) : (
            <table className="w-full min-w-[860px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                  <th className="py-3 pl-4 pr-3">Stock</th>
                  <th className="py-3 px-3 text-right">Shares</th>
                  <th className="py-3 px-3 text-right">Bought → Now</th>
                  <th className="py-3 px-3 text-right">P&amp;L</th>
                  <th className="py-3 px-3 text-right">Stop / Goal</th>
                  <th className="py-3 px-3">Held</th>
                  <th className="py-3 pl-3 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {openPositions.map((pos) => {
                  const live = quotesMap.get(pos.symbol)?.priceEur ?? pos.entryPriceEur;
                  const pnl = pos.shares * (live - pos.entryPriceEur);
                  const pnlPct = pos.entryPriceEur > 0 ? ((live - pos.entryPriceEur) / pos.entryPriceEur) * 100 : 0;

                  return (
                    <tr key={pos.id} className="hover:bg-zinc-800/40">
                      <td className="py-3.5 pl-4 pr-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectSymbol(pos.symbol)}
                            className="inline-flex items-center gap-1 font-mono text-sm font-semibold text-white hover:underline"
                          >
                            <span>{pos.symbol}</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                          {isAiPosition(pos) && (
                            <span className="rounded bg-emerald-500/15 border border-emerald-500/40 px-1 py-0.5 text-[9px] font-semibold uppercase text-emerald-400">
                              AI
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate max-w-[200px]">
                          {pos.notes || pos.name}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-zinc-200">
                        {pos.shares}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                        <span className="text-zinc-400">{formatEur(pos.entryPriceEur)}</span>
                        <span className="mx-1 text-zinc-600">→</span>
                        <span className="text-white font-medium">{formatEur(live)}</span>
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-mono font-semibold tabular-nums ${
                          pnl > 0 ? 'text-emerald-400' : pnl < 0 ? 'text-red-400' : 'text-white'
                        }`}
                      >
                        <div>{formatSignedEur(pnl)}</div>
                        <div className="text-[11px] font-normal text-zinc-400">
                          {pnlPct >= 0 ? '+' : ''}
                          {pnlPct.toFixed(2)}%
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-zinc-200">
                        {editingPosId === pos.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="any"
                              value={editStop}
                              onChange={(e) => setEditStop(e.target.value)}
                              className="w-16 rounded border border-zinc-600 bg-[#09090B] px-1.5 py-1 text-[11px]"
                            />
                            <input
                              type="number"
                              step="any"
                              value={editT1}
                              onChange={(e) => setEditT1(e.target.value)}
                              className="w-16 rounded border border-zinc-600 bg-[#09090B] px-1.5 py-1 text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => void saveEdit(pos)}
                              className="rounded bg-white px-2 py-1 text-[11px] font-semibold text-black"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="text-red-400">{formatEur(pos.stopLossEur)}</span>
                            <span className="mx-1 text-zinc-600">/</span>
                            <span className="text-emerald-400">{formatEur(pos.target1Eur)}</span>
                          </>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-zinc-400">
                        {formatHoldDuration(pos.createdAtMs)}
                      </td>
                      <td className="py-3.5 pl-3 pr-4 text-right">
                        {closingPosId === pos.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              step="any"
                              value={exitPriceInput}
                              onChange={(e) => setExitPriceInput(e.target.value)}
                              className="w-20 rounded border border-zinc-600 bg-[#09090B] px-2 py-1 font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => void confirmClose(pos)}
                              className="rounded bg-white px-2.5 py-1 text-[11px] font-semibold text-black"
                            >
                              Sell
                            </button>
                            <button
                              type="button"
                              onClick={() => setClosingPosId(null)}
                              className="text-zinc-400 hover:text-white px-1"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditPrompt(pos)}
                              className="text-zinc-400 hover:text-white transition-colors"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openClosePrompt(pos)}
                              className="rounded border border-zinc-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white hover:text-black transition-colors"
                            >
                              Sell
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeletePosition(pos.id)}
                              title="Cancel & refund cash"
                              aria-label={`Delete ${pos.symbol} trade`}
                              className="p-1 text-zinc-500 hover:text-white transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {closedPositions.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-white">Closed Trades ({closedPositions.length})</h2>
          <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#111113]">
            <table className="w-full min-w-[700px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                  <th className="py-3 pl-4 pr-3">Stock</th>
                  <th className="py-3 px-3 text-right">Shares</th>
                  <th className="py-3 px-3 text-right">Bought → Sold</th>
                  <th className="py-3 px-3 text-right">Result</th>
                  <th className="py-3 px-3">Held</th>
                  <th className="py-3 pl-3 pr-4 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {closedPositions.map((pos) => {
                  const pnl = pos.realizedPnlEur ?? 0;
                  return (
                    <tr key={pos.id} className="hover:bg-zinc-800/30">
                      <td className="py-3 pl-4 pr-3 font-mono font-semibold text-white">
                        <div className="inline-flex items-center gap-1.5">
                          <span>{pos.symbol}</span>
                          {isAiPosition(pos) && (
                            <span className="rounded bg-emerald-500/15 border border-emerald-500/40 px-1 py-0.5 text-[9px] font-semibold uppercase text-emerald-400">
                              AI
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-300">{pos.shares}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-zinc-400">
                        {formatEur(pos.entryPriceEur)} → {formatEur(pos.exitPriceEur ?? pos.entryPriceEur)}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                          pnl > 0 ? 'text-emerald-400' : pnl < 0 ? 'text-red-400' : 'text-white'
                        }`}
                      >
                        {formatSignedEur(pnl)}
                      </td>
                      <td className="py-3 px-3 font-mono text-zinc-400">
                        {formatHoldDuration(pos.createdAtMs, pos.closedAtMs ?? pos.updatedAtMs)}
                      </td>
                      <td className="py-3 pl-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => void onDeletePosition(pos.id)}
                          aria-label={`Delete closed ${pos.symbol} trade`}
                          className="p-1 text-zinc-500 hover:text-white"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-[#111113] p-3">
      <div className="text-[11px] text-zinc-400">{label}</div>
      <div className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}
