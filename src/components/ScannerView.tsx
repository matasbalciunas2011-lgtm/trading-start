import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Clock, ExternalLink, RefreshCw, Search, Star } from 'lucide-react';
import { formatEur } from '../lib/indicators';
import { safeExternalUrl } from '../lib/pinAuth';
import type { MarketSessionSummary, StockQuote, TimeframeKey } from '../types';

interface ScannerViewProps {
  quotes: StockQuote[];
  quotesLoading: boolean;
  lastUpdatedAt: number | null;
  maxPriceEur: number;
  marketStatus?: MarketSessionSummary | null;
  onMaxPriceEurChange: (val: number) => void;
  onRefreshQuotes: () => void;
  onSelectSymbol: (symbol: string) => void;
  watchlist: string[];
  onToggleWatch: (symbol: string) => void;
}

type SortKey = 'upside' | 'score' | 'priceEur' | 'risk';
type RegionFilter = 'all' | 'US' | 'EU' | 'watch';
type RiskFilter = 'all' | 'Moderate' | 'High' | 'Extreme';
type SetupMode = 'buy_now' | 'all';

const TIMEFRAME_OPTIONS: Array<{ key: TimeframeKey; shortLabel: string; longLabel: string }> = [
  { key: '15m', shortLabel: '15m', longLabel: '15 min' },
  { key: '30m', shortLabel: '30m', longLabel: '30 min' },
  { key: '1h', shortLabel: '1h', longLabel: '1 hour' },
  { key: '2h', shortLabel: '2h', longLabel: '2 hours' },
  { key: '4h', shortLabel: '4h', longLabel: '4 hours' },
  { key: '1d', shortLabel: '1d', longLabel: '1 day' },
  { key: '2d', shortLabel: '2d', longLabel: '2 days' },
];

const RISK_RANK: Record<StockQuote['riskRating'], number> = {
  Moderate: 1,
  High: 2,
  Extreme: 3,
};

function getMoveStat(q: StockQuote, tf: TimeframeKey): { avgPct: number; maxPct: number } | null {
  const fromMap = q.timeframeStats?.[tf];
  if (fromMap) return fromMap;
  if (tf === '2h' && q.avg2hMovePct !== null) {
    return { avgPct: q.avg2hMovePct, maxPct: q.max2hMovePct ?? q.avg2hMovePct };
  }
  if (tf === '2d' && q.avg2dMovePct !== null) {
    return { avgPct: q.avg2dMovePct, maxPct: q.max2dMovePct ?? q.avg2dMovePct };
  }
  return null;
}

interface UpsideSetup {
  upsidePct: number;
  targetEur: number;
  buyScore: number;
  isEarlyBuy: boolean;
  entryTag: 'At Dip' | 'Early' | 'Building' | 'Extended';
  reasonShort: string;
}

