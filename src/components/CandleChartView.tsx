import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { ArrowLeft, BellPlus, ExternalLink, RefreshCw, Star } from 'lucide-react';
import { apiFetch, safeExternalUrl } from '../lib/pinAuth';
import {
  calculateEMA,
  calculateVWAPSeries,
  detectSwingPoints,
  evaluateExitSignal,
  formatCompactVolume,
  formatEur,
  formatSignedEur,
  roundPrice,
} from '../lib/indicators';
import type {
  AlertCondition,
  CandlePoint,
  ChartInterval,
  NewsItem,
  StockQuote,
} from '../types';

interface CandleChartViewProps {
  symbol: string;
  liveQuote: StockQuote | null;
  onBack: () => void;
  isWatched: boolean;
  onToggleWatch: (symbol: string) => void;
  onLogPosition: (input: {
    symbol: string;
    name: string;
    shares: number;
    entryPriceEur: number;
    stopLossEur: number;
    target1Eur: number;
    target2Eur: number;
    notes?: string;
  }) => Promise<void>;
  onQuickAlert: (input: {
    symbol: string;
    condition: AlertCondition;
    threshold: number;
    label: string;
  }) => Promise<void>;
  onSelectSymbol: (symbol: string) => void;
}

const INTERVALS: Array<{ id: ChartInterval; label: string; hint: string }> = [
  { id: '1m', label: '1m', hint: '1 minute per candle' },
  { id: '5m', label: '5m', hint: '5 minutes per candle' },
  { id: '15m', label: '15m', hint: '15 minutes per candle' },
  { id: '1h', label: '1h', hint: '1 hour per candle' },
  { id: '1d', label: '1D', hint: '1 day per candle' },
];

