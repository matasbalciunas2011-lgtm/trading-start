import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, RefreshCw, Search, Star } from 'lucide-react';
import { formatEur } from '../lib/indicators';
import { safeExternalUrl } from '../lib/pinAuth';
import type { StockQuote, TimeframeKey } from '../types';

interface ScannerViewProps {
  quotes: StockQuote[];
  quotesLoading: boolean;
  lastUpdatedAt: number | null;
  maxPriceEur: number;
  onMaxPriceEurChange: (val: number) => void;
  onRefreshQuotes: () => void;
  onSelectSymbol: (symbol: string) => void;
  watchlist: string[];
  onToggleWatch: (symbol: string) => void;
}

type SortKey = 'move' | 'priceEur' | 'risk';
type RegionFilter = 'all' | 'US' | 'EU' | 'watch';
type RiskFilter = 'all' | 'Moderate' | 'High' | 'Extreme';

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
  // Backward-compatible fallback while initial 15m candles load
  if (tf === '2h' && q.avg2hMovePct !== null) {
    return { avgPct: q.avg2hMovePct, maxPct: q.max2hMovePct ?? q.avg2hMovePct };
  }
  if (tf === '2d' && q.avg2dMovePct !== null) {
    return { avgPct: q.avg2dMovePct, maxPct: q.max2dMovePct ?? q.avg2dMovePct };
  }
  return null;
}