function computeUpsideSetup(q: StockQuote, tf: TimeframeKey): UpsideSetup {
  const move = getMoveStat(q, tf);
  const price = Math.max(0.0001, q.priceEur);

  // Remaining structural upside room ABOVE current price (never reward already-pumped highs)
  const roomResistance = Math.max(0, q.plan.reward1Pct || 0);
  const roomDayHigh = Math.max(0, q.upsideDayHighPct ?? 0);
  const room5d = Math.max(0, q.upside5dPct ?? 0);
  const roomAnalyst = q.analystUpsidePct !== null && q.analystUpsidePct > 0 ? Math.min(q.analystUpsidePct, 45) : 0;

  const isIntraday = tf === '15m' || tf === '30m' || tf === '1h' || tf === '2h';
  const swingCapacity = move ? Math.max(move.avgPct, move.maxPct * 0.72) : isIntraday ? Math.max(roomResistance * 0.65, 2) : Math.max(roomResistance, room5d * 0.6, 4);

  let rawUpside = 0;
  if (tf === '15m') rawUpside = Math.min(swingCapacity * 0.95, Math.max(roomResistance * 0.55, roomDayHigh * 0.7, 0.5));
  else if (tf === '30m') rawUpside = Math.min(swingCapacity * 1.05, Math.max(roomResistance * 0.65, roomDayHigh * 0.85, 0.8));
  else if (tf === '1h') rawUpside = Math.min(swingCapacity * 1.15, Math.max(roomResistance * 0.8, roomDayHigh, 1.2));
  else if (tf === '2h') rawUpside = Math.min(Math.max(swingCapacity * 1.2, roomResistance), Math.max(roomResistance, roomDayHigh, room5d * 0.55));
  else if (tf === '4h') rawUpside = Math.max(roomResistance, Math.min(Math.max(swingCapacity, room5d * 0.75), 25));
  else if (tf === '1d') rawUpside = Math.max(roomResistance, room5d * 0.85, Math.min(swingCapacity * 1.1, 35));
  else rawUpside = Math.max(roomResistance, room5d, roomAnalyst * 0.65, Math.min(swingCapacity * 1.2, 45));

  // Penalize stocks that have already spiked hard today — prefer fresh room BEFORE the move
  if (q.changePct > 6) rawUpside *= 0.55;
  else if (q.changePct > 4) rawUpside *= 0.78;
  if (q.plan.nearHigh) rawUpside *= 0.6;
  if (q.newsSentiment === 'Bearish' || q.driverLabel === 'Dilution Risk') rawUpside = 0;

  const upsidePct = Math.round(Math.max(0, rawUpside) * 10) / 10;
  const targetEur = price * (1 + upsidePct / 100);

  // Forward-looking buy score (favors dip/early entries with room, bullish news, volume, and NOT extended)
  let score = q.setupScore || 30;
  if (q.plan.nearDip) score += 16;
  else if (q.plan.distanceToDipPct <= 3.5) score += 9;
  if (q.stage === 'At Dip') score += 14;
  else if (q.stage === 'Early') score += 10;
  else if (q.stage === 'Building') score += 4;
  else if (q.stage === 'Extended') score -= 35;

  if (q.changePct >= -3.5 && q.changePct <= 2.5) score += 10;
  else if (q.changePct > 5) score -= 22;
  else if (q.changePct > 8) score -= 38;
  else if (q.changePct < -7) score -= 18;

  if (q.newsSentiment === 'Bullish') score += Math.min(18, Math.max(8, Math.round(q.newsScore * 0.4)));
  else if (q.newsSentiment === 'Bearish') score -= 35;
  if (q.driverLabel === 'Dilution Risk') score -= 50;

  if (q.relVolume >= 1.2) score += Math.min(14, Math.round((q.relVolume - 0.8) * 9));
  if (q.plan.riskRewardRatio >= 1.6) score += 8;
  if (upsidePct >= 5) score += 8;
  if (q.plan.nearHigh) score -= 16;

  const buyScore = Math.max(0, Math.min(100, Math.round(score)));
  const isAlreadyHigh =
    q.stage === 'Extended' ||
    q.changePct > 6.5 ||
    (q.plan.nearHigh && q.plan.reward1Pct < 2.5);
  const isRiskyNews = q.driverLabel === 'Dilution Risk' || q.newsSentiment === 'Bearish';
  const isEarlyBuy = !isAlreadyHigh && !isRiskyNews && upsidePct >= 1.0 && buyScore >= 40;

  let reasonShort = 'Room to move';
  if (q.driverLabel === 'Dilution Risk') reasonShort = 'Dilution risk';
  else if (q.newsSentiment === 'Bearish') reasonShort = 'Bearish news';
  else if (isAlreadyHigh) reasonShort = 'Already ran high';
  else if (q.plan.nearDip && q.newsSentiment === 'Bullish') reasonShort = 'Dip + bullish news';
  else if (q.plan.nearDip) reasonShort = 'Near dip entry';
  else if (q.newsSentiment === 'Bullish') reasonShort = q.driverLabel || 'Bullish catalyst';
  else if (q.relVolume >= 1.3) reasonShort = `Early volume (${q.relVolume.toFixed(1)}x)`;
  else if (q.upside5dPct && q.upside5dPct >= 5) reasonShort = `${q.upside5dPct.toFixed(0)}% below 5d high`;

  return {
    upsidePct,
    targetEur,
    buyScore,
    isEarlyBuy,
    entryTag: isAlreadyHigh ? 'Extended' : q.stage,
    reasonShort,
  };
}

