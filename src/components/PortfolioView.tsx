import { useMemo, useState } from 'react';
import { Bot, Lock, Search } from 'lucide-react';
import { formatEur, formatSignedEur } from '../lib/indicators';
import { AI_STRATEGY_CONFIG, type AiPick, type AiStrategy } from '../lib/autoTrader';
import { getT212SellPriceEur } from '../lib/t212Pricing';
import { MiniLiveChart } from './MiniLiveChart';
import type { MarketSessionSummary, PositionRecord, ServerAiState, StockQuote } from '../types';

interface PortfolioViewProps {
  serverAiNode?: React.ReactNode;
  serverAiState: ServerAiState | null;
  quotes: StockQuote[];
  quotesMap: Map<string, StockQuote>;
  marketStatus?: MarketSessionSummary | null;
  isSignedIn: boolean;
  emailVerified: boolean;
  aiStrategy: AiStrategy;
  aiBusy: boolean;
  topAiPicks: AiPick[];
  onExecuteAiBuy: (pick: AiPick) => Promise<boolean>;
  onManualBuySymbol: (quote: StockQuote, amountEur: number) => Promise<void>;
  onCloseServerPosition: (positionId: string) => void | Promise<unknown>;
  onCancelOrder: (orderId: string) => void | Promise<unknown>;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
  onResendVerification: () => Promise<void>;
  onCheckVerification: () => Promise<void>;
  onSelectSymbol: (symbol: string) => void;
}