export function ScannerView({
  quotes,
  quotesLoading,
  lastUpdatedAt,
  maxPriceEur,
  onMaxPriceEurChange,
  onRefreshQuotes,
  onSelectSymbol,
  watchlist,
  onToggleWatch,
}: ScannerViewProps) {
  const [timeframe, setTimeframe] = useState<TimeframeKey>('2h');
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [minPctInput, setMinPctInput] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('move');
  const [sortDesc, setSortDesc] = useState(true);

  const watchSet = useMemo(() => new Set(watchlist), [watchlist]);
  const tfMeta = TIMEFRAME_OPTIONS.find((t) => t.key === timeframe) ?? TIMEFRAME_OPTIONS[3];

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
      const move = getMoveStat(q, timeframe);
      return { q, move };
    });

    const filtered = mapped.filter(({ q, move }) => {
      if (q.priceEur > maxPriceEur) return false;
      if (regionFilter === 'US' && q.region !== 'US') return false;
      if (regionFilter === 'EU' && q.region !== 'EU') return false;
      if (regionFilter === 'watch' && !watchSet.has(q.symbol)) return false;
      if (riskFilter !== 'all' && q.riskRating !== riskFilter) return false;
      if (parsedMinPct > 0) {
        if (!move || move.avgPct < parsedMinPct) return false;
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
      if (sortKey === 'move') {
        av = a.move?.avgPct ?? -1;
        bv = b.move?.avgPct ?? -1;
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

  const hasExtraFilters = riskFilter !== 'all' || parsedMinPct > 0;

  return (
    <div className="mx-auto max-w-[1120px] space-y-5 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Stocks Under €{maxPriceEur}
          </h1>
          <div className="text-xs text-zinc-400 font-mono tabular-nums">
            {rows.length} {rows.length === 1 ? 'stock' : 'stocks'} · {tfMeta.longLabel} real move range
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

      {/* Filters: Market, Timeframe (minutes to days), Custom Min %, Risk, Max € */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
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
            <div className="inline-flex items-center rounded-md border border-zinc-800 bg-[#111113] p-0.5 overflow-x-auto">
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
          {/* Custom ANY % input */}
          <label className="inline-flex items-center gap-2 rounded-md border border-zinc-800 bg-[#111113] px-2.5 py-1 text-xs text-zinc-400">
            <span className="whitespace-nowrap">Min %</span>
            <input
              type="number"
              min={0}
              max={500}
              step="any"
              value={minPctInput}
              onChange={(e) => setMinPctInput(e.target.value)}
              placeholder="Any %"
              aria-label="Minimum move percentage"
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
              }}
              className="text-xs text-zinc-400 hover:text-white underline underline-offset-2 px-1"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Simple 6-Column Table */}
      <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#111113]">
        <table className="w-full min-w-[680px] border-collapse text-left">
          <thead>
            <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
              <th className="py-3.5 pl-4 pr-2 w-10" aria-label="Save stock" />
              <th className="py-3.5 px-3">Stock</th>
              <th className="py-3.5 px-3">Market</th>
              <th className="py-3.5 px-3 text-right">
                <SortHeader
                  label="Price Now"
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
                <SortHeader
                  label="Expected Move"
                  active={sortKey === 'move'}
                  desc={sortDesc}
                  onClick={() => handleSort('move')}
                />
              </th>
              <th className="py-3.5 pl-3 pr-4 text-right">Timeframe</th>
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
                    {parsedMinPct > 0
                      ? `No ${regionFilter === 'EU' ? 'EU ' : regionFilter === 'US' ? 'US ' : ''}stocks actually moved ${parsedMinPct}%+ on average in ${tfMeta.longLabel} recently.`
                      : `No ${regionFilter === 'EU' ? 'EU ' : regionFilter === 'US' ? 'US ' : ''}stocks match these filters right now.`}
                  </div>
                  {parsedMinPct > 0 && (
                    <div className="text-xs text-zinc-500">
                      Try a longer timeframe (like 1d or 2d) or enter a lower Min %.
                    </div>
                  )}
                  {hasExtraFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setRiskFilter('all');
                        setMinPctInput('');
                      }}
                      className="mt-1 inline-flex items-center rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:border-zinc-500 transition-colors"
                    >
                      Clear filters
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              rows.map(({ q, move }) => {
                const isWatched = watchSet.has(q.symbol);
                const todayUp = q.changePct >= 0;
                const riskColor =
                  q.riskRating === 'Extreme'
                    ? 'text-red-400 font-semibold'
                    : q.riskRating === 'High'
                    ? 'text-amber-400 font-medium'
                    : 'text-emerald-400 font-medium';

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
                    <td className="py-3.5 px-3 max-w-[300px]">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-sm font-bold text-white">{q.symbol}</span>
                        <span className="truncate text-xs text-zinc-400">{q.name}</span>
                      </div>
                      {q.topHeadline && (
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] truncate">
                          <span
                            className={`shrink-0 font-medium ${
                              q.newsSentiment === 'Bullish'
                                ? 'text-emerald-400'
                                : q.newsSentiment === 'Bearish'
                                ? 'text-red-400'
                                : 'text-zinc-400'
                            }`}
                          >
                            {q.driverLabel || 'News'}:
                          </span>
                          {(() => {
                            const safeUrl = safeExternalUrl(q.topHeadlineUrl);
                            return safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 truncate text-zinc-400 hover:text-white hover:underline"
                              >
                                <span className="truncate">{q.topHeadline}</span>
                                <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                              </a>
                            ) : (
                              <span className="truncate text-zinc-400">{q.topHeadline}</span>
                            );
                          })()}
                        </div>
                      )}
                    </td>

                    {/* Market */}
                    <td className="py-3.5 px-3 font-mono text-xs font-semibold text-zinc-200 whitespace-nowrap">
                      {q.region === 'EU' ? 'EU' : 'US'}
                    </td>

                    {/* Price Now */}
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-white">{formatEur(q.priceEur)}</div>
                      <div className={`text-[11px] ${todayUp ? 'text-emerald-400' : 'text-red-400'}`}>
                        {todayUp ? '+' : ''}
                        {q.changePct.toFixed(2)}% today
                      </div>
                    </td>

                    {/* Risk */}
                    <td className={`py-3.5 px-3 text-right text-xs whitespace-nowrap ${riskColor}`}>
                      {q.riskRating}
                    </td>

                    {/* Expected Move (Real Measured Swing) */}
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {move ? (
                        <>
                          <div
                            className={`font-bold ${
                              move.avgPct >= 10 ? 'text-emerald-400' : 'text-zinc-100'
                            }`}
                          >
                            ±{move.avgPct.toFixed(1)}%
                          </div>
                          <div className="text-[11px] font-sans text-zinc-400">
                            max {move.maxPct.toFixed(1)}%
                          </div>
                        </>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>

                    {/* Timeframe */}
                    <td className="py-3.5 pl-3 pr-4 text-right font-mono text-xs text-zinc-300 whitespace-nowrap">
                      {tfMeta.longLabel}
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