export function CandleChartView({
  symbol,
  liveQuote,
  onBack,
  isWatched,
  onToggleWatch,
  onLogPosition,
  onQuickAlert,
  onSelectSymbol,
}: CandleChartViewProps) {
  const [interval, setIntervalState] = useState<ChartInterval>('15m');
  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [quote, setQuote] = useState<StockQuote | null>(liveQuote);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(false);

  const [showVwap, setShowVwap] = useState(true);
  const [showEma9, setShowEma9] = useState(false);
  const [showEma21, setShowEma21] = useState(false);
  const [showPlanLines, setShowPlanLines] = useState(true);
  const [showSwingMarkers, setShowSwingMarkers] = useState(true);
  const [entryMode, setEntryMode] = useState<'dip' | 'now'>('dip');

  const [budgetEur, setBudgetEur] = useState('100');
  const [dipInput, setDipInput] = useState('');
  const [stopInput, setStopInput] = useState('');
  const [target1Input, setTarget1Input] = useState('');
  const [target2Input, setTarget2Input] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [savingPos, setSavingPos] = useState(false);
  const [tickerJump, setTickerJump] = useState('');

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const vwapSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema9SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema21SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);

  const chartInFlightRef = useRef(false);

  const fetchChartData = async (sym: string, intv: ChartInterval, silent = false) => {
    if (silent && chartInFlightRef.current) return;
    chartInFlightRef.current = true;
    if (!silent) setLoading(true);
    if (!silent) setError(null);
    try {
      const resp = await apiFetch(`/api/market/chart/${encodeURIComponent(sym)}?interval=${intv}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Could not load chart data.');
      setCandles(Array.isArray(data.candles) ? data.candles : []);
      if (data.quote) {
        setQuote(data.quote);
        if (!silent) {
          setDipInput(String(data.quote.plan.buyDipEur));
          setStopInput(String(data.quote.plan.stopLossEur));
          setTarget1Input(String(data.quote.plan.sellHighEur ?? data.quote.plan.target1Eur));
          setTarget2Input(String(data.quote.plan.target2Eur));
        }
      }
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : 'Unable to load chart.');
    } finally {
      chartInFlightRef.current = false;
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    setCandles([]);
    setActionMsg(null);
    setQuote(liveQuote && liveQuote.symbol === symbol ? liveQuote : null);
    setDipInput(liveQuote && liveQuote.symbol === symbol ? String(liveQuote.plan.buyDipEur) : '');
    setStopInput(liveQuote && liveQuote.symbol === symbol ? String(liveQuote.plan.stopLossEur) : '');
    setTarget1Input(liveQuote && liveQuote.symbol === symbol ? String(liveQuote.plan.sellHighEur ?? liveQuote.plan.target1Eur) : '');
    setTarget2Input(liveQuote && liveQuote.symbol === symbol ? String(liveQuote.plan.target2Eur) : '');
    void fetchChartData(symbol, interval, false);
    const pollId = window.setInterval(() => {
      void fetchChartData(symbol, interval, true);
    }, 5_000);
    return () => window.clearInterval(pollId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, interval]);

  useEffect(() => {
    let cancelled = false;
    setNewsLoading(true);
    setNews([]);
    apiFetch(`/api/market/news/${encodeURIComponent(symbol)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setNews(Array.isArray(data.items) ? data.items : []);
      })
      .catch(() => {
        if (!cancelled) setNews([]);
      })
      .finally(() => {
        if (!cancelled) setNewsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);

  useEffect(() => {
    if (!liveQuote || liveQuote.symbol !== symbol) return;
    setQuote((prev) => (prev ? { ...prev, ...liveQuote, plan: prev.plan } : liveQuote));
    setCandles((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const nextPrice = liveQuote.priceEur;
      if (!Number.isFinite(nextPrice) || nextPrice <= 0) return prev;
      if (last.close === nextPrice) return prev;
      const updatedLast: CandlePoint = {
        ...last,
        close: nextPrice,
        high: Math.max(last.high, nextPrice),
        low: Math.min(last.low, nextPrice),
      };
      return [...prev.slice(0, -1), updatedLast];
    });
  }, [liveQuote, symbol]);

  // Initialize monochrome chart — ONLY candlesticks keep green/red color!
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#09090B' },
        textColor: '#A1A1AA',
        fontFamily: 'JetBrains Mono, ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#18181B' },
        horzLines: { color: '#18181B' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#52525B', width: 1, style: 2, labelBackgroundColor: '#27272A' },
        horzLine: { color: '#52525B', width: 1, style: 2, labelBackgroundColor: '#27272A' },
      },
      rightPriceScale: {
        borderColor: '#27272A',
        scaleMargins: { top: 0.1, bottom: 0.24 },
      },
      timeScale: {
        borderColor: '#27272A',
        timeVisible: true,
        secondsVisible: false,
      },
      handleScroll: true,
      handleScale: true,
    });

    // ONLY green/red color in the entire application: the candlesticks
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderVisible: false,
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
      priceFormat: { type: 'price', precision: 3, minMove: 0.001 },
    });

    // Volume bars kept strictly neutral gray
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    // Indicator lines strictly white / zinc monochrome
    const vwapSeries = chart.addSeries(LineSeries, {
      color: '#FFFFFF',
      lineWidth: 2,
      crosshairMarkerVisible: false,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const ema9Series = chart.addSeries(LineSeries, {
      color: '#A1A1AA',
      lineWidth: 1,
      crosshairMarkerVisible: false,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const ema21Series = chart.addSeries(LineSeries, {
      color: '#52525B',
      lineWidth: 1,
      lineStyle: 2,
      crosshairMarkerVisible: false,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    markersRef.current = createSeriesMarkers(candleSeries, []);
    volumeSeriesRef.current = volumeSeries;
    vwapSeriesRef.current = vwapSeries;
    ema9SeriesRef.current = ema9Series;
    ema21SeriesRef.current = ema21Series;

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.floor(entry.contentRect.width);
        const h = Math.floor(entry.contentRect.height);
        if (w > 0 && h > 0) {
          chart.applyOptions({ width: w, height: h });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const vwapSeries = vwapSeriesRef.current;
    const ema9Series = ema9SeriesRef.current;
    const ema21Series = ema21SeriesRef.current;
    if (!candleSeries || !volumeSeries || !vwapSeries || !ema9Series || !ema21Series) return;

    const dedup = new Map<number, CandlePoint>();
    for (const c of candles) dedup.set(c.time, c);
    const ordered = Array.from(dedup.values()).sort((a, b) => a.time - b.time);

    if (ordered.length === 0) {
      candleSeries.setData([]);
      volumeSeries.setData([]);
      vwapSeries.setData([]);
      ema9Series.setData([]);
      ema21Series.setData([]);
      return;
    }

    const lastClose = ordered[ordered.length - 1].close;
    const precision = lastClose < 1 ? 4 : lastClose < 5 ? 3 : 2;
    candleSeries.applyOptions({
      priceFormat: { type: 'price', precision, minMove: Math.pow(10, -precision) },
    });

    candleSeries.setData(
      ordered.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    // Strictly gray volume histogram
    volumeSeries.setData(
      ordered.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(212, 212, 216, 0.22)' : 'rgba(82, 82, 91, 0.28)',
      }))
    );

    const closes = ordered.map((c) => c.close);
    const vwap = calculateVWAPSeries(ordered);
    const ema9 = calculateEMA(closes, 9);
    const ema21 = calculateEMA(closes, 21);

    vwapSeries.setData(
      showVwap
        ? ordered
            .map((c, i) => (vwap[i] !== null ? { time: c.time as UTCTimestamp, value: vwap[i] as number } : null))
            .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
        : []
    );
    ema9Series.setData(
      showEma9
        ? ordered
            .map((c, i) => (ema9[i] !== null ? { time: c.time as UTCTimestamp, value: ema9[i] as number } : null))
            .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
        : []
    );
    ema21Series.setData(
      showEma21
        ? ordered
            .map((c, i) => (ema21[i] !== null ? { time: c.time as UTCTimestamp, value: ema21[i] as number } : null))
            .filter((x): x is { time: UTCTimestamp; value: number } => x !== null)
        : []
    );

    if (markersRef.current) {
      if (showSwingMarkers) {
        const pivots = detectSwingPoints(ordered, 2.5);
        markersRef.current.setMarkers(
          pivots.map((p) => ({
            time: p.time as UTCTimestamp,
            position: p.type === 'dip' ? 'belowBar' : 'aboveBar',
            color: p.type === 'dip' ? '#10B981' : '#EF4444',
            shape: p.type === 'dip' ? 'arrowUp' : 'arrowDown',
            text: p.type === 'dip' ? 'DIP' : 'HIGH',
          }))
        );
      } else {
        markersRef.current.setMarkers([]);
      }
    }
  }, [candles, showVwap, showEma9, showEma21, showSwingMarkers]);

  const fittedKeyRef = useRef('');
  useEffect(() => {
    const key = `${symbol}:${interval}`;
    if (candles.length > 0 && fittedKeyRef.current !== key && chartRef.current) {
      chartRef.current.timeScale().fitContent();
      fittedKeyRef.current = key;
    }
  }, [candles, symbol, interval]);

  // Color-coded Buy Dip / Sell High / Safety Stop price lines
  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    if (!candleSeries) return;
    for (const line of priceLinesRef.current) {
      candleSeries.removePriceLine(line);
    }
    priceLinesRef.current = [];
    if (!showPlanLines || !quote) return;

    const dipVal = Number(dipInput) || quote.plan.buyDipEur;
    const stopVal = Number(stopInput) || quote.plan.stopLossEur;
    const t1Val = Number(target1Input) || quote.plan.sellHighEur;
    const t2Val = Number(target2Input) || quote.plan.target2Eur;

    priceLinesRef.current = [
      candleSeries.createPriceLine({
        price: stopVal,
        color: '#EF4444',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'Stop',
      }),
      candleSeries.createPriceLine({
        price: dipVal,
        color: '#10B981',
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'Buy Dip',
      }),
      candleSeries.createPriceLine({
        price: t1Val,
        color: '#22C55E',
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'Sell High',
      }),
      candleSeries.createPriceLine({
        price: t2Val,
        color: '#34D399',
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: true,
        title: 'Breakout',
      }),
    ];
  }, [showPlanLines, quote, dipInput, stopInput, target1Input, target2Input]);

  const currentPrice = quote?.priceEur ?? candles[candles.length - 1]?.close ?? 0;
  const customDip = Number(dipInput) > 0 ? Number(dipInput) : quote?.plan.buyDipEur ?? currentPrice;
  const customStop = Number(stopInput) > 0 ? Number(stopInput) : quote?.plan.stopLossEur ?? 0;
  const customT1 = Number(target1Input) > 0 ? Number(target1Input) : quote?.plan.sellHighEur ?? 0;
  const customT2 = Number(target2Input) > 0 ? Number(target2Input) : quote?.plan.target2Eur ?? 0;
  const activeEntry = entryMode === 'dip' && customDip > 0 ? customDip : currentPrice;
  const spreadEur = Math.max(0, customT1 - customDip);
  const spreadPct = customDip > 0 ? ((customT1 - customDip) / customDip) * 100 : 0;

  const exitSignal = useMemo(() => {
    const fallbackPlan = quote?.plan ?? {
      entryEur: currentPrice,
      buyDipEur: customDip,
      sellHighEur: customT1,
      stopLossEur: customStop,
      target1Eur: customT1,
      target2Eur: customT2,
      spreadEur,
      spreadPct,
      distanceToDipPct: 0,
      nearDip: false,
      nearHigh: false,
      riskPct: 0,
      reward1Pct: 0,
      reward2Pct: 0,
      riskRewardRatio: 0,
    };
    return evaluateExitSignal(candles, fallbackPlan, customStop || undefined, customT1 || undefined);
  }, [candles, quote, currentPrice, customDip, customStop, customT1, customT2, spreadEur, spreadPct]);

  const simpleStatusTitle =
    exitSignal.status === 'TAKE_PROFIT'
      ? 'CONSIDER SELLING (Near Sell High target or overheating)'
      : exitSignal.status === 'STOP_RISK'
      ? 'EXIT RISK (Price is at or below your Safety Stop)'
      : exitSignal.status === 'HOLD'
      ? 'TREND UP (Watch Sell High target & raise your stop)'
      : currentPrice <= customDip * 1.028 && customDip > 0
      ? 'NEAR BUY DIP (Price is close to support dip zone)'
      : 'WAIT FOR DIP (Price is between support dip and sell high)';

  const budgetNum = Math.max(0, Number(budgetEur) || 0);
  const estShares = activeEntry > 0 ? Math.floor((budgetNum / activeEntry) * 1000) / 1000 : 0;
  const estMaxLoss = estShares * (customStop - activeEntry);
  const estGain1 = estShares * (customT1 - activeEntry);
  const estGain2 = estShares * (customT2 - activeEntry);

  const handleLogTrade = async () => {
    if (!quote || estShares <= 0 || customStop <= 0 || customT1 <= 0) return;
    setSavingPos(true);
    setActionMsg(null);
    try {
      await onLogPosition({
        symbol: quote.symbol,
        name: quote.name,
        shares: estShares,
        entryPriceEur: roundPrice(activeEntry),
        stopLossEur: roundPrice(customStop),
        target1Eur: roundPrice(customT1),
        target2Eur: roundPrice(customT2 > 0 ? customT2 : customT1 * 1.08),
        notes: notesInput.trim() || undefined,
      });
      setActionMsg(`Saved ${estShares} shares of ${quote.symbol} into My Trades.`);
      setNotesInput('');
    } catch (e) {
      setActionMsg(e instanceof Error ? e.message : 'Failed to save trade.');
    } finally {
      setSavingPos(false);
    }
  };

  const handleAlertPreset = async (type: 'breakout' | 'target' | 'stop') => {
    if (!quote || currentPrice <= 0) return;
    try {
      if (type === 'breakout') {
        const thresh = roundPrice(currentPrice * 1.02);
        await onQuickAlert({
          symbol: quote.symbol,
          condition: 'price_above',
          threshold: thresh,
          label: `${quote.symbol} jumped above ${formatEur(thresh)}`,
        });
        setActionMsg(`Alert set: notify me if ${quote.symbol} goes above ${formatEur(thresh)}.`);
      } else if (type === 'target') {
        await onQuickAlert({
          symbol: quote.symbol,
          condition: 'price_above',
          threshold: roundPrice(customT1),
          label: `${quote.symbol} reached Goal 1 (${formatEur(customT1)})`,
        });
        setActionMsg(`Alert set: notify me when ${quote.symbol} hits Goal 1 (${formatEur(customT1)}).`);
      } else {
        await onQuickAlert({
          symbol: quote.symbol,
          condition: 'price_below',
          threshold: roundPrice(customStop),
          label: `${quote.symbol} dropped to Safety Stop (${formatEur(customStop)})`,
        });
        setActionMsg(`Alert set: notify me if ${quote.symbol} falls to ${formatEur(customStop)}.`);
      }
    } catch (e) {
      setActionMsg(e instanceof Error ? e.message : 'Could not create alert.');
    }
  };

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tickerJump.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
    if (clean) {
      onSelectSymbol(clean);
      setTickerJump('');
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 px-4 py-5 sm:px-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to all stocks</span>
            </button>
            <span className="text-zinc-700">·</span>
            <form onSubmit={handleJump} className="inline-flex items-center gap-1.5">
              <input
                type="text"
                value={tickerJump}
                onChange={(e) => setTickerJump(e.target.value)}
                placeholder="Open ticker..."
                aria-label="Switch ticker symbol"
                className="w-28 rounded border border-zinc-800 bg-[#111113] px-2 py-0.5 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
              />
            </form>
          </div>

          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="font-mono text-3xl font-bold tracking-tight text-white">{symbol}</h1>
            {quote && (
              <>
                <span className="text-base font-medium text-zinc-300">{quote.name}</span>
                <span className="font-mono text-2xl font-semibold tabular-nums text-white">
                  {formatEur(currentPrice)}
                </span>
                <span
                  className={`font-mono text-sm font-semibold tabular-nums ${
                    quote.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {quote.changePct >= 0 ? '▲ +' : '▼ '}
                  {quote.changePct.toFixed(2)}% ({formatSignedEur(quote.changeEur)})
                </span>
              </>
            )}
          </div>

          {quote && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
              <span className="font-mono font-medium text-zinc-200">{quote.region}</span>
              <span aria-hidden="true">·</span>
              <span>{quote.t212Status}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatCompactVolume(quote.volume)} traded today
              </span>
              <span aria-hidden="true">·</span>
              <span>{quote.riskRating} risk</span>
              {quote.priceEur > 20 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-white font-medium">Above €20 limit</span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleWatch(symbol)}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500 transition-colors"
          >
            <Star className={`h-3.5 w-3.5 ${isWatched ? 'fill-white text-white' : ''}`} />
            <span>{isWatched ? 'Saved' : 'Save'}</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchChartData(symbol, interval, false)}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        <div className="xl:col-span-8 space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-md border border-zinc-800 bg-[#111113] p-0.5">
              {INTERVALS.map((iv) => (
                <button
                  key={iv.id}
                  type="button"
                  title={iv.hint}
                  onClick={() => setIntervalState(iv.id)}
                  className={`rounded px-3 py-1 font-mono text-xs font-medium transition-colors ${
                    interval === iv.id ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {iv.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <OverlayToggle label="Dip / High markers" active={showSwingMarkers} onClick={() => setShowSwingMarkers((v) => !v)} />
              <OverlayToggle label="Stop & Dip lines" active={showPlanLines} onClick={() => setShowPlanLines((v) => !v)} />
              <OverlayToggle label="Avg price today" active={showVwap} onClick={() => setShowVwap((v) => !v)} />
              <OverlayToggle label="EMA 9" active={showEma9} onClick={() => setShowEma9((v) => !v)} />
              <OverlayToggle label="EMA 21" active={showEma21} onClick={() => setShowEma21((v) => !v)} />
            </div>
          </div>

          {/* Real 1–2 Day Swing Summary Strip */}
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-zinc-800 bg-[#111113] p-4 sm:grid-cols-5 text-xs">
            <div>
              <div className="text-[11px] text-zinc-400">5-Day High (Real)</div>
              <div className="font-mono text-base font-semibold tabular-nums text-white">
                {quote?.high5dEur ? formatEur(quote.high5dEur) : '—'}
              </div>
              <div className="text-[10px] text-zinc-400">
                {quote?.low5dEur ? `5-day low ${formatEur(quote.low5dEur)}` : 'Last 5 trading days'}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-zinc-400">% to 5D High</div>
              {quote?.upside5dPct !== null && quote?.upside5dPct !== undefined ? (
                <div
                  className={`font-mono text-base font-bold tabular-nums ${
                    quote.upside5dPct > 0.5 ? 'text-emerald-400' : 'text-zinc-300'
                  }`}
                >
                  {quote.upside5dPct > 0 ? `+${quote.upside5dPct.toFixed(1)}%` : 'At high'}
                </div>
              ) : (
                <div className="font-mono text-base font-semibold text-zinc-400">—</div>
              )}
              <div className="text-[10px] text-zinc-400">
                {quote?.marketState === 'CLOSED' || quote?.marketState === 'PRE' || quote?.marketState === 'POST'
                  ? 'From last close'
                  : 'From price now'}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-zinc-400">Past 2h Swing</div>
              <div className="font-mono text-base font-semibold tabular-nums text-white">
                {quote?.avg2hMovePct !== null && quote?.avg2hMovePct !== undefined
                  ? `±${quote.avg2hMovePct.toFixed(1)}%`
                  : '—'}
              </div>
              <div className="text-[10px] text-zinc-400">
                {quote?.max2hMovePct
                  ? `Max ${quote.max2hMovePct.toFixed(1)}% · 2D ±${(quote.avg2dMovePct ?? 0).toFixed(1)}%`
                  : 'Historical 2-hour swing'}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-zinc-400">Risk Level</div>
              <div
                className={`text-base font-semibold ${
                  quote?.riskRating === 'Extreme'
                    ? 'text-red-400'
                    : quote?.riskRating === 'High'
                    ? 'text-amber-400'
                    : 'text-emerald-400'
                }`}
              >
                {quote?.riskRating || '—'}
              </div>
              <div className="text-[10px] text-zinc-400">
                Stop: <span className="font-mono text-red-400">{formatEur(customStop)}</span>
              </div>
            </div>

            <div>
              <div className="text-[11px] text-zinc-400">News / Driver</div>
              <div
                className={`font-mono text-sm font-semibold ${
                  quote?.newsSentiment === 'Bullish'
                    ? 'text-emerald-400'
                    : quote?.newsSentiment === 'Bearish'
                    ? 'text-red-400'
                    : 'text-zinc-300'
                }`}
              >
                {quote?.newsSentiment || 'Neutral'}
                {quote && quote.newsCount > 0 ? (
                  <span className="ml-1 text-[11px] font-normal text-zinc-400">
                    ({quote.newsCount})
                  </span>
                ) : null}
              </div>
              {quote?.driverLabel && (
                <div className="text-[10px] text-zinc-400 truncate">{quote.driverLabel}</div>
              )}
            </div>
          </div>

          {/* Chart Canvas */}
          <div className="relative overflow-hidden rounded-lg border border-zinc-800 bg-[#09090B]">
            <div ref={containerRef} className="h-[440px] w-full sm:h-[500px]" />
            {loading && candles.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#09090B]/90 text-xs text-zinc-400">
                Loading live candlesticks for {symbol}...
              </div>
            )}
            {error && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#09090B]/95 p-6 text-center text-sm text-zinc-200">
                {error}
              </div>
            )}
          </div>

          {/* Simple Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-500">
            <span className="text-emerald-400">▲ Green DIP = swing buy low</span>
            <span className="text-red-400">▼ Red HIGH = swing sell high</span>
            <span>Dashed lines = Buy Dip, Sell High &amp; Safety Stop</span>
          </div>

          {/* Plain-English When to Sell Guide */}
          <section className="rounded-lg border border-zinc-700 bg-[#111113] p-5 space-y-3">
            <div className="space-y-1">
              <div className="text-xs font-medium text-zinc-400">When to sell — plain-English guide</div>
              <h2 className="text-sm font-bold text-white">{simpleStatusTitle}</h2>
            </div>

            <ul className="space-y-1.5 text-xs text-zinc-300 leading-relaxed">
              {exitSignal.reasons.map((r, i) => (
                <li key={i}>• {r}</li>
              ))}
            </ul>

            <div className="grid grid-cols-2 gap-3 border-t border-zinc-800 pt-3 sm:grid-cols-4 text-xs">
              <div>
                <div className="text-[11px] text-zinc-500">Heat meter (RSI)</div>
                <div className="font-mono font-semibold text-white">
                  {exitSignal.rsi14 ?? '—'}
                </div>
                <div className="text-[10px] text-zinc-500">Above 70 = often drops back</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Avg price today</div>
                <div className="font-mono font-semibold text-white">
                  {exitSignal.vwap ? formatEur(exitSignal.vwap) : '—'}
                </div>
                <div className="text-[10px] text-zinc-500">Above = buyers stronger</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Fast trend line</div>
                <div className="font-mono font-semibold text-white">
                  {exitSignal.ema9 ? formatEur(exitSignal.ema9) : '—'}
                </div>
                <div className="text-[10px] text-zinc-500">Tracks short-term speed</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500">Typical swing</div>
                <div className="font-mono font-semibold text-white">
                  {exitSignal.atrPct !== null ? `${exitSignal.atrPct.toFixed(2)}%` : '—'}
                </div>
                <div className="text-[10px] text-zinc-500">Move size per candle</div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Panel: Simple Money Calculator */}
        <aside className="xl:col-span-4 space-y-5">
          <div className="rounded-lg border border-zinc-800 bg-[#111113] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white">Simple Profit &amp; Loss Calculator</h2>
              <p className="text-xs text-zinc-400">
                Type how many Euros you plan to use to see what you could win or lose before you buy.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="budget-eur" className="text-zinc-300">Amount you want to spend (€)</label>
                  <div className="flex gap-1.5">
                    {['50', '100', '250', '500'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBudgetEur(preset)}
                        className={`font-mono px-1.5 py-0.5 rounded text-[11px] transition-colors ${
                          budgetEur === preset
                            ? 'bg-white text-black font-semibold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        €{preset}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="budget-eur"
                  type="number"
                  min="1"
                  step="10"
                  value={budgetEur}
                  onChange={(e) => setBudgetEur(e.target.value)}
                  className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-3 py-2 font-mono text-sm tabular-nums text-white focus:border-zinc-300 focus:outline-none"
                />
              </div>

              <div className="inline-flex w-full rounded-md border border-zinc-800 bg-[#09090B] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setEntryMode('dip')}
                  className={`flex-1 rounded py-1 font-medium transition-colors ${
                    entryMode === 'dip' ? 'bg-emerald-500/20 text-emerald-300' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Buy at Dip ({formatEur(customDip)})
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('now')}
                  className={`flex-1 rounded py-1 font-medium transition-colors ${
                    entryMode === 'now' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Buy Now ({formatEur(currentPrice)})
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-emerald-400 block mb-1">Buy Dip (€)</span>
                  <input
                    type="number"
                    step="any"
                    value={dipInput}
                    onChange={(e) => setDipInput(e.target.value)}
                    className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 font-mono text-xs tabular-nums text-emerald-400 focus:border-emerald-400 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-red-400 block mb-1">Safety Stop (€)</span>
                  <input
                    type="number"
                    step="any"
                    value={stopInput}
                    onChange={(e) => setStopInput(e.target.value)}
                    className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 font-mono text-xs tabular-nums text-red-400 focus:border-red-400 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-emerald-300 block mb-1">Sell High (€)</span>
                  <input
                    type="number"
                    step="any"
                    value={target1Input}
                    onChange={(e) => setTarget1Input(e.target.value)}
                    className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 font-mono text-xs tabular-nums text-emerald-300 focus:border-emerald-300 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-zinc-400 block mb-1">Breakout (€)</span>
                  <input
                    type="number"
                    step="any"
                    value={target2Input}
                    onChange={(e) => setTarget2Input(e.target.value)}
                    className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-1.5 font-mono text-xs tabular-nums text-white focus:border-zinc-300 focus:outline-none"
                  />
                </label>
              </div>

              <div className="space-y-2 border-y border-zinc-800 py-3 font-mono tabular-nums text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-sans text-zinc-400">Shares you would get</span>
                  <span className="font-semibold text-white">{estShares}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-zinc-400">If it hits Safety Stop</span>
                  <span className="font-semibold text-red-400">{formatSignedEur(estMaxLoss)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-zinc-400">If it hits Sell High</span>
                  <span className="font-semibold text-emerald-400">{formatSignedEur(estGain1)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-sans text-zinc-400">If it breaks out</span>
                  <span className="font-semibold text-emerald-300">{formatSignedEur(estGain2)}</span>
                </div>
              </div>

              <label className="block">
                <span className="text-zinc-400 block mb-1">Your note (optional)</span>
                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  maxLength={300}
                  placeholder="Why are you watching this stock?"
                  className="w-full rounded-md border border-zinc-700 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-300 focus:outline-none"
                />
              </label>

              <button
                type="button"
                onClick={handleLogTrade}
                disabled={savingPos || !quote || estShares <= 0}
                className="w-full rounded-md bg-white py-2.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 disabled:opacity-50"
              >
                {savingPos ? 'Saving...' : `Track Trade (${estShares} shares)`}
              </button>
            </div>

            {quote?.riskNote && (
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Heads up: {quote.riskNote}
              </p>
            )}

            <div className="border-t border-zinc-800 pt-3 space-y-2">
              <div className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                <BellPlus className="h-3.5 w-3.5 text-zinc-400" />
                <span>Quick Alerts (notify me automatically)</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => void handleAlertPreset('breakout')}
                  className="rounded border border-zinc-700 bg-[#09090B] px-2 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-white transition-colors"
                >
                  Up 2%
                </button>
                <button
                  type="button"
                  onClick={() => void handleAlertPreset('target')}
                  className="rounded border border-zinc-700 bg-[#09090B] px-2 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-white transition-colors"
                >
                  Hits Goal 1
                </button>
                <button
                  type="button"
                  onClick={() => void handleAlertPreset('stop')}
                  className="rounded border border-zinc-700 bg-[#09090B] px-2 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-white transition-colors"
                >
                  Hits Stop
                </button>
              </div>
            </div>

            {actionMsg && (
              <div className="rounded-md border border-zinc-600 bg-zinc-900 px-3 py-2 text-xs text-white">
                {actionMsg}
              </div>
            )}
          </div>

          {/* News Feed */}
          <div className="rounded-lg border border-zinc-800 bg-[#111113] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Latest News About {symbol}</h2>
            {newsLoading ? (
              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded bg-zinc-800/50" />
                ))}
              </div>
            ) : news.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No recent headlines found for {symbol} right now. Check Top Catalysts &amp; Active Picks on the Stocks tab for broader market news.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-800">
                {news.slice(0, 7).map((item) => {
                  const safeLink = safeExternalUrl(item.link);
                  return (
                  <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    {safeLink ? (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group block space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-200 leading-snug group-hover:text-white group-hover:underline">
                            {item.title}
                          </span>
                          <ExternalLink className="h-3 w-3 shrink-0 text-zinc-500 mt-0.5" />
                        </div>
                        <div className="text-[11px] text-zinc-500 flex items-center gap-1.5 flex-wrap">
                          <span>{item.publisher}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.sentiment === 'Bullish'
                              ? 'Positive headline'
                              : item.sentiment === 'Bearish'
                              ? 'Warning headline'
                              : 'Neutral headline'}
                          </span>
                        </div>
                      </a>
                    ) : (
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-zinc-200 leading-snug block">
                          {item.title}
                        </span>
                        <div className="text-[11px] text-zinc-500 flex items-center gap-1.5 flex-wrap">
                          <span>{item.publisher}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.sentiment === 'Bullish'
                              ? 'Positive headline'
                              : item.sentiment === 'Bearish'
                              ? 'Warning headline'
                              : 'Neutral headline'}
                          </span>
                        </div>
                      </div>
                    )}
                  </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function OverlayToggle({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
        active
          ? 'border-zinc-400 bg-zinc-800 text-white'
          : 'border-zinc-800 bg-[#111113] text-zinc-500 hover:text-zinc-300'
      }`}
    >
      {label}
    </button>
  );
}