function isQuoteMarketOpen(q: StockQuote, marketStatus: MarketSessionSummary | null): boolean {
  if (q.marketState === 'REGULAR') return true;
  if (q.marketState === 'CLOSED' || q.marketState === 'PRE' || q.marketState === 'POST') return false;
  if (!marketStatus) return true;
  if (q.symbol.endsWith('.L')) return marketStatus.ukState === 'REGULAR';
  if (q.region === 'EU') return marketStatus.euState === 'REGULAR';
  return marketStatus.usState === 'REGULAR';
}

function getTzParts(d: Date, zone: string) {
  const arr = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => arr.find((p) => p.type === t)?.value ?? '';
  const h = Number(get('hour'));
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    dayNum: Number(get('day')),
    weekday: get('weekday'),
    hour: h === 24 ? 0 : h,
    minute: Number(get('minute')),
  };
}

function getNextVilniusOpenLabel(q: StockQuote): string {
  const now = new Date();
  const isUk = q.symbol.endsWith('.L');
  const tz = isUk ? 'Europe/London' : q.region === 'EU' ? 'Europe/Berlin' : 'America/New_York';
  const openHour = isUk ? 8 : q.region === 'EU' ? 9 : 9;
  const openMinute = isUk || q.region === 'EU' ? 0 : 30;
  const base = getTzParts(now, tz);
  for (let offset = 0; offset <= 4; offset++) {
    const ref = new Date(Date.UTC(base.year, base.month - 1, base.dayNum + offset, 12, 0, 0));
    const local = getTzParts(ref, tz);
    if (local.weekday === 'Sat' || local.weekday === 'Sun') continue;
    const guessUtc = Date.UTC(local.year, local.month - 1, local.dayNum, openHour, openMinute, 0);
    const atG = getTzParts(new Date(guessUtc), tz);
    const ga = Date.UTC(atG.year, atG.month - 1, atG.dayNum, atG.hour, atG.minute, 0);
    let targetUtc = guessUtc - (ga - guessUtc);
    const at2 = getTzParts(new Date(targetUtc), tz);
    const g2 = Date.UTC(at2.year, at2.month - 1, at2.dayNum, at2.hour, at2.minute, 0);
    targetUtc = targetUtc - (g2 - guessUtc);
    if (targetUtc > now.getTime()) {
      const nowV = getTzParts(now, 'Europe/Vilnius');
      const tgtV = getTzParts(new Date(targetUtc), 'Europe/Vilnius');
      const hhmm = `${String(tgtV.hour).padStart(2, '0')}:${String(tgtV.minute).padStart(2, '0')}`;
      const sameDay =
        nowV.year === tgtV.year && nowV.month === tgtV.month && nowV.dayNum === tgtV.dayNum;
      return sameDay ? `Opens ${hhmm}` : `Opens ${tgtV.weekday} ${hhmm}`;
    }
  }
  return 'Market closed';
}