export function PortfolioView({
  serverAiNode,
  serverAiState,
  quotes,
  quotesMap,
  marketStatus = null,
  isSignedIn,
  emailVerified,
  aiStrategy,
  aiBusy,
  topAiPicks,
  onExecuteAiBuy,
  onManualBuySymbol,
  onCloseServerPosition,
  onCancelOrder,
  onOpenAuth,
  onResendVerification,
  onCheckVerification,
  onSelectSymbol,
}: PortfolioViewProps) {
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [chartViewMode, setChartViewMode] = useState<'ai' | 'all'>('ai');
  const [chartSearch, setChartSearch] = useState('');
  const [allChartsLimit, setAllChartsLimit] = useState(12);

  const aiStrategyCfg = AI_STRATEGY_CONFIG[aiStrategy];
  const maxOpenPositions = Math.max(1, Math.min(10, Math.round(serverAiState?.maxOpenPositions ?? 10)));
  const perTradeAllocationPct = 1 / maxOpenPositions;
  const pendingOrders = serverAiState?.pendingOrders ?? [];
  const openServerPositions = serverAiState?.openPositions ?? [];
  const effectiveMarketStatus = marketStatus ?? serverAiState?.marketStatus ?? null;
  const allMarketsClosed = Boolean(effectiveMarketStatus && !effectiveMarketStatus.anyRegularOpen);

  const isStockClosed = (q: StockQuote | null | undefined, symbol?: string): boolean => {
    if (q) {
      if (q.marketState === 'REGULAR') return false;
      if (q.marketState === 'CLOSED' || q.marketState === 'PRE' || q.marketState === 'POST') return true;
      if (!effectiveMarketStatus) return false;
      if (q.symbol.endsWith('.L')) return effectiveMarketStatus.ukState !== 'REGULAR';
      if (q.region === 'EU') return effectiveMarketStatus.euState !== 'REGULAR';
      return effectiveMarketStatus.usState !== 'REGULAR';
    }
    if (!effectiveMarketStatus) return false;
    const sym = (symbol || '').toUpperCase();
    if (sym.endsWith('.L')) return effectiveMarketStatus.ukState !== 'REGULAR';
    if (sym.includes('.')) return effectiveMarketStatus.euState !== 'REGULAR';
    return effectiveMarketStatus.usState !== 'REGULAR';
  };

  const stats = useMemo(() => {
    const start = serverAiState?.startingBalanceEur ?? 100;
    const cash = serverAiState?.cashBalanceEur ?? start;
    let reservedEur = 0;
    for (const o of pendingOrders) {
      reservedEur += o.reservedEur;
    }
    let openVal = 0;
    for (const p of openServerPositions) {
      const q = quotesMap.get(p.symbol);
      const live = q && q.priceEur > 0 ? getT212SellPriceEur(q) : p.entryPriceEur;
      openVal += p.shares * live;
    }
    const equity = cash + reservedEur + openVal;
    const totalReturnEur = equity - start;
    const totalReturnPct = start > 0 ? (totalReturnEur / start) * 100 : 0;
    return { start, cash, reservedEur, equity, totalReturnEur, totalReturnPct };
  }, [serverAiState, pendingOrders, openServerPositions, quotesMap]);

  const toChartPosition = (p: (typeof openServerPositions)[number]): PositionRecord => ({
    id: p.id,
    ownerId: 'account',
    symbol: p.symbol,
    name: p.name,
    status: p.status,
    shares: p.shares,
    entryPriceEur: p.entryPriceEur,
    stopLossEur: p.stopLossEur,
    target1Eur: p.target1Eur,
    target2Eur: p.target2Eur,
    exitPriceEur: p.exitPriceEur,
    realizedPnlEur: p.realizedPnlEur,
    notes: p.notes,
    createdAtMs: p.createdAtMs,
    updatedAtMs: p.updatedAtMs,
    closedAtMs: p.closedAtMs,
  });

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
    const heldSet = new Set(openServerPositions.map((p) => p.symbol));
    return matched.slice().sort((a, b) => {
      const ah = heldSet.has(a.symbol) ? 1 : 0;
      const bh = heldSet.has(b.symbol) ? 1 : 0;
      if (ah !== bh) return bh - ah;
      return Math.abs(b.changePct) - Math.abs(a.changePct);
    });
  }, [quotes, chartSearch, openServerPositions]);

  const calcBuyAmount = (allocationPct: number) => {
    const desired = Math.round(Math.max(stats.start, stats.equity) * allocationPct * 100) / 100;
    const minAmt = stats.cash >= 5 ? 5 : stats.cash;
    return Math.min(stats.cash, Math.max(minAmt, desired));
  };

  if (!isSignedIn) {
    return (
      <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-[760px] rounded-xl border border-zinc-800 bg-[#111113] p-8 text-center space-y-5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900">
            <Lock className="h-5 w-5 text-white" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-white">Sign in for your personal Demo Account</h1>
            <p className="text-sm text-zinc-400 max-w-md mx-auto">
              Every person gets their own private, auto-saved demo account — never shared with anyone else. When AI Mode is ON, it keeps trading on the server even after you log out or close this tab, and logging back in always resumes your exact same account.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('signin')}
              className="rounded-md bg-white px-5 py-2.5 text-sm font-semibold text-black hover:bg-zinc-200 transition-colors"
            >
              Sign in with Google
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="rounded-md border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:border-zinc-500 transition-colors"
            >
              More options
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 sm:px-6">
      {!emailVerified && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <span>
            Please verify your email address before saving trades on your personal demo account.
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

      {/* The ONE Single Persistent Demo Account (AI Mode ON/OFF + Manual Trades) */}
      {serverAiNode}

      {/* Goal Progress & Live Charts (all wired to THAT SAME single Demo Account!) */}
      <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-300">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">AI Top Picks &amp; Live Charts</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {aiStrategyCfg.description} · Every buy goes directly into your single Demo Account above.
              </p>
            </div>
          </div>
        </div>

        {/* +5% Daily Goal Bar */}
        <div className="space-y-1.5 rounded-md border border-zinc-800 bg-[#09090B] px-3 py-2.5 text-[11px] font-mono">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-zinc-400">
              1–2 Day Goal: +{aiStrategyCfg.dailyTargetPct}% ({formatEur(stats.start * (aiStrategyCfg.dailyTargetPct / 100))})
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
              className={`h-full transition-all ${stats.totalReturnPct < 0 ? 'bg-red-500' : 'bg-emerald-400'}`}
              style={{
                width: `${Math.min(100, Math.max(0, (stats.totalReturnPct / aiStrategyCfg.dailyTargetPct) * 100))}%`,
              }}
            />
          </div>
        </div>

        {/* Chart Switcher */}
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
                Open &amp; Top Picks Charts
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
              {openServerPositions.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-emerald-400">
                    Open Positions — Live Candles, Entry &amp; Stop/Goal Lines
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {openServerPositions.map((pos) => {
                      const posQuote = quotesMap.get(pos.symbol) ?? null;
                      const isManualPos = Boolean(pos.notes?.startsWith('MANUAL:'));
                      const closed = isStockClosed(posQuote, pos.symbol);
                      const sellDisabled = aiBusy || (!isManualPos && closed);
                      return (
                        <MiniLiveChart
                          key={pos.id}
                          symbol={pos.symbol}
                          liveQuote={posQuote}
                          position={toChartPosition(pos)}
                          badge={isManualPos ? 'MANUAL' : 'AI HOLDING'}
                          badgeTone="ai"
                          isMarketClosed={closed}
                          actionLabel={!isManualPos && closed ? 'Market Closed' : 'Sell Now'}
                          actionDisabled={sellDisabled}
                          actionTitle={
                            !isManualPos && closed
                              ? 'Market is closed — AI positions cannot be sold until open'
                              : undefined
                          }
                          onAction={() => onCloseServerPosition(pos.id)}
                          onOpenFullChart={onSelectSymbol}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-zinc-400">
                  {allMarketsClosed
                    ? 'Top Stocks Watched for Next Open (Last 5m Charts)'
                    : 'Top Stocks Watched Right Now (Live 5m Charts)'}
                </div>
                {topAiPicks.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-3">Loading market charts...</div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {topAiPicks.map((pick) => {
                      const heldPos = openServerPositions.find((p) => p.symbol === pick.quote.symbol) ?? null;
                      const pendingOrd = pendingOrders.find((o) => o.symbol === pick.quote.symbol) ?? null;
                      const buyAmt = calcBuyAmount(perTradeAllocationPct);
                      const closed = isStockClosed(pick.quote, pick.quote.symbol);
                      const disabled = pendingOrd
                        ? aiBusy
                        : Boolean(heldPos) || aiBusy || stats.cash < 2;
                      return (
                        <MiniLiveChart
                          key={pick.quote.symbol}
                          symbol={pick.quote.symbol}
                          liveQuote={pick.quote}
                          position={heldPos ? toChartPosition(heldPos) : null}
                          badge={heldPos ? 'HELD' : pendingOrd ? 'PENDING' : closed ? 'CLOSED' : pick.side}
                          badgeTone={
                            heldPos
                              ? 'ai'
                              : pendingOrd || closed
                              ? 'hold'
                              : pick.side === 'BUY'
                              ? 'buy'
                              : pick.side === 'AVOID'
                              ? 'avoid'
                              : 'hold'
                          }
                          score={pick.score}
                          reason={
                            pendingOrd
                              ? `Queued ${formatEur(pendingOrd.reservedEur)} · buys automatically at market open`
                              : pick.reasons.join(' · ')
                          }
                          isMarketClosed={closed}
                          actionLabel={
                            heldPos
                              ? 'Already Held'
                              : pendingOrd
                              ? `Queued (${formatEur(pendingOrd.reservedEur)}) · Cancel`
                              : stats.cash < 2
                              ? 'No Free Cash'
                              : closed
                              ? `Queue ~${formatEur(buyAmt)}`
                              : `Buy ~${formatEur(buyAmt)}`
                          }
                          actionDisabled={disabled}
                          actionTitle={
                            pendingOrd
                              ? 'Cancel queued order and refund reserved cash immediately'
                              : stats.cash < 2
                              ? 'Not enough free cash available'
                              : closed
                              ? 'Saves order and buys at live Trading 212 price when market opens'
                              : undefined
                          }
                          onAction={() =>
                            pendingOrd ? onCancelOrder(pendingOrd.id) : onExecuteAiBuy(pick)
                          }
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
                  const heldPos = openServerPositions.find((p) => p.symbol === q.symbol) ?? null;
                  const pendingOrd = pendingOrders.find((o) => o.symbol === q.symbol) ?? null;
                  const buyAmt = calcBuyAmount(perTradeAllocationPct);
                  const closed = isStockClosed(q, q.symbol);
                  const disabled = pendingOrd
                    ? aiBusy
                    : Boolean(heldPos) || aiBusy || stats.cash < 2;
                  return (
                    <MiniLiveChart
                      key={q.symbol}
                      symbol={q.symbol}
                      liveQuote={q}
                      position={heldPos ? toChartPosition(heldPos) : null}
                      badge={
                        heldPos
                          ? heldPos.notes?.startsWith('MANUAL:')
                            ? 'HELD'
                            : 'AI'
                          : pendingOrd
                          ? 'PENDING'
                          : closed
                          ? 'CLOSED'
                          : q.region
                      }
                      badgeTone={heldPos ? 'ai' : 'hold'}
                      reason={
                        pendingOrd
                          ? `Queued ${formatEur(pendingOrd.reservedEur)} · buys automatically at market open`
                          : q.driverLabel || q.sector
                      }
                      isMarketClosed={closed}
                      actionLabel={
                        heldPos
                          ? 'Already Held'
                          : pendingOrd
                          ? `Queued (${formatEur(pendingOrd.reservedEur)}) · Cancel`
                          : stats.cash < 2
                          ? 'No Free Cash'
                          : closed
                          ? `Queue ~${formatEur(buyAmt)}`
                          : `Buy ~${formatEur(buyAmt)}`
                      }
                      actionDisabled={disabled}
                      actionTitle={
                        pendingOrd
                          ? 'Cancel queued order and refund reserved cash immediately'
                          : stats.cash < 2
                          ? 'Not enough free cash available'
                          : closed
                          ? 'Saves order and buys at live Trading 212 price when market opens'
                          : undefined
                      }
                      onAction={() =>
                        pendingOrd ? onCancelOrder(pendingOrd.id) : onManualBuySymbol(q, buyAmt)
                      }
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
      </section>
    </div>
  );
}
