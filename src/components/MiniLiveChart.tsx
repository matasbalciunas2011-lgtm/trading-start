import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Maximize2 } from 'lucide-react';
import { formatEur, formatSignedEur } from '../lib/indicators';
import { getT212SellPriceEur } from '../lib/t212Pricing';
import { apiFetch, safeExternalUrl } from '../lib/pinAuth';
import type { CandlePoint, PositionRecord, StockQuote } from '../types';

interface MiniLiveChartProps {
  symbol: string;
  liveQuote: StockQuote | null;
  position?: PositionRecord | null;
  badge?: string;
  badgeTone?: 'buy' | 'hold' | 'avoid' | 'ai';
  score?: number;
  reason?: string;
  actionLabel?: string;
  actionDisabled?: boolean;
  actionTitle?: string;
  isMarketClosed?: boolean;
  onAction?: () => void | Promise<unknown>;
  onOpenFullChart: (symbol: string) => void;
}

const CHART_CACHE = new Map<string, { candles: CandlePoint[]; fetchedAt: number }>();

export function MiniLiveChart({
  symbol,
  liveQuote,
  position,
  badge,
  badgeTone = 'hold',
  score,
  reason,
  actionLabel,
  actionDisabled,
  actionTitle,
  isMarketClosed = false,
  onAction,
  onOpenFullChart,
}: MiniLiveChartProps) {
  const [candles, setCandles] = useState<CandlePoint[]>(() => CHART_CACHE.get(symbol)?.candles ?? []);
  const [loading, setLoading] = useState(!CHART_CACHE.has(symbol));
  const [tickFlash, setTickFlash] = useState<'up' | 'down' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const prevPriceRef = useRef<number | null>(liveQuote?.priceEur ?? null);

  useEffect(() => {
    const cur = liveQuote?.priceEur;
    if (cur === undefined || cur <= 0) return;
    if (prevPriceRef.current !== null && cur !== prevPriceRef.current) {
      setTickFlash(cur > prevPriceRef.current ? 'up' : 'down');
      const t = window.setTimeout(() => setTickFlash(null), 600);
      prevPriceRef.current = cur;
      return () => window.clearTimeout(t);
    }
    prevPriceRef.current = cur;
  }, [liveQuote?.priceEur]);

  useEffect(() => {
    let active = true;

    const load = async (silent = false) => {
      const cached = CHART_CACHE.get(symbol);
      if (cached && Date.now() - cached.fetchedAt < 20_000) {
        if (active) {
          setCandles(cached.candles);
          setLoading(false);
        }
        return;
      }
      if (!silent && active && !cached) setLoading(true);
      try {
        const resp = await apiFetch(`/api/market/chart/${encodeURIComponent(symbol)}?interval=5m`);
        if (!resp.ok) return;
        const data = await resp.json();
        if (Array.isArray(data.candles) && data.candles.length > 0) {
          const sliced = (data.candles as CandlePoint[]).slice(-42);
          CHART_CACHE.set(symbol, { candles: sliced, fetchedAt: Date.now() });
          if (active) setCandles(sliced);
        }
      } catch {
        // silent retry on next interval
      } finally {
        if (active) setLoading(false);
      }
    };

    void load(false);
    const id = window.setInterval(() => {
      void load(true);
    }, 20_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [symbol]);

  const livePrice = liveQuote?.priceEur ?? position?.entryPriceEur ?? candles[candles.length - 1]?.close ?? 0;

  // Fold latest real-time SSE price tick into the rightmost candle so the chart moves live
  const liveCandles = useMemo(() => {
    if (candles.length === 0) return [];
    if (livePrice <= 0) return candles;
    const copy = candles.slice();
    const last = { ...copy[copy.length - 1] };
    last.close = livePrice;
    if (livePrice > last.high) last.high = livePrice;
    if (livePrice < last.low) last.low = livePrice;
    copy[copy.length - 1] = last;
    return copy;
  }, [candles, livePrice]);

  const pnlInfo = useMemo(() => {
    if (!position || livePrice <= 0) return null;
    const sellPrice =
      liveQuote && liveQuote.priceEur > 0 ? getT212SellPriceEur(liveQuote) : livePrice;
    const pnlEur = position.shares * (sellPrice - position.entryPriceEur);
    const pnlPct =
      position.entryPriceEur > 0
        ? ((sellPrice - position.entryPriceEur) / position.entryPriceEur) * 100
        : 0;
    return { pnlEur, pnlPct };
  }, [position, livePrice, liveQuote]);

  const chartSvg = useMemo(() => {
    if (liveCandles.length < 2) return null;
    const W = 280;
    const H = 96;
    const padX = 4;
    const padY = 6;

    const prices: number[] = [];
    for (const c of liveCandles) {
      prices.push(c.low, c.high);
    }
    if (position) {
      if (position.entryPriceEur > 0) prices.push(position.entryPriceEur);
      if (position.stopLossEur > 0) prices.push(position.stopLossEur);
      if (position.target1Eur > 0) prices.push(position.target1Eur);
    }

    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const span = Math.max(rawMax - rawMin, rawMin * 0.005, 0.001);
    const minP = rawMin - span * 0.08;
    const maxP = rawMax + span * 0.08;
    const toY = (p: number) => padY + ((maxP - p) / (maxP - minP)) * (H - padY * 2);

    const stepX = (W - padX * 2) / liveCandles.length;
    const candleW = Math.max(2, Math.min(5, stepX * 0.62));

    const firstOpen = liveCandles[0].open;
    const lastClose = liveCandles[liveCandles.length - 1].close;
    const isUpOverall = lastClose >= firstOpen;

    return {
      W,
      H,
      padX,
      stepX,
      candleW,
      toY,
      lastY: toY(lastClose),
      lastX: padX + (liveCandles.length - 0.5) * stepX,
      isUpOverall,
    };
  }, [liveCandles, position]);

  const badgeClass =
    badgeTone === 'ai'
      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
      : badgeTone === 'buy'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
      : badgeTone === 'avoid'
      ? 'border-red-500/40 bg-red-500/10 text-red-400'
      : 'border-zinc-700 bg-zinc-800/60 text-zinc-300';

  const changePct = liveQuote?.changePct ?? 0;

  return (
    <div
      className={`rounded-lg border bg-[#09090B] p-3 flex flex-col gap-2 transition-colors ${
        position
          ? 'border-emerald-500/40'
          : 'border-zinc-800 hover:border-zinc-600'
      }`}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenFullChart(symbol)}
              className="font-mono text-sm font-bold text-white hover:underline inline-flex items-center gap-1"
            >
              <span>{symbol}</span>
              <Maximize2 className="h-2.5 w-2.5 text-zinc-500" />
            </button>
            {badge && (
              <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${badgeClass}`}>
                {badge}
              </span>
            )}
          </div>
          <div className="text-[10px] text-zinc-500 truncate max-w-[140px]">
            {liveQuote?.name || position?.name || symbol}
          </div>
        </div>

        <div className="text-right font-mono tabular-nums shrink-0">
          <div
            className={`text-sm font-bold transition-colors ${
              tickFlash === 'up'
                ? 'text-emerald-300'
                : tickFlash === 'down'
                ? 'text-red-300'
                : 'text-white'
            }`}
          >
            {livePrice > 0 ? formatEur(livePrice) : '—'}
          </div>
          <div
            className={`text-[10px] ${
              changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {changePct >= 0 ? '+' : ''}
            {changePct.toFixed(2)}% {isMarketClosed ? 'last close' : 'today'}
          </div>
        </div>
      </div>

      {/* Live Intraday SVG Candlestick Chart */}
      <button
        type="button"
        onClick={() => onOpenFullChart(symbol)}
        aria-label={`Open full chart for ${symbol}`}
        className="relative w-full h-[96px] rounded bg-[#111113] border border-zinc-800/80 overflow-hidden text-left focus:outline-none focus:ring-1 focus:ring-zinc-400"
      >
        {chartSvg ? (
          <svg
            viewBox={`0 0 ${chartSvg.W} ${chartSvg.H}`}
            className="w-full h-full"
            preserveAspectRatio="none"
          >
            {/* Reference lines if AI holds this position */}
            {position && position.target1Eur > 0 && (
              <line
                x1={0}
                x2={chartSvg.W}
                y1={chartSvg.toY(position.target1Eur)}
                y2={chartSvg.toY(position.target1Eur)}
                stroke="#10b981"
                strokeWidth={0.9}
                strokeDasharray="3 3"
                opacity={0.75}
              />
            )}
            {position && position.stopLossEur > 0 && (
              <line
                x1={0}
                x2={chartSvg.W}
                y1={chartSvg.toY(position.stopLossEur)}
                y2={chartSvg.toY(position.stopLossEur)}
                stroke="#ef4444"
                strokeWidth={0.9}
                strokeDasharray="3 3"
                opacity={0.75}
              />
            )}
            {position && position.entryPriceEur > 0 && (
              <line
                x1={0}
                x2={chartSvg.W}
                y1={chartSvg.toY(position.entryPriceEur)}
                y2={chartSvg.toY(position.entryPriceEur)}
                stroke="#ffffff"
                strokeWidth={1}
                strokeDasharray="2 2"
                opacity={0.85}
              />
            )}

            {/* OHLC Candles */}
            {liveCandles.map((c, idx) => {
              const cx = chartSvg.padX + (idx + 0.5) * chartSvg.stepX;
              const isUp = c.close >= c.open;
              const color = isUp ? '#34d399' : '#f87171';
              const yHigh = chartSvg.toY(c.high);
              const yLow = chartSvg.toY(c.low);
              const yOpen = chartSvg.toY(c.open);
              const yClose = chartSvg.toY(c.close);
              const bodyTop = Math.min(yOpen, yClose);
              const bodyH = Math.max(1.2, Math.abs(yClose - yOpen));
              return (
                <g key={`${c.time}_${idx}`}>
                  <line x1={cx} x2={cx} y1={yHigh} y2={yLow} stroke={color} strokeWidth={0.9} opacity={0.85} />
                  <rect
                    x={cx - chartSvg.candleW / 2}
                    y={bodyTop}
                    width={chartSvg.candleW}
                    height={bodyH}
                    fill={color}
                    rx={0.5}
                  />
                </g>
              );
            })}

            {/* Live Price Dot */}
            <circle
              cx={chartSvg.lastX}
              cy={chartSvg.lastY}
              r={2.5}
              fill="#ffffff"
            />
          </svg>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[10px] text-zinc-500">
            {loading ? 'Loading live chart...' : 'Waiting for market candles'}
          </div>
        )}
      </button>

      {/* Buy Price / P&L Strip OR AI Score / Reason */}
      {position && pnlInfo ? (
        <div className="space-y-1 text-[10px] font-mono tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">
              Bought @ <span className="text-white font-semibold">{formatEur(position.entryPriceEur)}</span>
            </span>
            <span
              className={`font-bold ${
                pnlInfo.pnlEur > 0
                  ? 'text-emerald-400'
                  : pnlInfo.pnlEur < 0
                  ? 'text-red-400'
                  : 'text-white'
              }`}
            >
              {formatSignedEur(pnlInfo.pnlEur)} ({pnlInfo.pnlPct >= 0 ? '+' : ''}
              {pnlInfo.pnlPct.toFixed(1)}%)
            </span>
          </div>
          <div className="flex items-center justify-between text-zinc-500">
            <span>Stop {formatEur(position.stopLossEur)}</span>
            <span>Goal {formatEur(position.target1Eur)}</span>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-400">
            <span>{score !== undefined ? `Score ${score}/100` : liveQuote?.riskRating ?? 'Live'}</span>
            {liveQuote?.riskRating && (
              <span
                className={
                  liveQuote.riskRating === 'Extreme'
                    ? 'text-red-400'
                    : liveQuote.riskRating === 'High'
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }
              >
                {liveQuote.riskRating}
              </span>
            )}
          </div>
          {reason && <div className="text-[10px] text-zinc-400 truncate">{reason}</div>}
          {liveQuote?.topHeadline && (() => {
            const safeUrl = safeExternalUrl(liveQuote.topHeadlineUrl);
            return (
              <div className="text-[10px] truncate">
                {safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-200 hover:underline max-w-full truncate"
                  >
                    <span className="truncate">{liveQuote.topHeadline}</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                  </a>
                ) : (
                  <span className="text-zinc-500 truncate block">{liveQuote.topHeadline}</span>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {actionLabel && onAction && (
        <div className="mt-auto space-y-1">
          <button
            type="button"
            disabled={actionDisabled || actionBusy}
            title={actionTitle}
            onClick={async (e) => {
              e.stopPropagation();
              setActionErr(null);
              try {
                const res = onAction();
                if (res && typeof (res as Promise<unknown>).then === 'function') {
                  setActionBusy(true);
                  const out = await res;
                  if (out === false) {
                    setActionErr('Order blocked — check cash or market status.');
                  }
                }
              } catch (err) {
                setActionErr(err instanceof Error ? err.message : 'Order failed.');
              } finally {
                setActionBusy(false);
              }
            }}
            className="w-full rounded border border-zinc-700 bg-zinc-900 py-1 text-[11px] font-medium text-white hover:bg-white hover:text-black disabled:opacity-40 disabled:hover:bg-zinc-900 disabled:hover:text-white transition-colors"
          >
            {actionBusy ? 'Working...' : actionLabel}
          </button>
          {actionErr && (
            <div role="alert" className="text-[10px] text-red-300 leading-tight">
              {actionErr}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