export function ScannerView({
  quotes,
  quotesLoading,
  lastUpdatedAt,
  maxPriceEur,
  marketStatus = null,
  onMaxPriceEurChange,
  onRefreshQuotes,
  onSelectSymbol,
  watchlist,
  onToggleWatch,
}: ScannerViewProps) {
  const [setupMode, setSetupMode] = useState<SetupMode>('buy_now');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('2h');
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [minPctInput, setMinPctInput] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [sortDesc, setSortDesc] = useState(true);

  const watchSet = useMemo(() => new Set(watchlist), [watchlist]);
  const tfMeta = TIMEFRAME_OPTIONS.find((t) => t.key === timeframe) ?? TIMEFRAME_OPTIONS[3];
  const allMarketsClosed = Boolean(marketStatus && !marketStatus.anyRegularOpen);
  const isIntradayTf =
    timeframe === '15m' || timeframe === '30m' || timeframe === '1h' || timeframe === '2h' || timeframe === '4h';

  const parsedMinPct = useMemo(() => {
    const trimmed = minPctInput.trim().replace(',', '.');
    if (!trimmed) return 0;
    const val = Number(trimmed);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [minPctInput]);

  const counts = useMemo(() => {
    let us = 0;
    let eu = 0;
    for (const q of quotes) {
      if (q.priceEur > maxPriceEur) continue;
      if (q.region === 'EU') eu += 1;
      else us += 1;
    }
    return { all: us + eu, us, eu };
  }, [quotes, maxPriceEur]);

  const rows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const mapped = quotes.map((q) => {
      const setup = computeUpsideSetup(q, timeframe);
      return { q, setup };
    });

    const filtered = mapped.filter(({ q, setup }) => {
      if (q.priceEur > maxPriceEur) return false;
      if (regionFilter === 'US' && q.region !== 'US') return false;
      if (regionFilter === 'EU' && q.region !== 'EU') return false;
      if (regionFilter === 'watch' && !watchSet.has(q.symbol)) return false;
      if (riskFilter !== 'all' && q.riskRating !== riskFilter) return false;
      if (setupMode === 'buy_now' && regionFilter !== 'watch' && !query && !setup.isEarlyBuy) {
        return false;
      }
      if (parsedMinPct > 0 && setup.upsidePct < parsedMinPct) {
        return false;
      }
      if (query) {
        return (
          q.symbol.toLowerCase().includes(query) ||
          q.name.toLowerCase().includes(query)
        );
      }
      return true;
    });

    filtered.sort((a, b) => {
      let av = 0;
      let bv = 0;
      if (sortKey === 'score') {
        av = a.setup.buyScore;
        bv = b.setup.buyScore;
        if (av === bv) {
          av = a.setup.upsidePct;
          bv = b.setup.upsidePct;
        }
      } else if (sortKey === 'upside') {
        av = a.setup.upsidePct;
        bv = b.setup.upsidePct;
      } else if (sortKey === 'risk') {
        av = RISK_RANK[a.q.riskRating];
        bv = RISK_RANK[b.q.riskRating];
      } else {
        av = a.q.priceEur;
        bv = b.q.priceEur;
      }
      return sortDesc ? bv - av : av - bv;
    });

    return filtered;
  }, [
    quotes,
    timeframe,
    maxPriceEur,
    regionFilter,
    riskFilter,
    setupMode,
    parsedMinPct,
    searchQuery,
    sortKey,
    sortDesc,
    watchSet,
  ]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDesc((d) => !d);
    else {
      setSortKey(key);
      setSortDesc(key !== 'risk');
    }
  };

  const handleCustomLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchQuery.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
    if (cleaned.length >= 1 && cleaned.length <= 12) {
      onSelectSymbol(cleaned);
    }
  };

  const hasExtraFilters = riskFilter !== 'all' || parsedMinPct > 0 || setupMode === 'all';

  return (
    <div className="mx-auto max-w-[1120px] space-y-5 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white">
            {allMarketsClosed
              ? setupMode === 'buy_now'
                ? `Watchlist for Next Open (Under €${maxPriceEur})`
                : `All Stocks Under €${maxPriceEur}`
              : setupMode === 'buy_now'
              ? `Best Setups to Buy Now (Under €${maxPriceEur})`
              : `All Stocks Under €${maxPriceEur}`}
          </h1>
          <div className="text-xs text-zinc-400 font-mono tabular-nums">
            {allMarketsClosed
              ? `${rows.length} ${rows.length === 1 ? 'stock' : 'stocks'} · Markets closed — live ${tfMeta.longLabel} targets pause until open`
              : `${rows.length} ${rows.length === 1 ? 'setup' : 'setups'} · Estimated upside room in ${tfMeta.longLabel} (skips stocks that already spiked)`}
            {lastUpdatedAt ? ` · ${new Date(lastUpdatedAt).toLocaleTimeString([], { hour12: false })}` : ''}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefreshQuotes}
          disabled={quotesLoading}
          className="inline-flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-zinc-500 disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${quotesLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {marketStatus && !marketStatus.anyRegularOpen && (
        <div
          role="status"
          className={`flex flex-wrap items-start justify-between gap-2 rounded-lg border px-4 py-3 text-xs ${
            marketStatus.anyOpen
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Clock className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-semibold text-white">
                {marketStatus.label} — Showing last official close
              </div>
              <div className="text-[11px] opacity-90">{marketStatus.detail}</div>
            </div>
          </div>
          {marketStatus.nextOpenText && (
            <div className="font-mono text-[11px] opacity-90 sm:whitespace-nowrap">
              {marketStatus.nextOpenText}
            </div>
          )}
        </div>
      )}

      {/* Filters: Buy Now vs All, Market, Target Timeframe, Target Upside %, Risk, Max € */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {/* Buy Now vs All */}
            <div className="inline-flex items-center rounded-md border border-zinc-800 bg-[#111113] p-0.5">
              <button
                type="button"
                onClick={() => setSetupMode('buy_now')}
                className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  setupMode === 'buy_now' ? 'bg-emerald-500 text-black font-semibold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {allMarketsClosed ? 'Next Open' : 'Buy Now'}
              </button>
              <button
                type="button"
                onClick={() => setSetupMode('all')}
                className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  setupMode === 'all' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                All
              </button>
            </div>

            {/* Market */}
            <div className="inline-flex items-center rounded-md border border-zinc-800 bg-[#111113] p-0.5">
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'US', label: `US (${counts.us})` },
                  { id: 'EU', label: `EU (${counts.eu})` },
                  { id: 'watch', label: `Saved (${watchlist.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRegionFilter(tab.id)}
                  className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    regionFilter === tab.id ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Timeframe range: minutes to days */}
            <div
              className={`inline-flex items-center rounded-md border border-zinc-800 bg-[#111113] p-0.5 overflow-x-auto ${
                allMarketsClosed && isIntradayTf ? 'opacity-70' : ''
              }`}
              title={
                allMarketsClosed
                  ? 'Markets are closed — live intraday targets appear once trading opens'
                  : 'Select target timeframe'
              }
            >
              {TIMEFRAME_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTimeframe(opt.key)}
                  className={`rounded px-2.5 py-1.5 text-xs font-mono font-medium transition-colors whitespace-nowrap ${
                    timeframe === opt.key ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleCustomLookup} className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticker..."
              aria-label="Search ticker symbol"
              className="w-full rounded-md border border-zinc-800 bg-[#111113] pl-9 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
            />
          </form>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Custom target upside % input */}
          <label className="inline-flex items-center gap-2 rounded-md border border-zinc-800 bg-[#111113] px-2.5 py-1 text-xs text-zinc-400">
            <span className="whitespace-nowrap">{allMarketsClosed ? 'At Open %' : 'Target %'}</span>
            <input
              type="number"
              min={0}
              max={500}
              step="any"
              value={minPctInput}
              onChange={(e) => setMinPctInput(e.target.value)}
              placeholder={allMarketsClosed ? 'Any' : 'Any %'}
              aria-label="Minimum estimated upside percentage"
              className="w-16 bg-transparent font-mono text-xs text-white placeholder:text-zinc-500 focus:outline-none"
            />
          </label>

          {/* Risk filter */}
          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as RiskFilter)}
            aria-label="Filter by risk"
            className="rounded-md border border-zinc-800 bg-[#111113] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-zinc-400 focus:outline-none"
          >
            <option value="all">All Risk</option>
            <option value="Moderate">Moderate</option>
            <option value="High">High</option>
            <option value="Extreme">Extreme</option>
          </select>

          {/* Max € */}
          <label className="inline-flex items-center gap-2 rounded-md border border-zinc-800 bg-[#111113] px-3 py-1.5 text-xs text-zinc-300">
            <span className="whitespace-nowrap">Max €{maxPriceEur}</span>
            <input
              type="range"
              min={2}
              max={20}
              step={1}
              value={maxPriceEur}
              onChange={(e) => onMaxPriceEurChange(Number(e.target.value))}
              className="w-20 accent-white"
            />
          </label>

          {hasExtraFilters && (
            <button
              type="button"
              onClick={() => {
                setRiskFilter('all');
                setMinPctInput('');
                setSetupMode('buy_now');
              }}
              className="text-xs text-zinc-400 hover:text-white underline underline-offset-2 px-1"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Setup Scanner Table */}
      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#111113]">
        <table className="w-full min-w-[700px] border-collapse text-left">
          <thead>
            <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
              <th className="py-3.5 pl-4 pr-2 w-10" aria-label="Save stock" />
              <th className="py-3.5 px-3">Stock &amp; Entry Setup</th>
              <th className="py-3.5 px-3">Market</th>
              <th className="py-3.5 px-3 text-right">
                <SortHeader
                  label={allMarketsClosed ? 'Last Close' : 'Price Now'}
                  active={sortKey === 'priceEur'}
                  desc={sortDesc}
                  onClick={() => handleSort('priceEur')}
                />
              </th>
              <th className="py-3.5 px-3 text-right">
                <SortHeader
                  label="Risk"
                  active={sortKey === 'risk'}
                  desc={sortDesc}
                  onClick={() => handleSort('risk')}
                />
              </th>
              <th className="py-3.5 px-3 text-right">
                {allMarketsClosed ? (
                  <span className="text-zinc-400">Live Status</span>
                ) : (
                  <SortHeader
                    label={`Est. Upside (${tfMeta.shortLabel})`}
                    active={sortKey === 'upside'}
                    desc={sortDesc}
                    onClick={() => handleSort('upside')}
                  />
                )}
              </th>
              <th className="py-3.5 pl-3 pr-4 text-right">
                <SortHeader
                  label={allMarketsClosed ? 'Last Close Score' : 'Setup Score'}
                  active={sortKey === 'score'}
                  desc={sortDesc}
                  onClick={() => handleSort('score')}
                />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-sm">
            {quotesLoading && rows.length === 0 ? (
              Array.from({ length: 10 }).map((_, idx) => (
                <tr key={idx} className="h-14 animate-pulse">
                  <td colSpan={7} className="px-4">
                    <div className="h-4 w-full rounded bg-zinc-800/60" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-sm text-zinc-400 space-y-2">
                  <div>
                    {allMarketsClosed
                      ? parsedMinPct > 0
                        ? `No ${regionFilter === 'EU' ? 'EU ' : regionFilter === 'US' ? 'US ' : ''}watchlist setups show ${parsedMinPct}%+ potential from last close.`
                        : `No ${regionFilter === 'EU' ? 'EU ' : regionFilter === 'US' ? 'US ' : ''}watchlist setups match these filters.`
                      : parsedMinPct > 0
                      ? `No early-entry ${regionFilter === 'EU' ? 'EU ' : regionFilter === 'US' ? 'US ' : ''}setups have ${parsedMinPct}%+ estimated upside room in ${tfMeta.longLabel} right now.`
                      : `No early-entry ${regionFilter === 'EU' ? 'EU ' : regionFilter === 'US' ? 'US ' : ''}setups match these filters right now.`}
                  </div>
                  <div className="text-xs text-zinc-500">
                    {allMarketsClosed
                      ? 'Markets are closed right now — live intraday targets return once trading opens.'
                      : 'Try a longer timeframe (like 1d or 2d), a lower Target %, or switch to All.'}
                  </div>
                  {hasExtraFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setRiskFilter('all');
                        setMinPctInput('');
                        setSetupMode('buy_now');
                      }}
                      className="mt-1 inline-flex items-center rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:border-zinc-500 transition-colors"
                    >
                      Clear filters
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              rows.map(({ q, setup }) => {
                const isWatched = watchSet.has(q.symbol);
                const todayUp = q.changePct >= 0;
                const stockOpen = isQuoteMarketOpen(q, marketStatus);
                const riskColor =
                  q.riskRating === 'Extreme'
                    ? 'text-red-400 font-semibold'
                    : q.riskRating === 'High'
                    ? 'text-amber-400 font-medium'
                    : 'text-emerald-400 font-medium';
                const stageBadgeClass =
                  setup.entryTag === 'At Dip'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : setup.entryTag === 'Early'
                    ? 'bg-sky-500/20 text-sky-300'
                    : setup.entryTag === 'Building'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-zinc-800 text-zinc-400';

                return (
                  <tr
                    key={q.symbol}
                    onClick={() => onSelectSymbol(q.symbol)}
                    className="cursor-pointer transition-colors hover:bg-zinc-800/50"
                  >
                    <td
                      className="py-3.5 pl-4 pr-2 align-middle"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatch(q.symbol);
                      }}
                    >
                      <button
                        type="button"
                        aria-label={isWatched ? `Remove ${q.symbol}` : `Save ${q.symbol}`}
                        className="p-1 text-zinc-500 hover:text-white transition-colors"
                      >
                        <Star className={`h-3.5 w-3.5 ${isWatched ? 'fill-white text-white' : ''}`} />
                      </button>
                    </td>

                    {/* Stock */}
                    <td className="py-3.5 px-3 max-w-[320px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-white">{q.symbol}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${stageBadgeClass}`}>
                          {setup.entryTag}
                        </span>
                        <span className="truncate text-xs text-zinc-400 max-w-[160px]">{q.name}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] truncate text-zinc-400">
                        <span
                          className={`shrink-0 font-medium ${
                            setup.entryTag === 'Extended'
                              ? 'text-amber-300'
                              : q.newsSentiment === 'Bullish'
                              ? 'text-emerald-400'
                              : q.newsSentiment === 'Bearish'
                              ? 'text-red-400'
                              : 'text-zinc-300'
                          }`}
                        >
                          {setup.reasonShort}
                        </span>
                        {q.topHeadline && (() => {
                          const safeUrl = safeExternalUrl(q.topHeadlineUrl);
                          return safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 truncate text-zinc-500 hover:text-white hover:underline"
                            >
                              <span className="truncate">· {q.topHeadline}</span>
                              <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                            </a>
                          ) : (
                            <span className="truncate text-zinc-500">· {q.topHeadline}</span>
                          );
                        })()}
                      </div>
                    </td>

                    {/* Market */}
                    <td className="py-3.5 px-3 font-mono text-xs font-semibold text-zinc-200 whitespace-nowrap">
                      {q.region === 'EU' ? 'EU' : 'US'}
                    </td>

                    {/* Price Now / Last Close */}
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-white">{formatEur(q.priceEur)}</div>
                      <div className={`text-[11px] ${todayUp ? 'text-emerald-400' : 'text-red-400'}`}>
                        {todayUp ? '+' : ''}
                        {q.changePct.toFixed(2)}% {stockOpen ? 'today' : 'last close'}
                      </div>
                    </td>

                    {/* Risk */}
                    <td className={`py-3.5 px-3 text-right text-xs whitespace-nowrap ${riskColor}`}>
                      {q.riskRating}
                    </td>

                    {/* Estimated Remaining Upside (ONLY while stock's exchange is OPEN) */}
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {!stockOpen ? (
                        <>
                          <div className="text-xs font-sans font-medium text-zinc-400">
                            Closed
                          </div>
                          <div className="text-[10px] font-mono text-zinc-500">
                            {getNextVilniusOpenLabel(q)}
                          </div>
                        </>
                      ) : setup.upsidePct > 0 ? (
                        <>
                          <div
                            className={`font-bold ${
                              setup.upsidePct >= 5 ? 'text-emerald-400' : 'text-zinc-100'
                            }`}
                          >
                            +{setup.upsidePct.toFixed(1)}%
                          </div>
                          <div className="text-[11px] font-sans text-zinc-400">
                            to {formatEur(setup.targetEur)}
                          </div>
                        </>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>

                    {/* Buy Setup Score */}
                    <td className="py-3.5 pl-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div
                        className={`text-xs font-bold ${
                          setup.buyScore >= 70
                            ? 'text-emerald-400'
                            : setup.buyScore >= 50
                            ? 'text-sky-300'
                            : 'text-zinc-400'
                        }`}
                      >
                        {setup.buyScore}/100
                      </div>
                      <div className="text-[10px] font-sans text-zinc-500">
                        {stockOpen ? tfMeta.shortLabel : 'At close'}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SortHeader({
  label,
  active,
  desc,
  onClick,
}: {
  label: string;
  active: boolean;
  desc: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 hover:text-white transition-colors ${
        active ? 'text-white' : 'text-zinc-400'
      }`}
    >
      <span>{label}</span>
      {active && (desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
    </button>
  );
}
