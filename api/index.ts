import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

interface UniverseEntry {
  symbol: string;
  sector: string;
  t212Status: 'Likely Invest' | 'Check T212' | 'CFD / Invest';
  fallbackName: string;
  baseRisk: 'Moderate' | 'High' | 'Extreme';
  riskNote: string;
}

const SCANNER_UNIVERSE: UniverseEntry[] = [
  { symbol: 'SOUN', sector: 'AI Voice', t212Status: 'Likely Invest', fallbackName: 'SoundHound AI', baseRisk: 'Extreme', riskNote: 'High short interest & news-driven intraday swings.' },
  { symbol: 'BBAI', sector: 'Defense AI', t212Status: 'Likely Invest', fallbackName: 'BigBear.ai', baseRisk: 'Extreme', riskNote: 'Low share price with sharp pre-market reversals.' },
  { symbol: 'PLUG', sector: 'Hydrogen', t212Status: 'Likely Invest', fallbackName: 'Plug Power', baseRisk: 'High', riskNote: 'Dilution history and heavy retail momentum swings.' },
  { symbol: 'NIO', sector: 'EV', t212Status: 'CFD / Invest', fallbackName: 'NIO Inc.', baseRisk: 'High', riskNote: 'Sensitive to China macro headlines & delivery reports.' },
  { symbol: 'RIVN', sector: 'EV', t212Status: 'CFD / Invest', fallbackName: 'Rivian Automotive', baseRisk: 'High', riskNote: 'Earnings & margin updates trigger wide gaps.' },
  { symbol: 'LCID', sector: 'EV', t212Status: 'Likely Invest', fallbackName: 'Lucid Group', baseRisk: 'High', riskNote: 'Elevated short float with sudden squeeze bursts.' },
  { symbol: 'ACHR', sector: 'eVTOL', t212Status: 'Likely Invest', fallbackName: 'Archer Aviation', baseRisk: 'High', riskNote: 'Pre-revenue aviation contracts drive sharp gaps.' },
  { symbol: 'JOBY', sector: 'eVTOL', t212Status: 'Likely Invest', fallbackName: 'Joby Aviation', baseRisk: 'High', riskNote: 'FAA certification news creates abrupt volatility.' },
  { symbol: 'LUNR', sector: 'Space', t212Status: 'Likely Invest', fallbackName: 'Intuitive Machines', baseRisk: 'Extreme', riskNote: 'NASA contract headlines cause double-digit moves.' },
  { symbol: 'CLOV', sector: 'HealthTech', t212Status: 'Likely Invest', fallbackName: 'Clover Health', baseRisk: 'High', riskNote: 'Frequent retail chat room focus with sudden fades.' },
  { symbol: 'OPEN', sector: 'PropTech', t212Status: 'Likely Invest', fallbackName: 'Opendoor Technologies', baseRisk: 'High', riskNote: 'Rate-sensitive swings on housing macro releases.' },
  { symbol: 'GRAB', sector: 'Tech', t212Status: 'Likely Invest', fallbackName: 'Grab Holdings', baseRisk: 'Moderate', riskNote: 'Liquid Asia super-app with cleaner intraday spreads.' },
  { symbol: 'SOFI', sector: 'FinTech', t212Status: 'CFD / Invest', fallbackName: 'SoFi Technologies', baseRisk: 'Moderate', riskNote: 'Very high liquidity and tight Trading 212 spreads.' },
  { symbol: 'MARA', sector: 'Crypto Mining', t212Status: 'CFD / Invest', fallbackName: 'MARA Holdings', baseRisk: 'Extreme', riskNote: 'Amplifies Bitcoin moves 2x–3x intraday.' },
  { symbol: 'RIOT', sector: 'Crypto Mining', t212Status: 'Likely Invest', fallbackName: 'Riot Platforms', baseRisk: 'Extreme', riskNote: 'Tracks crypto futures heavily in pre-market.' },
  { symbol: 'CLSK', sector: 'Crypto Mining', t212Status: 'Likely Invest', fallbackName: 'CleanSpark', baseRisk: 'Extreme', riskNote: 'High beta crypto miner with sharp breakout wicks.' },
  { symbol: 'CIFR', sector: 'Crypto Mining', t212Status: 'Likely Invest', fallbackName: 'Cipher Mining', baseRisk: 'Extreme', riskNote: 'Low float swings around hash-rate announcements.' },
  { symbol: 'WULF', sector: 'Crypto / HPC', t212Status: 'Likely Invest', fallbackName: 'TeraWulf', baseRisk: 'Extreme', riskNote: 'AI data-center leasing rumors cause rapid gaps.' },
  { symbol: 'IREN', sector: 'Crypto / HPC', t212Status: 'Likely Invest', fallbackName: 'IREN Limited', baseRisk: 'Extreme', riskNote: 'Momentum leader in BTC + HPC crossover rallies.' },
  { symbol: 'QS', sector: 'Batteries', t212Status: 'Likely Invest', fallbackName: 'QuantumScape', baseRisk: 'High', riskNote: 'R&D milestone news sparks steep short squeezes.' },
  { symbol: 'CHPT', sector: 'EV Charging', t212Status: 'Likely Invest', fallbackName: 'ChargePoint', baseRisk: 'Extreme', riskNote: 'Low-priced turnaround play with dilution risk.' },
  { symbol: 'EVGO', sector: 'EV Charging', t212Status: 'Likely Invest', fallbackName: 'EVgo Inc.', baseRisk: 'High', riskNote: 'High short interest around federal funding news.' },
  { symbol: 'FCEL', sector: 'Fuel Cell', t212Status: 'Likely Invest', fallbackName: 'FuelCell Energy', baseRisk: 'Extreme', riskNote: 'Wide swings and reverse-split risk; tight stops.' },
  { symbol: 'NVAX', sector: 'Biotech', t212Status: 'Likely Invest', fallbackName: 'Novavax', baseRisk: 'Extreme', riskNote: 'Binary clinical/regulatory headlines move fast.' },
  { symbol: 'IOVA', sector: 'Biotech', t212Status: 'Likely Invest', fallbackName: 'Iovance Biotherapeutics', baseRisk: 'High', riskNote: 'Oncology sales updates drive strong trend days.' },
  { symbol: 'TLRY', sector: 'Cannabis', t212Status: 'Likely Invest', fallbackName: 'Tilray Brands', baseRisk: 'Extreme', riskNote: 'Policy chatter fuels rapid fade-and-pop cycles.' },
  { symbol: 'AMC', sector: 'Entertainment', t212Status: 'CFD / Invest', fallbackName: 'AMC Entertainment', baseRisk: 'Extreme', riskNote: 'Social-media driven spikes with equity offering risk.' },
  { symbol: 'AAL', sector: 'Airlines', t212Status: 'CFD / Invest', fallbackName: 'American Airlines', baseRisk: 'Moderate', riskNote: 'Fuel prices & travel guidance drive steady swings.' },
  { symbol: 'SNAP', sector: 'Social Media', t212Status: 'CFD / Invest', fallbackName: 'Snap Inc.', baseRisk: 'High', riskNote: 'Large earnings gaps with liquid options flow.' },
  { symbol: 'NOK', sector: 'Telecom', t212Status: 'CFD / Invest', fallbackName: 'Nokia', baseRisk: 'Moderate', riskNote: 'Lower volatility EU/US dual-listed bellwether.' },
  { symbol: 'WBD', sector: 'Media', t212Status: 'CFD / Invest', fallbackName: 'Warner Bros. Discovery', baseRisk: 'Moderate', riskNote: 'Streaming & M&A headlines create clean range breaks.' },
  { symbol: 'RUN', sector: 'Solar', t212Status: 'Likely Invest', fallbackName: 'Sunrun', baseRisk: 'High', riskNote: 'Highly reactive to Treasury yield & policy news.' },
  { symbol: 'RXRX', sector: 'AI Biotech', t212Status: 'Likely Invest', fallbackName: 'Recursion Pharma', baseRisk: 'High', riskNote: 'Partnership headlines trigger multi-day runs.' },
  { symbol: 'BB', sector: 'Cybersecurity', t212Status: 'Likely Invest', fallbackName: 'BlackBerry', baseRisk: 'High', riskNote: 'Legacy momentum ticker with periodic volume spikes.' },
  // Liquid European & UK stocks under €20 (Trading 212 regulars)
  { symbol: 'TUI1.DE', sector: 'Travel', t212Status: 'Likely Invest', fallbackName: 'TUI AG', baseRisk: 'High', riskNote: 'European travel swings on booking & fuel updates.' },
  { symbol: 'LHA.DE', sector: 'Airlines', t212Status: 'Likely Invest', fallbackName: 'Lufthansa', baseRisk: 'Moderate', riskNote: 'German carrier sensitive to EU travel & oil prices.' },
  { symbol: 'ORA.PA', sector: 'Telecom', t212Status: 'Likely Invest', fallbackName: 'Orange S.A.', baseRisk: 'Moderate', riskNote: 'French telecom stock with steady intraday liquidity.' },
  { symbol: 'ISP.MI', sector: 'Banking', t212Status: 'Likely Invest', fallbackName: 'Intesa Sanpaolo', baseRisk: 'Moderate', riskNote: 'Liquid Italian bank reacting to ECB rate moves.' },
  { symbol: 'SAN.MC', sector: 'Banking', t212Status: 'Likely Invest', fallbackName: 'Banco Santander', baseRisk: 'Moderate', riskNote: 'Large Spanish bank with high daily European volume.' },
  { symbol: 'TEF.MC', sector: 'Telecom', t212Status: 'Likely Invest', fallbackName: 'Telefónica', baseRisk: 'Moderate', riskNote: 'Lower-priced Spanish telecom traded on Madrid exchange.' },
  { symbol: 'NOKIA.HE', sector: 'Telecom', t212Status: 'Likely Invest', fallbackName: 'Nokia Oyj', baseRisk: 'Moderate', riskNote: 'Finnish 5G network leader; dual-listed EU/US.' },
  { symbol: 'STLAM.MI', sector: 'Automotive', t212Status: 'Likely Invest', fallbackName: 'Stellantis', baseRisk: 'High', riskNote: 'European automaker moving on EV & sales updates.' },
  { symbol: 'LLOY.L', sector: 'Banking', t212Status: 'Likely Invest', fallbackName: 'Lloyds Banking', baseRisk: 'Moderate', riskNote: 'UK retail bank quoted in GBp on London Stock Exchange.' },
  { symbol: 'VOD.L', sector: 'Telecom', t212Status: 'Likely Invest', fallbackName: 'Vodafone Group', baseRisk: 'Moderate', riskNote: 'UK telecom giant with tight spreads in GBp.' },
  { symbol: 'BARC.L', sector: 'Banking', t212Status: 'Likely Invest', fallbackName: 'Barclays', baseRisk: 'Moderate', riskNote: 'Liquid UK bank sensitive to rate & earnings headlines.' },
  { symbol: 'RR.L', sector: 'Aerospace', t212Status: 'Likely Invest', fallbackName: 'Rolls-Royce', baseRisk: 'High', riskNote: 'Popular UK defense & aviation momentum name.' },
  { symbol: 'IAG.L', sector: 'Airlines', t212Status: 'Likely Invest', fallbackName: 'IAG (British Airways)', baseRisk: 'Moderate', riskNote: 'European airline group sensitive to fuel & travel news.' },
  { symbol: 'EZJ.L', sector: 'Airlines', t212Status: 'Likely Invest', fallbackName: 'easyJet', baseRisk: 'Moderate', riskNote: 'UK/EU budget airline with active intraday swings.' },
  { symbol: 'BP.L', sector: 'Energy', t212Status: 'Likely Invest', fallbackName: 'BP plc', baseRisk: 'Moderate', riskNote: 'Major European energy stock tracking crude oil.' },
  { symbol: 'BT-A.L', sector: 'Telecom', t212Status: 'Likely Invest', fallbackName: 'BT Group', baseRisk: 'Moderate', riskNote: 'UK telecom operator with active London liquidity.' },
];

const UNIVERSE_MAP = new Map<string, UniverseEntry>();
for (const entry of SCANNER_UNIVERSE) {
  UNIVERSE_MAP.set(entry.symbol, entry);
}

interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface StockQuoteServer {
  symbol: string;
  name: string;
  exchange: string;
  region: 'EU' | 'US';
  sector: string;
  currency: string;
  priceNative: number;
  priceEur: number;
  prevCloseEur: number;
  changeEur: number;
  changePct: number;
  prePostPriceEur: number | null;
  prePostChangePct: number | null;
  dayHighEur: number;
  dayLowEur: number;
  volume: number;
  avgVolume: number;
  relVolume: number;
  marketCapEur: number | null;
  marketState: 'PRE' | 'REGULAR' | 'POST' | 'CLOSED' | 'UNKNOWN';
  t212Status: 'Likely Invest' | 'Check T212' | 'CFD / Invest';
  riskRating: 'Moderate' | 'High' | 'Extreme';
  riskNote: string;
  anomalyTags: string[];
  momentumScore: number;
  setupScore: number;
  stage: 'At Dip' | 'Early' | 'Building' | 'Extended';
  newsSentiment: 'Bullish' | 'Bearish' | 'Neutral';
  newsScore: number;
  newsCount: number;
  socialMentions: number;
  topHeadline: string | null;
  topHeadlineUrl: string | null;
  driverLabel: string | null;
  newsPublisher: string | null;
  high52wEur: number | null;
  low52wEur: number | null;
  upside52wPct: number | null;
  analystTargetEur: number | null;
  analystTargetLowEur: number | null;
  analystTargetHighEur: number | null;
  analystUpsidePct: number | null;
  analystCount: number;
  analystRating: string | null;
  high5dEur: number | null;
  low5dEur: number | null;
  upside5dPct: number | null;
  avg2dMovePct: number | null;
  max2dMovePct: number | null;
  avg2hMovePct: number | null;
  max2hMovePct: number | null;
  upsideDayHighPct: number | null;
  timeframeStats: Partial<
    Record<'15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '2d', { avgPct: number; maxPct: number }>
  > | null;
  plan: {
    entryEur: number;
    buyDipEur: number;
    sellHighEur: number;
    stopLossEur: number;
    target1Eur: number;
    target2Eur: number;
    spreadEur: number;
    spreadPct: number;
    distanceToDipPct: number;
    nearDip: boolean;
    nearHigh: boolean;
    riskPct: number;
    reward1Pct: number;
    reward2Pct: number;
    riskRewardRatio: number;
  };
  updatedAt: number;
  dataSource: 'live_yahoo';
}

interface MarketSessionSummaryServer {
  anyOpen: boolean;
  anyRegularOpen: boolean;
  usState: StockQuoteServer['marketState'];
  euState: StockQuoteServer['marketState'];
  ukState: StockQuoteServer['marketState'];
  label: string;
  detail: string;
  nextOpenText: string;
  checkedAtMs: number;
}

function getTzDateParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  dayNum: number;
  weekday: string;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const rawHour = Number(get('hour'));
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    dayNum: Number(get('day')),
    weekday: get('weekday') || 'Sat',
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(get('minute')),
  };
}

function getTzClock(now: Date, timeZone: string): { day: string; mins: number; isWeekend: boolean } {
  const p = getTzDateParts(now, timeZone);
  return { day: p.weekday, mins: p.hour * 60 + p.minute, isWeekend: p.weekday === 'Sat' || p.weekday === 'Sun' };
}

function getNextExchangeOpenDate(now: Date, timeZone: string, openHour: number, openMinute: number): Date {
  const base = getTzDateParts(now, timeZone);
  for (let offset = 0; offset <= 4; offset++) {
    const calendarRef = new Date(Date.UTC(base.year, base.month - 1, base.dayNum + offset, 12, 0, 0));
    const local = getTzDateParts(calendarRef, timeZone);
    if (local.weekday === 'Sat' || local.weekday === 'Sun') continue;

    const guessUtc = Date.UTC(local.year, local.month - 1, local.dayNum, openHour, openMinute, 0);
    const atGuess = getTzDateParts(new Date(guessUtc), timeZone);
    const guessAsUtc = Date.UTC(atGuess.year, atGuess.month - 1, atGuess.dayNum, atGuess.hour, atGuess.minute, 0);
    let targetUtc = guessUtc - (guessAsUtc - guessUtc);
    const atPass2 = getTzDateParts(new Date(targetUtc), timeZone);
    const pass2AsUtc = Date.UTC(atPass2.year, atPass2.month - 1, atPass2.dayNum, atPass2.hour, atPass2.minute, 0);
    targetUtc = targetUtc - (pass2AsUtc - guessUtc);

    if (targetUtc > now.getTime()) {
      return new Date(targetUtc);
    }
  }
  return new Date(now.getTime() + 86_400_000);
}

function formatVilniusOpen(target: Date, now: Date): string {
  const nowV = getTzDateParts(now, 'Europe/Vilnius');
  const tgtV = getTzDateParts(target, 'Europe/Vilnius');
  const timeStr = `${String(tgtV.hour).padStart(2, '0')}:${String(tgtV.minute).padStart(2, '0')}`;
  const isSameDay =
    nowV.year === tgtV.year && nowV.month === tgtV.month && nowV.dayNum === tgtV.dayNum;
  return isSameDay ? timeStr : `${tgtV.weekday} ${timeStr}`;
}

function computeMarketStatus(quotesList: StockQuoteServer[] = []): MarketSessionSummaryServer {
  const now = new Date();
  const checkedAtMs = now.getTime();
  const ny = getTzClock(now, 'America/New_York');
  const berlin = getTzClock(now, 'Europe/Berlin');
  const london = getTzClock(now, 'Europe/London');

  let usState: StockQuoteServer['marketState'] = 'CLOSED';
  if (!ny.isWeekend) {
    if (ny.mins >= 570 && ny.mins < 960) usState = 'REGULAR';
    else if (ny.mins >= 240 && ny.mins < 570) usState = 'PRE';
    else if (ny.mins >= 960 && ny.mins < 1200) usState = 'POST';
  }

  let euState: StockQuoteServer['marketState'] = 'CLOSED';
  if (!berlin.isWeekend && berlin.mins >= 540 && berlin.mins < 1050) {
    euState = 'REGULAR';
  }

  let ukState: StockQuoteServer['marketState'] = 'CLOSED';
  if (!london.isWeekend && london.mins >= 480 && london.mins < 990) {
    ukState = 'REGULAR';
  }

  // Respect live holiday/halt CLOSED signals if all quotes for a region report CLOSED
  if (quotesList.length > 0) {
    const usQuotes = quotesList.filter((q) => q.region === 'US' && q.marketState !== 'UNKNOWN');
    const euQuotes = quotesList.filter(
      (q) => q.region === 'EU' && !q.symbol.endsWith('.L') && q.marketState !== 'UNKNOWN'
    );
    const ukQuotes = quotesList.filter(
      (q) => q.symbol.endsWith('.L') && q.marketState !== 'UNKNOWN'
    );
    if (usQuotes.length >= 2 && usQuotes.every((q) => q.marketState === 'CLOSED')) usState = 'CLOSED';
    if (euQuotes.length >= 2 && euQuotes.every((q) => q.marketState === 'CLOSED')) euState = 'CLOSED';
    if (ukQuotes.length >= 2 && ukQuotes.every((q) => q.marketState === 'CLOSED')) ukState = 'CLOSED';
  }

  const anyRegularOpen = usState === 'REGULAR' || euState === 'REGULAR' || ukState === 'REGULAR';
  const anyOpen = anyRegularOpen || usState === 'PRE' || usState === 'POST';

  const openNames: string[] = [];
  if (usState === 'REGULAR') openNames.push('US');
  if (euState === 'REGULAR') openNames.push('EU');
  if (ukState === 'REGULAR') openNames.push('UK');

  const euOpenV = formatVilniusOpen(getNextExchangeOpenDate(now, 'Europe/Berlin', 9, 0), now);
  const ukOpenV = formatVilniusOpen(getNextExchangeOpenDate(now, 'Europe/London', 8, 0), now);
  const usOpenV = formatVilniusOpen(getNextExchangeOpenDate(now, 'America/New_York', 9, 30), now);

  let label = 'Market Closed';
  let detail = '';
  let nextOpenText = `Opens EU ${euOpenV} · UK ${ukOpenV} · US ${usOpenV} (Vilnius)`;

  if (anyRegularOpen) {
    label = `${openNames.join(' & ')} Open`;
    detail = `Live regular trading active (${openNames.join(', ')})`;
    const pending: string[] = [];
    if (euState !== 'REGULAR') pending.push(`EU ${euOpenV}`);
    if (ukState !== 'REGULAR') pending.push(`UK ${ukOpenV}`);
    if (usState !== 'REGULAR') pending.push(`US ${usOpenV}`);
    nextOpenText = pending.length > 0 ? `Next open: ${pending.join(' · ')} (Vilnius)` : '';
  } else if (usState === 'PRE') {
    label = 'US Pre-Market';
    detail = `Regular session is closed · AI waits for open (${usOpenV} Vilnius time)`;
    nextOpenText = `US opens ${usOpenV} (Vilnius)`;
  } else if (usState === 'POST') {
    label = 'US After-Hours';
    detail = 'Regular session is closed · AI waits for next open';
    nextOpenText = `Next open: EU ${euOpenV} · UK ${ukOpenV} · US ${usOpenV} (Vilnius)`;
  } else if (ny.isWeekend && berlin.isWeekend) {
    label = 'Market Closed';
    detail = 'Weekend — US, UK & EU exchanges are closed.';
    nextOpenText = `Opens EU ${euOpenV} · UK ${ukOpenV} · US ${usOpenV} (Vilnius)`;
  } else {
    label = 'Market Closed';
    detail = 'All tracked exchanges are closed right now.';
    nextOpenText = `Opens EU ${euOpenV} · UK ${ukOpenV} · US ${usOpenV} (Vilnius)`;
  }

  return {
    anyOpen,
    anyRegularOpen,
    usState,
    euState,
    ukState,
    label,
    detail,
    nextOpenText,
    checkedAtMs,
  };
}

function isQuoteRegularMarketOpen(
  q: StockQuoteServer,
  status: MarketSessionSummaryServer
): boolean {
  if (q.marketState === 'REGULAR') return true;
  if (q.marketState === 'CLOSED' || q.marketState === 'PRE' || q.marketState === 'POST') return false;
  // UNKNOWN fallback to timezone schedule
  if (q.symbol.endsWith('.L')) return status.ukState === 'REGULAR';
  if (q.region === 'EU') return status.euState === 'REGULAR';
  return status.usState === 'REGULAR';
}

interface DiscoveredScreenerItem {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  priceNative: number;
  prevCloseNative: number;
  changePct: number;
  dayHighNative: number;
  dayLowNative: number;
  high52wNative: number | null;
  low52wNative: number | null;
  volume: number;
  avgVolume: number;
  marketCap: number | null;
  marketState: 'PRE' | 'REGULAR' | 'POST' | 'CLOSED' | 'UNKNOWN';
  sourceTag: string;
}

const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
};

let fxCache: { eurPerUsd: number; eurPerGbp: number; fetchedAt: number; live: boolean } = {
  eurPerUsd: 0.92,
  eurPerGbp: 1.17,
  fetchedAt: 0,
  live: false,
};

const quoteCache = new Map<string, { quote: StockQuoteServer; fetchedAt: number }>();
const chartCache = new Map<string, { candles: CandlePoint[]; quote: StockQuoteServer; fetchedAt: number }>();
const inFlightQuotes = new Map<string, Promise<StockQuoteServer | null>>();
const inFlightCharts = new Map<string, Promise<{ quote: StockQuoteServer; candles: CandlePoint[] }>>();

let discoveryCache: {
  items: DiscoveredScreenerItem[];
  trendingSymbols: string[];
  fetchedAt: number;
} = {
  items: [],
  trendingSymbols: [],
  fetchedAt: 0,
};

const ingestCache = new Map<string, { payload: any; fetchedAt: number }>();

function roundPrice(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 1) return Math.round(value * 10000) / 10000;
  if (value < 5) return Math.round(value * 1000) / 1000;
  return Math.round(value * 100) / 100;
}

function roundT212ExecPrice(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 10) return Math.round(value * 10000) / 10000;
  return Math.round(value * 1000) / 1000;
}

function estimateT212ServerExecution(
  quote: Pick<StockQuoteServer, 'symbol' | 'priceEur' | 'currency' | 'region' | 'avgVolume'>
): {
  buyPriceEur: number;
  sellPriceEur: number;
  buyMarkupPct: number;
  sellDiscountPct: number;
} {
  const mid = Math.max(0.0001, quote.priceEur);
  const sym = (quote.symbol || '').toUpperCase();
  const ccy = (quote.currency || '').toUpperCase();
  const isUk = sym.endsWith('.L') || ccy === 'GBP' || ccy === 'GBX';
  const isEur = ccy === 'EUR' || (!ccy && quote.region === 'EU' && !isUk);

  const avgVol = Number(quote.avgVolume) || 0;
  let halfSpreadPct = 0.22;
  if (mid >= 5 && avgVol >= 10_000_000) halfSpreadPct = 0.06;
  else if (mid >= 2 && avgVol >= 2_000_000) halfSpreadPct = 0.12;
  else if (mid < 1 || (avgVol > 0 && avgVol < 500_000)) halfSpreadPct = 0.38;

  // Trading 212 EUR account: 0.15% FX fee on non-EUR buys/sells + 0.50% UK stamp duty on .L buys
  const fxFeePct = isEur ? 0 : 0.15;
  const stampDutyPct = isUk ? 0.5 : 0;

  const buyMarkupPct = Math.round((halfSpreadPct + fxFeePct + stampDutyPct) * 100) / 100;
  const sellDiscountPct = Math.round((halfSpreadPct + fxFeePct) * 100) / 100;

  return {
    buyPriceEur: roundT212ExecPrice(mid * (1 + buyMarkupPct / 100)),
    sellPriceEur: Math.max(0.0001, roundT212ExecPrice(mid * (1 - sellDiscountPct / 100))),
    buyMarkupPct,
    sellDiscountPct,
  };
}

function sanitizeSymbol(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 16);
}

function isValidEquitySymbol(sym: string): boolean {
  if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(sym)) return false;
  // Filter common 5-letter Nasdaq warrant/unit/rights/misc suffixes (W, R, U, Z, P)
  if (sym.length === 5 && /[WRUZP]$/.test(sym)) return false;
  return true;
}

function detectRegion(symbol: string, exchange: string, currency: string): 'EU' | 'US' {
  const s = symbol.toUpperCase();
  const ex = exchange.toUpperCase();
  const cur = currency.toUpperCase();
  if (
    /\.(DE|PA|MI|MC|HE|AS|BR|LI|LS|L|ST|CO|OL|SW|VI|IR|WA|PR|AT)$/.test(s) ||
    cur === 'EUR' ||
    cur === 'GBP' ||
    cur === 'SEK' ||
    cur === 'DKK' ||
    cur === 'NOK' ||
    cur === 'CHF' ||
    ['GER', 'FRA', 'PAR', 'MIL', 'MCE', 'HEL', 'AMS', 'BRU', 'LSE', 'STO', 'CPH', 'OSL', 'EBS', 'VIE', 'ISE', 'WSE', 'PRA'].includes(ex)
  ) {
    return 'EU';
  }
  return 'US';
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 6000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: YAHOO_HEADERS, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 6000): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: YAHOO_HEADERS, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function getFxRates(): Promise<{ eurPerUsd: number; eurPerGbp: number; live: boolean }> {
  if (Date.now() - fxCache.fetchedAt < 5 * 60 * 1000 && fxCache.fetchedAt > 0) {
    return { eurPerUsd: fxCache.eurPerUsd, eurPerGbp: fxCache.eurPerGbp, live: fxCache.live };
  }
  try {
    const [usdData, gbpData] = await Promise.all([
      fetchJsonWithTimeout('https://query1.finance.yahoo.com/v8/finance/chart/EURUSD=X?range=1d&interval=15m', 5000),
      fetchJsonWithTimeout('https://query1.finance.yahoo.com/v8/finance/chart/EURGBP=X?range=1d&interval=15m', 5000),
    ]);
    const usdPerEur = Number(usdData?.chart?.result?.[0]?.meta?.regularMarketPrice);
    const gbpPerEur = Number(gbpData?.chart?.result?.[0]?.meta?.regularMarketPrice);
    if (Number.isFinite(usdPerEur) && usdPerEur > 0.5 && usdPerEur < 2) {
      fxCache.eurPerUsd = 1 / usdPerEur;
      fxCache.live = true;
    }
    if (Number.isFinite(gbpPerEur) && gbpPerEur > 0.5 && gbpPerEur < 2) {
      fxCache.eurPerGbp = 1 / gbpPerEur;
    }
    fxCache.fetchedAt = Date.now();
  } catch {
    fxCache.fetchedAt = Date.now() - 4 * 60 * 1000;
  }
  return { eurPerUsd: fxCache.eurPerUsd, eurPerGbp: fxCache.eurPerGbp, live: fxCache.live };
}

function currencyToEurMultiplier(currency: string, fx: { eurPerUsd: number; eurPerGbp: number }): number {
  const cur = (currency || 'USD').trim();
  if (cur === 'EUR') return 1;
  if (cur === 'GBP') return fx.eurPerGbp;
  if (cur === 'GBp') return fx.eurPerGbp / 100;
  return fx.eurPerUsd;
}

interface TickerNewsIntel {
  sentiment: 'Bullish' | 'Bearish' | 'Neutral';
  score: number; // -100 to +100
  newsCount: number;
  socialMentions: number;
  hasDilutionRisk: boolean;
  topHeadline: string | null;
  topHeadlineUrl: string | null;
  driverLabel: string | null;
  newsPublisher: string | null;
  updatedAt: number;
}

const liveIntelMap = new Map<string, TickerNewsIntel>();
let intelRefreshing = false;
let intelCursor = 0;

const EMPTY_INTEL: TickerNewsIntel = {
  sentiment: 'Neutral',
  score: 0,
  newsCount: 0,
  socialMentions: 0,
  hasDilutionRisk: false,
  topHeadline: null,
  topHeadlineUrl: null,
  driverLabel: null,
  newsPublisher: null,
  updatedAt: 0,
};

interface AnalystTargetEntry {
  targetMeanNative: number | null;
  targetLowNative: number | null;
  targetHighNative: number | null;
  currentPriceNative: number | null;
  analystCount: number;
  rating: string | null;
  fetchedAt: number;
}

const analystTargetCache = new Map<string, AnalystTargetEntry>();
let analystRefreshing = false;
let analystCursor = 0;

let yahooSessionCache: { cookie: string; crumb: string; fetchedAt: number } | null = null;
let yahooSessionPromise: Promise<{ cookie: string; crumb: string } | null> | null = null;
const YAHOO_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function getYahooSession(forceRefresh = false): Promise<{ cookie: string; crumb: string } | null> {
  const now = Date.now();
  if (!forceRefresh && yahooSessionCache && now - yahooSessionCache.fetchedAt < 25 * 60_000) {
    return yahooSessionCache;
  }
  if (yahooSessionPromise) return yahooSessionPromise;

  yahooSessionPromise = (async () => {
    try {
      const cCtrl = new AbortController();
      const cTimer = setTimeout(() => cCtrl.abort(), 5000);
      const cRes = await fetch('https://fc.yahoo.com', {
        headers: { 'User-Agent': YAHOO_UA },
        signal: cCtrl.signal,
      }).finally(() => clearTimeout(cTimer));

      const setCookies =
        typeof (cRes.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
          ? (cRes.headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
          : [];
      const cookie = setCookies.map((s) => s.split(';')[0]).filter(Boolean).join('; ');
      if (!cookie) return null;

      const crCtrl = new AbortController();
      const crTimer = setTimeout(() => crCtrl.abort(), 5000);
      const crRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
        headers: { 'User-Agent': YAHOO_UA, Cookie: cookie },
        signal: crCtrl.signal,
      }).finally(() => clearTimeout(crTimer));

      if (!crRes.ok) return null;
      const crumb = (await crRes.text()).trim();
      if (!crumb || crumb.includes('{') || crumb.length > 60) return null;

      yahooSessionCache = { cookie, crumb, fetchedAt: Date.now() };
      return yahooSessionCache;
    } catch {
      return null;
    } finally {
      yahooSessionPromise = null;
    }
  })();

  return yahooSessionPromise;
}

function formatRecommendationKey(raw: unknown): string | null {
  const key = String(raw || '').toLowerCase().trim();
  if (key === 'strong_buy') return 'Strong Buy';
  if (key === 'buy') return 'Buy';
  if (key === 'hold') return 'Hold';
  if (key === 'underperform') return 'Sell';
  if (key === 'sell' || key === 'strong_sell') return 'Strong Sell';
  return null;
}

async function fetchSingleAnalystTarget(symbol: string): Promise<AnalystTargetEntry | null> {
  const session = await getYahooSession(false);
  if (!session) return null;
  const doFetch = async (sess: { cookie: string; crumb: string }) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
        symbol
      )}?modules=financialData&crumb=${encodeURIComponent(sess.crumb)}`;
      return await fetch(url, {
        headers: { 'User-Agent': YAHOO_UA, Cookie: sess.cookie },
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let res = await doFetch(session);
    if (res.status === 401 || res.status === 403) {
      const fresh = await getYahooSession(true);
      if (!fresh) return null;
      res = await doFetch(fresh);
    }
    if (!res.ok) return null;
    const json = (await res.json()) as {
      quoteSummary?: {
        result?: Array<{
          financialData?: {
            currentPrice?: { raw?: number };
            targetMeanPrice?: { raw?: number };
            targetLowPrice?: { raw?: number };
            targetHighPrice?: { raw?: number };
            numberOfAnalystOpinions?: { raw?: number };
            recommendationKey?: string;
          };
        }>;
      };
    };
    const fd = json?.quoteSummary?.result?.[0]?.financialData;
    const mean = Number(fd?.targetMeanPrice?.raw);
    const low = Number(fd?.targetLowPrice?.raw);
    const high = Number(fd?.targetHighPrice?.raw);
    const cur = Number(fd?.currentPrice?.raw);
    const count = Math.max(0, Math.round(Number(fd?.numberOfAnalystOpinions?.raw || 0)));
    const entry: AnalystTargetEntry = {
      targetMeanNative: Number.isFinite(mean) && mean > 0 && count > 0 ? mean : null,
      targetLowNative: Number.isFinite(low) && low > 0 && count > 0 ? low : null,
      targetHighNative: Number.isFinite(high) && high > 0 && count > 0 ? high : null,
      currentPriceNative: Number.isFinite(cur) && cur > 0 ? cur : null,
      analystCount: count,
      rating: formatRecommendationKey(fd?.recommendationKey),
      fetchedAt: Date.now(),
    };
    analystTargetCache.set(symbol, entry);
    return entry;
  } catch {
    return null;
  }
}

async function ensureAnalystTarget(symbol: string): Promise<void> {
  const existing = analystTargetCache.get(symbol);
  if (existing && Date.now() - existing.fetchedAt < 60 * 60_000) return;
  await fetchSingleAnalystTarget(symbol);
}

async function refreshAnalystTargets() {
  if (analystRefreshing) return;
  analystRefreshing = true;
  try {
    const symsSet = new Set<string>();
    for (const u of SCANNER_UNIVERSE) symsSet.add(u.symbol);
    for (const d of discoveryCache.items) symsSet.add(d.symbol);
    const allSyms = Array.from(symsSet);
    if (allSyms.length === 0) return;

    const now = Date.now();
    // Pick up to 35 stale/unfetched tickers per 20s cycle
    const batch: string[] = [];
    for (let i = 0; i < allSyms.length && batch.length < 35; i++) {
      const sym = allSyms[(analystCursor + i) % allSyms.length];
      const existing = analystTargetCache.get(sym);
      if (!existing || now - existing.fetchedAt >= 60 * 60_000) {
        batch.push(sym);
      }
    }
    analystCursor = (analystCursor + 35) % allSyms.length;
    if (batch.length === 0) return;

    // Warm session once before parallel fanout
    await getYahooSession(false);
    await mapWithConcurrency(batch, 8, async (sym) => {
      await fetchSingleAnalystTarget(sym);
      return true;
    });
  } catch {
    // silently keep cache
  } finally {
    analystRefreshing = false;
  }
}

function computeAnalystFields(
  symbol: string,
  priceNative: number,
  priceEur: number,
  mult: number
): Pick<
  StockQuoteServer,
  | 'analystTargetEur'
  | 'analystTargetLowEur'
  | 'analystTargetHighEur'
  | 'analystUpsidePct'
  | 'analystCount'
  | 'analystRating'
> {
  const entry = analystTargetCache.get(symbol);
  if (!entry || !entry.targetMeanNative || entry.analystCount <= 0 || priceEur <= 0) {
    return {
      analystTargetEur: null,
      analystTargetLowEur: null,
      analystTargetHighEur: null,
      analystUpsidePct: null,
      analystCount: 0,
      analystRating: entry?.rating || null,
    };
  }
  // Guard against UK pence vs pounds mismatch (GBp vs GBP)
  let scale = 1;
  if (entry.currentPriceNative && entry.currentPriceNative > 0 && priceNative > 0) {
    const ratio = entry.currentPriceNative / priceNative;
    if (ratio > 50 && ratio < 200) scale = 0.01;
    else if (ratio > 0.005 && ratio < 0.02) scale = 100;
  }
  const targetEur = roundPrice(entry.targetMeanNative * scale * mult);
  const lowEur = entry.targetLowNative ? roundPrice(entry.targetLowNative * scale * mult) : null;
  const highEur = entry.targetHighNative ? roundPrice(entry.targetHighNative * scale * mult) : null;
  const upsidePct = targetEur > 0 ? Math.round(((targetEur - priceEur) / priceEur) * 1000) / 10 : null;
  return {
    analystTargetEur: targetEur,
    analystTargetLowEur: lowEur,
    analystTargetHighEur: highEur,
    analystUpsidePct: upsidePct,
    analystCount: entry.analystCount,
    analystRating: entry.rating,
  };
}

function getTickerIntel(symbol: string): TickerNewsIntel {
  return liveIntelMap.get(symbol) || EMPTY_INTEL;
}

type TimeframeKey = '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '2d';
type TimeframeMoveStat = { avgPct: number; maxPct: number };

interface ShortTermStatsEntry {
  high5dNative: number;
  low5dNative: number;
  avg2dMovePct: number;
  max2dMovePct: number;
  avg2hMovePct: number;
  max2hMovePct: number;
  timeframeStats: Partial<Record<TimeframeKey, TimeframeMoveStat>>;
  fetchedAt: number;
}

const shortTermStatsCache = new Map<string, ShortTermStatsEntry>();
let shortTermRefreshing = false;
let shortTermCursor = 0;

function calcSwingStat(values: number[]): TimeframeMoveStat | undefined {
  if (values.length === 0) return undefined;
  const avg = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
  const max = Math.round(Math.max(...values) * 10) / 10;
  return { avgPct: avg, maxPct: max };
}

function calcRollingWindowSwings(
  bars: Array<{ time: number; high: number; low: number }>,
  windowBars: number,
  maxStepGapSec: number
): number[] {
  const swings: number[] = [];
  if (bars.length < windowBars) return swings;
  for (let i = windowBars - 1; i < bars.length; i++) {
    let contiguous = true;
    let hi = bars[i].high;
    let lo = bars[i].low;
    for (let j = i - windowBars + 1; j < i; j++) {
      const gap = bars[j + 1].time - bars[j].time;
      if (gap <= 0 || gap > maxStepGapSec) {
        contiguous = false;
        break;
      }
      if (bars[j].high > hi) hi = bars[j].high;
      if (bars[j].low < lo) lo = bars[j].low;
    }
    if (!contiguous) continue;
    if (lo > 0) swings.push(((hi - lo) / lo) * 100);
  }
  return swings;
}

async function fetchSingleShortTermStats(symbol: string): Promise<ShortTermStatsEntry | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5500);
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
      symbol
    )}?interval=15m&range=5d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': YAHOO_UA },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              high?: Array<number | null>;
              low?: Array<number | null>;
            }>;
          };
        }>;
      };
    };
    const result = json?.chart?.result?.[0];
    const ts = result?.timestamp;
    const q = result?.indicators?.quote?.[0];
    if (!q || !Array.isArray(q.high) || !Array.isArray(q.low) || !Array.isArray(ts)) return null;

    const bars: Array<{ time: number; high: number; low: number }> = [];
    for (let i = 0; i < Math.min(ts.length, q.high.length, q.low.length); i++) {
      const t = Number(ts[i]);
      const h = Number(q.high[i]);
      const l = Number(q.low[i]);
      if (Number.isFinite(t) && Number.isFinite(h) && Number.isFinite(l) && h > 0 && l > 0 && h >= l) {
        bars.push({ time: t, high: h, low: l });
      }
    }
    if (bars.length === 0) return null;

    const high5dNative = Math.max(...bars.map((b) => b.high));
    const low5dNative = Math.min(...bars.map((b) => b.low));

    // Real contiguous same-session swings from 15-minute candles (allow up to 30m step gap)
    const swings15m = bars.filter((b) => b.low > 0).map((b) => ((b.high - b.low) / b.low) * 100);
    const swings30m = calcRollingWindowSwings(bars, 2, 1800);
    const swings1h = calcRollingWindowSwings(bars, 4, 1800);
    const swings2h = calcRollingWindowSwings(bars, 8, 1800);
    const swings4h = calcRollingWindowSwings(bars, 16, 1800);

    // Group real intraday bars by UTC trading date for 1d & 2d swings
    const byDay = new Map<string, { high: number; low: number }>();
    for (const b of bars) {
      const dk = new Date(b.time * 1000).toISOString().slice(0, 10);
      const cur = byDay.get(dk);
      if (!cur) byDay.set(dk, { high: b.high, low: b.low });
      else {
        cur.high = Math.max(cur.high, b.high);
        cur.low = Math.min(cur.low, b.low);
      }
    }
    const dayBars = Array.from(byDay.values());
    const swings1d = dayBars.filter((d) => d.low > 0).map((d) => ((d.high - d.low) / d.low) * 100);
    const swings2d: number[] = [];
    for (let i = 1; i < dayBars.length; i++) {
      const h2 = Math.max(dayBars[i].high, dayBars[i - 1].high);
      const l2 = Math.min(dayBars[i].low, dayBars[i - 1].low);
      if (l2 > 0) swings2d.push(((h2 - l2) / l2) * 100);
    }
    if (swings2d.length === 0 && swings1d.length > 0) {
      swings2d.push(swings1d[0]);
    }

    const stat15m = calcSwingStat(swings15m);
    const stat30m = calcSwingStat(swings30m.length > 0 ? swings30m : swings15m);
    const stat1h = calcSwingStat(swings1h.length > 0 ? swings1h : swings30m.length > 0 ? swings30m : swings15m);
    const stat2h = calcSwingStat(swings2h.length > 0 ? swings2h : swings1h.length > 0 ? swings1h : swings15m);
    const stat4h = calcSwingStat(swings4h.length > 0 ? swings4h : swings2h.length > 0 ? swings2h : swings1d);
    const stat1d = calcSwingStat(swings1d);
    const stat2d = calcSwingStat(swings2d);

    const timeframeStats: Partial<Record<TimeframeKey, TimeframeMoveStat>> = {};
    if (stat15m) timeframeStats['15m'] = stat15m;
    if (stat30m) timeframeStats['30m'] = stat30m;
    if (stat1h) timeframeStats['1h'] = stat1h;
    if (stat2h) timeframeStats['2h'] = stat2h;
    if (stat4h) timeframeStats['4h'] = stat4h;
    if (stat1d) timeframeStats['1d'] = stat1d;
    if (stat2d) timeframeStats['2d'] = stat2d;

    const avg2hMovePct = stat2h?.avgPct ?? 0;
    const max2hMovePct = stat2h?.maxPct ?? 0;
    const avg2dMovePct = stat2d?.avgPct ?? 0;
    const max2dMovePct = stat2d?.maxPct ?? 0;

    const entry: ShortTermStatsEntry = {
      high5dNative,
      low5dNative,
      avg2dMovePct,
      max2dMovePct,
      avg2hMovePct,
      max2hMovePct,
      timeframeStats,
      fetchedAt: Date.now(),
    };
    shortTermStatsCache.set(symbol, entry);
    return entry;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function ensureShortTermStats(symbol: string): Promise<void> {
  const existing = shortTermStatsCache.get(symbol);
  if (existing && Date.now() - existing.fetchedAt < 15 * 60_000) return;
  await fetchSingleShortTermStats(symbol);
}

async function refreshShortTermStats() {
  if (shortTermRefreshing) return;
  shortTermRefreshing = true;
  try {
    const symsSet = new Set<string>();
    for (const u of SCANNER_UNIVERSE) symsSet.add(u.symbol);
    for (const d of discoveryCache.items) symsSet.add(d.symbol);
    const allSyms = Array.from(symsSet);
    if (allSyms.length === 0) return;

    const now = Date.now();
    const batch: string[] = [];
    for (let i = 0; i < allSyms.length && batch.length < 35; i++) {
      const sym = allSyms[(shortTermCursor + i) % allSyms.length];
      const existing = shortTermStatsCache.get(sym);
      if (!existing || now - existing.fetchedAt >= 15 * 60_000) {
        batch.push(sym);
      }
    }
    shortTermCursor = (shortTermCursor + 35) % allSyms.length;
    if (batch.length === 0) return;

    await mapWithConcurrency(batch, 8, async (sym) => {
      await fetchSingleShortTermStats(sym);
      return true;
    });
  } catch {
    // silently keep cache
  } finally {
    shortTermRefreshing = false;
  }
}

function computeShortTermFields(
  symbol: string,
  priceEur: number,
  dayHighEur: number,
  dayLowEur: number,
  mult: number
): Pick<
  StockQuoteServer,
  | 'high5dEur'
  | 'low5dEur'
  | 'upside5dPct'
  | 'avg2dMovePct'
  | 'max2dMovePct'
  | 'avg2hMovePct'
  | 'max2hMovePct'
  | 'upsideDayHighPct'
  | 'timeframeStats'
> {
  const effectiveDayHigh = dayHighEur > 0 ? Math.max(dayHighEur, priceEur) : priceEur;
  const upsideDayHighPct =
    priceEur > 0 ? Math.round(((effectiveDayHigh - priceEur) / priceEur) * 1000) / 10 : null;
  const entry = shortTermStatsCache.get(symbol);
  if (!entry || priceEur <= 0) {
    return {
      high5dEur: null,
      low5dEur: null,
      upside5dPct: null,
      avg2dMovePct: null,
      max2dMovePct: null,
      avg2hMovePct: null,
      max2hMovePct: null,
      upsideDayHighPct,
      timeframeStats: null,
    };
  }
  const high5dEur = roundPrice(Math.max(entry.high5dNative * mult, dayHighEur || 0, priceEur));
  const rawLow = entry.low5dNative * mult;
  const low5dEur = roundPrice(
    dayLowEur > 0 ? Math.min(rawLow, dayLowEur, priceEur) : Math.min(rawLow, priceEur)
  );
  const upside5dPct =
    high5dEur > 0 && priceEur > 0 ? Math.round(((high5dEur - priceEur) / priceEur) * 1000) / 10 : null;
  return {
    high5dEur,
    low5dEur,
    upside5dPct,
    avg2dMovePct: entry.avg2dMovePct,
    max2dMovePct: entry.max2dMovePct,
    avg2hMovePct: entry.avg2hMovePct,
    max2hMovePct: entry.max2hMovePct,
    upsideDayHighPct,
    timeframeStats: entry.timeframeStats,
  };
}

function detectDriverLabel(title: string): string | null {
  const t = title.toLowerCase();
  if (/\b(offering|dilution|dilutive|reverse split|shelf registration|atm offering|warrants?)\b/.test(t)) {
    return 'Dilution Risk';
  }
  if (/\b(fda|clinical|phase [123]|trial|pdufa|drug approval|biotech)\b/.test(t)) {
    return 'FDA / Trial';
  }
  if (/\b(short squeeze|squeeze|short interest|gamma)\b/.test(t)) {
    return 'Short Squeeze';
  }
  if (/\b(upgraded?|price target raised|raises? price target|outperform|buy rating|overweight|initiates? with buy)\b/.test(t)) {
    return 'Analyst Upgrade';
  }
  if (/\b(downgraded?|price target cut|cuts? price target|underperform|sell rating|underweight|slashes? target)\b/.test(t)) {
    return 'Analyst Cut';
  }
  if (/\b(insider|ceo|cfo|founder|executive|chairman|director buys?|stake|activist)\b/.test(t)) {
    return 'Insider / Exec';
  }
  if (/\b(earnings|eps|q[1-4]\s*(results?|earnings?|report)|quarterly results?|guidance|beats? estimates?|misses? estimates?)\b/.test(t)) {
    return 'Earnings / Results';
  }
  if (/\b(merger|acquisition|acquires?|acquired|buyout|takeover|to buy)\b/.test(t)) {
    return 'M&A / Buyout';
  }
  if (/\b(contract|partnership|partners? with|agreement|awarded|collaboration|supply deal|licensing deal|signs? deal|multi-year deal|joint venture)\b/.test(t)) {
    return 'Contract / Deal';
  }
  if (/\b(lawsuit|investigation|sec probe|subpoena|fraud|recall|bankruptcy|chapter 11|delist(ing)?|class action)\b/.test(t)) {
    return 'Legal / Warning';
  }
  if (/\b(stocktwits|reddit|wallstreetbets|pennystocks|retail bulls?|meme stock|trending on)\b/.test(t)) {
    return 'Social / Retail';
  }
  if (/\b(launches?|launching|unveils?|debuts?|rolls? out|patent|new product|commercialization)\b/.test(t)) {
    return 'Product / Launch';
  }
  if (/\b(dividend|buyback|repurchase)\b/.test(t)) {
    return 'Buyback / Div';
  }
  return 'Market News';
}

function scoreHeadlineWeighted(title: string): { points: number; isSocial: boolean; isDilution: boolean } {
  const t = title.toLowerCase();
  const strongBull: RegExp[] = [
    /\bfda approval\b/, /\bapproved\b/, /\bbeats? earnings\b/, /\bearnings beat\b/,
    /\bmajor contract\b/, /\bshort squeeze\b/, /\bprice target raised\b/, /\braises? price target\b/,
    /\bupgraded?\b/, /\bpartnership\b/, /\bacquisition\b/, /\brecord revenue\b/,
    /\bguidance raised\b/, /\bbreakout\b/, /\bbuyback\b/, /\binsider buy(ing)?\b/,
  ];
  const mildBull: RegExp[] = [
    /\bsurge[sd]?\b/, /\bjumps?\b/, /\bsoars?\b/, /\brally\b/, /\bcontract\b/,
    /\bgrowth\b/, /\bprofit(able)?\b/, /\blaunch(es|ed)?\b/, /\bwin[sn]?\b/,
    /\bbullish\b/, /\boutperform\b/, /\bhigher\b/, /\bstrong\b/, /\bboosts?\b/,
    /\b(supply|licensing|multi-year|defense|government) deal\b/,
  ];
  const strongBear: RegExp[] = [
    /\boffering\b/, /\bdilution\b/, /\breverse split\b/, /\bbankruptcy\b/,
    /\bsec investigation\b/, /\bfraud\b/, /\bhalted\b/, /\bdelisting\b/,
    /\bsubpoena\b/, /\bdowngraded?\b/, /\brecall\b/, /\bprice target cut\b/,
  ];
  const mildBear: RegExp[] = [
    /\bdrops?\b/, /\bplunges?\b/, /\bfalls?\b/, /\bmiss(es|ed)?\b/, /\blawsuit\b/,
    /\bunderperform\b/, /\bdelays?\b/, /\bcrash(es)?\b/, /\bprobe\b/,
    /\bwarning\b/, /\bbearish\b/, /\blower\b/, /\bslips?\b/, /\bslump(s|ed)?\b/,
    /\bcuts? (guidance|outlook|forecast|dividend|price target)\b/,
  ];

  let points = 0;
  for (const r of strongBull) if (r.test(t)) points += 28;
  for (const r of mildBull) if (r.test(t)) points += 12;
  for (const r of strongBear) if (r.test(t)) points -= 34;
  for (const r of mildBear) if (r.test(t)) points -= 14;

  const isSocial = /\b(stocktwits|reddit|wallstreetbets|pennystocks|retail bulls?|meme stock)\b/.test(t);
  const isDilution = /\b(offering|dilution|reverse split|bankruptcy|delist(ing)?)\b/.test(t);

  return { points: Math.max(-60, Math.min(60, points)), isSocial, isDilution };
}

function matchHeadlineToTicker(title: string, symbol: string, name: string): boolean {
  const baseSym = symbol.split('.')[0].split('-')[0].toUpperCase();
  if (baseSym.length >= 2) {
    const escaped = baseSym.replace(/[^A-Z0-9]/g, '');
    if (new RegExp(`(\\$|\\(|\\b)${escaped}(\\)|\\b)`).test(title.toUpperCase())) {
      if (escaped.length <= 2) {
        return new RegExp(`(\\$${escaped}\\b|\\(${escaped}\\))`).test(title.toUpperCase());
      }
      return true;
    }
  }
  const firstWord = name.toLowerCase().split(/[\s,.\-]+/)[0] || '';
  if (
    firstWord.length >= 6 &&
    !['global', 'united', 'american', 'national', 'international', 'digital', 'energy', 'health', 'group', 'holdings', 'corp'].includes(firstWord)
  ) {
    return title.toLowerCase().includes(firstWord);
  }
  return false;
}

const directHeadlineCache = new Map<string, { items: ParsedRssItem[]; fetchedAt: number }>();

async function refreshLiveNewsIntel() {
  if (intelRefreshing) return;
  intelRefreshing = true;
  try {
    const queries = [
      'https://news.google.com/rss/search?q=' +
        encodeURIComponent('(site:stocktwits.com OR stocktwits OR pennystocks OR wallstreetbets) stock when:3d') +
        '&hl=en-US&gl=US&ceid=US:en',
      'https://news.google.com/rss/search?q=' +
        encodeURIComponent('stock (analyst upgrade OR analyst downgrade OR price target OR insider buying OR CEO) when:2d') +
        '&hl=en-US&gl=US&ceid=US:en',
      'https://news.google.com/rss/search?q=' +
        encodeURIComponent('(small cap OR penny stock OR European stock) (FDA OR earnings OR contract OR offering OR dilution) when:2d') +
        '&hl=en-US&gl=US&ceid=US:en',
    ];

    const knownSymbols = new Map<string, string>();
    for (const u of SCANNER_UNIVERSE) knownSymbols.set(u.symbol, u.fallbackName);
    for (const d of discoveryCache.items) {
      if (!knownSymbols.has(d.symbol)) knownSymbols.set(d.symbol, d.name);
    }
    const allSyms = Array.from(knownSymbols.keys());

    // Rotate through 20 individual tickers per cycle so EVERY stock gets real direct Yahoo RSS news quickly!
    const sliceSize = 20;
    const start = allSyms.length > 0 ? intelCursor % allSyms.length : 0;
    const batchSyms: string[] = [];
    for (let i = 0; i < Math.min(sliceSize, allSyms.length); i++) {
      batchSyms.push(allSyms[(start + i) % allSyms.length]);
    }
    intelCursor = allSyms.length > 0 ? (start + sliceSize) % allSyms.length : 0;

    const [globalResponses, perTickerResults] = await Promise.all([
      Promise.allSettled(queries.map((u) => fetchTextWithTimeout(u, 5500))),
      mapWithConcurrency(batchSyms, 6, async (sym) => {
        try {
          const xml = await fetchTextWithTimeout(
            `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(sym)}&region=US&lang=en-US`,
            4500
          );
          return { sym, items: parseRssItems(xml, 'Yahoo Finance', 6) };
        } catch {
          return { sym, items: [] as ParsedRssItem[] };
        }
      }),
    ]);

    const globalItems: ParsedRssItem[] = [];
    for (const r of globalResponses) {
      if (r.status === 'fulfilled') {
        globalItems.push(...parseRssItems(r.value, 'Market Feed', 20));
      }
    }

    const now = Date.now();
    for (const row of perTickerResults) {
      if (row.items.length > 0) {
        directHeadlineCache.set(row.sym, { items: row.items, fetchedAt: now });
      }
    }

    for (const [sym, name] of knownSymbols.entries()) {
      const cachedDirect = directHeadlineCache.get(sym);
      const direct = cachedDirect && now - cachedDirect.fetchedAt < 30 * 60_000 ? cachedDirect.items : [];
      const fromGlobal = globalItems.filter((h) => matchHeadlineToTicker(h.title, sym, name));
      const mergedRaw = [...direct, ...fromGlobal];
      if (mergedRaw.length === 0) continue;

      const seen = new Set<string>();
      const matched: ParsedRssItem[] = [];
      for (const h of mergedRaw) {
        const key = h.title.toLowerCase().slice(0, 65);
        if (!seen.has(key)) {
          seen.add(key);
          matched.push(h);
        }
      }

      let totalScore = 0;
      let socialCount = 0;
      let hasDilutionRisk = false;
      let bestItem: ParsedRssItem | null = null;
      let bestWeight = -1;

      for (const h of matched) {
        const res = scoreHeadlineWeighted(h.title);
        totalScore += res.points;
        if (res.isSocial || h.sourceType === 'Social') socialCount += 1;
        if (res.isDilution) hasDilutionRisk = true;
        const label = detectDriverLabel(h.title);
        const driverBonus = label && label !== 'Market News' ? 10 : 0;
        const absWeight = Math.abs(res.points) + driverBonus + (h.link ? 5 : 0);
        if (absWeight > bestWeight) {
          bestWeight = absWeight;
          bestItem = h;
        }
      }

      const clampedScore = Math.max(-100, Math.min(100, Math.round(totalScore)));
      const sentiment: TickerNewsIntel['sentiment'] =
        clampedScore >= 10 ? 'Bullish' : clampedScore <= -10 ? 'Bearish' : 'Neutral';

      liveIntelMap.set(sym, {
        sentiment,
        score: clampedScore,
        newsCount: matched.length,
        socialMentions: socialCount,
        hasDilutionRisk,
        topHeadline: bestItem?.title.slice(0, 140) || null,
        topHeadlineUrl: bestItem?.link || null,
        driverLabel: bestItem ? detectDriverLabel(bestItem.title) : null,
        newsPublisher: bestItem?.publisher || null,
        updatedAt: now,
      });
    }
  } catch {
    // keep previous intel cache silently
  } finally {
    intelRefreshing = false;
  }
}

let directNewsRefreshing = false;
let directNewsCursor = 0;

async function refreshDirectTickerNewsBatch() {
  if (directNewsRefreshing) return;
  directNewsRefreshing = true;
  try {
    const knownSymbols = new Map<string, string>();
    for (const u of SCANNER_UNIVERSE) knownSymbols.set(u.symbol, u.fallbackName);
    for (const d of discoveryCache.items) {
      if (!knownSymbols.has(d.symbol)) knownSymbols.set(d.symbol, d.name);
    }
    const allSyms = Array.from(knownSymbols.keys());
    if (allSyms.length === 0) return;

    const batchSize = 10;
    const start = directNewsCursor % allSyms.length;
    const batchSyms: string[] = [];
    for (let i = 0; i < Math.min(batchSize, allSyms.length); i++) {
      batchSyms.push(allSyms[(start + i) % allSyms.length]);
    }
    directNewsCursor = (start + batchSize) % allSyms.length;

    const results = await mapWithConcurrency(batchSyms, 5, async (sym) => {
      try {
        const xml = await fetchTextWithTimeout(
          `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(sym)}&region=US&lang=en-US`,
          4000
        );
        return { sym, items: parseRssItems(xml, 'Yahoo Finance', 6) };
      } catch {
        return { sym, items: [] as ParsedRssItem[] };
      }
    });

    const now = Date.now();
    for (const row of results) {
      if (row.items.length === 0) continue;
      directHeadlineCache.set(row.sym, { items: row.items, fetchedAt: now });

      let totalScore = 0;
      let socialCount = 0;
      let hasDilutionRisk = false;
      let bestItem: ParsedRssItem | null = null;
      let bestWeight = -1;

      for (const h of row.items) {
        const res = scoreHeadlineWeighted(h.title);
        totalScore += res.points;
        if (res.isSocial || h.sourceType === 'Social') socialCount += 1;
        if (res.isDilution) hasDilutionRisk = true;
        const label = detectDriverLabel(h.title);
        const driverBonus = label && label !== 'Market News' ? 10 : 0;
        const absWeight = Math.abs(res.points) + driverBonus + (h.link ? 5 : 0);
        if (absWeight > bestWeight) {
          bestWeight = absWeight;
          bestItem = h;
        }
      }

      const clampedScore = Math.max(-100, Math.min(100, Math.round(totalScore)));
      const sentiment: TickerNewsIntel['sentiment'] =
        clampedScore >= 10 ? 'Bullish' : clampedScore <= -10 ? 'Bearish' : 'Neutral';

      liveIntelMap.set(row.sym, {
        sentiment,
        score: clampedScore,
        newsCount: row.items.length,
        socialMentions: socialCount,
        hasDilutionRisk,
        topHeadline: bestItem?.title.slice(0, 140) || null,
        topHeadlineUrl: bestItem?.link || null,
        driverLabel: bestItem ? detectDriverLabel(bestItem.title) : null,
        newsPublisher: bestItem?.publisher || null,
        updatedAt: now,
      });
    }
  } catch {
    // silently keep cached news
  } finally {
    directNewsRefreshing = false;
  }
}

const ALL_INTEL_SOURCES = [
  'Politics & Policy',
  'BBC World',
  'Politico',
  'Fed & ECB',
  'Macro Economy',
  'Energy & Oil',
  'Commodities',
  'Crypto',
  'Tech & AI',
  'SEC Filings',
  'GlobeNewswire',
  'PR Newswire',
  'MarketWatch',
  'CNBC',
  'Google News',
  'Bing News',
  'Reddit',
  'Stocktwits',
  'Ticker RSS',
];

const newsFeedStatus = {
  totalScans: 0,
  lastScanAtMs: 0,
  lastSource: 'Starting...',
  lastCategory: 'Global',
  lastHeadline: null as string | null,
  headlinesIndexed: 0,
  tickersWithNews: 0,
  sourcesActive: ALL_INTEL_SOURCES,
  macroScore: 0,
  macroMood: 'Neutral' as 'Risk-On' | 'Neutral' | 'Risk-Off',
};

let oneSecIntelInFlight = false;
let oneSecIntelCursor = 0;
const recentGlobalHeadlines: ParsedRssItem[] = [];
const recentGlobalHeadlineKeys = new Set<string>();
const macroScoreSamples: number[] = [];

function scoreMacroHeadline(title: string): number {
  const t = title.toLowerCase();
  let pts = 0;
  if (/\b(rate cut|dovish|stimulus|trade deal|ceasefire|peace deal|soft landing|gdp beats|jobs beat|cooling inflation|boom|surge|rally|ai spending|defense contract)\b/.test(t)) {
    pts += 12;
  }
  if (/\b(tariff|tariffs|sanction|sanctions|war|missile|invasion|airstrike|shutdown|default|recession|stagflation|inflation spikes|rate hike|hawkish|crash|sell-off|crisis|bank run|ban|export control)\b/.test(t)) {
    pts -= 14;
  }
  return pts;
}

function updateMacroMood(scoreDelta: number) {
  if (scoreDelta === 0) return;
  macroScoreSamples.push(scoreDelta);
  if (macroScoreSamples.length > 60) macroScoreSamples.shift();
  const sum = macroScoreSamples.reduce((a, b) => a + b, 0);
  const clamped = Math.max(-100, Math.min(100, Math.round(sum * 0.8)));
  newsFeedStatus.macroScore = clamped;
  newsFeedStatus.macroMood = clamped >= 12 ? 'Risk-On' : clamped <= -12 ? 'Risk-Off' : 'Neutral';
}

function mergeTickerHeadlines(sym: string, incoming: ParsedRssItem[], now: number) {
  if (incoming.length === 0) return;
  const existing = directHeadlineCache.get(sym)?.items ?? [];
  const seen = new Set<string>();
  const merged: ParsedRssItem[] = [];
  for (const h of [...incoming, ...existing]) {
    const key = h.title.toLowerCase().slice(0, 65);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(h);
    }
    if (merged.length >= 16) break;
  }
  directHeadlineCache.set(sym, { items: merged, fetchedAt: now });

  let totalScore = 0;
  let socialCount = 0;
  let hasDilutionRisk = false;
  let bestItem: ParsedRssItem | null = null;
  let bestWeight = -1;
  for (const h of merged) {
    const res = scoreHeadlineWeighted(h.title);
    totalScore += res.points;
    if (res.isSocial || h.sourceType === 'Social') socialCount += 1;
    if (res.isDilution) hasDilutionRisk = true;
    const label = detectDriverLabel(h.title);
    const driverBonus = label && label !== 'Market News' ? 10 : 0;
    const absWeight = Math.abs(res.points) + driverBonus + (h.link ? 5 : 0);
    if (absWeight > bestWeight) {
      bestWeight = absWeight;
      bestItem = h;
    }
  }
  const clampedScore = Math.max(-100, Math.min(100, Math.round(totalScore)));
  const sentiment: TickerNewsIntel['sentiment'] =
    clampedScore >= 10 ? 'Bullish' : clampedScore <= -10 ? 'Bearish' : 'Neutral';

  liveIntelMap.set(sym, {
    sentiment,
    score: clampedScore,
    newsCount: merged.length,
    socialMentions: socialCount,
    hasDilutionRisk,
    topHeadline: bestItem?.title.slice(0, 140) || null,
    topHeadlineUrl: bestItem?.link || null,
    driverLabel: bestItem ? detectDriverLabel(bestItem.title) : null,
    newsPublisher: bestItem?.publisher || null,
    updatedAt: now,
  });
}

function getAllKnownSymbolsMap(): Map<string, string> {
  const knownSymbols = new Map<string, string>();
  for (const u of SCANNER_UNIVERSE) knownSymbols.set(u.symbol, u.fallbackName);
  for (const d of discoveryCache.items) {
    if (!knownSymbols.has(d.symbol)) knownSymbols.set(d.symbol, d.name);
  }
  return knownSymbols;
}

const MULTI_SOURCE_FEEDS: Array<{ source: string; category: string; url: string; maxItems: number; secAtom?: boolean }> = [
  {
    source: 'Politics & Policy',
    category: 'Politics',
    url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('(White House OR Congress OR Senate OR EU Commission OR tariffs OR sanctions OR election OR geopolitics) market OR economy OR stocks when:1d') + '&hl=en-US&gl=US&ceid=US:en',
    maxItems: 25,
  },
  {
    source: 'BBC World',
    category: 'World News',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    maxItems: 20,
  },
  {
    source: 'Politico',
    category: 'Politics',
    url: 'https://www.politico.com/rss/politicopicks.xml',
    maxItems: 20,
  },
  {
    source: 'Fed & ECB',
    category: 'Central Banks',
    url: 'https://www.federalreserve.gov/feeds/press_all.xml',
    maxItems: 15,
  },
  {
    source: 'Fed & ECB',
    category: 'Central Banks',
    url: 'https://www.ecb.europa.eu/rss/press.html',
    maxItems: 15,
  },
  {
    source: 'Macro Economy',
    category: 'Macro',
    url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('(inflation OR CPI OR interest rates OR Federal Reserve OR ECB OR jobs report OR GDP OR recession) when:1d') + '&hl=en-US&gl=US&ceid=US:en',
    maxItems: 25,
  },
  {
    source: 'Energy & Oil',
    category: 'Energy',
    url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('(crude oil OR OPEC OR natural gas OR energy prices OR LNG OR solar) when:1d') + '&hl=en-US&gl=US&ceid=US:en',
    maxItems: 20,
  },
  {
    source: 'Commodities',
    category: 'Commodities',
    url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('(gold price OR silver OR copper OR lithium OR uranium OR supply chain) when:1d') + '&hl=en-US&gl=US&ceid=US:en',
    maxItems: 20,
  },
  {
    source: 'Crypto',
    category: 'Crypto',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
    maxItems: 20,
  },
  {
    source: 'Tech & AI',
    category: 'Tech',
    url: 'https://techcrunch.com/feed/',
    maxItems: 20,
  },
  {
    source: 'Google News',
    category: 'Stocks',
    url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('(small cap OR penny stock OR biotech OR AI stock) (FDA OR earnings OR contract OR upgrade OR offering OR dilution) when:1d') + '&hl=en-US&gl=US&ceid=US:en',
    maxItems: 25,
  },
  {
    source: 'Bing News',
    category: 'Global',
    url: 'https://www.bing.com/news/search?q=' + encodeURIComponent('breaking news stocks economy politics tariffs defense') + '&format=rss',
    maxItems: 20,
  },
  {
    source: 'SEC Filings',
    category: 'Filings',
    url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&company=&dateb=&owner=include&start=0&count=30&output=atom',
    maxItems: 20,
    secAtom: true,
  },
  {
    source: 'SEC Filings',
    category: 'Filings',
    url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=S-3&company=&dateb=&owner=include&start=0&count=20&output=atom',
    maxItems: 15,
    secAtom: true,
  },
  {
    source: 'SEC Filings',
    category: 'Filings',
    url: 'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4&company=&dateb=&owner=include&start=0&count=20&output=atom',
    maxItems: 15,
    secAtom: true,
  },
  {
    source: 'GlobeNewswire',
    category: 'Press',
    url: 'https://www.globenewswire.com/RssFeed/orgclass/1/feedTitle/GlobeNewswire%20-%20News%20about%20Public%20Companies',
    maxItems: 25,
  },
  {
    source: 'PR Newswire',
    category: 'Press',
    url: 'https://www.prnewswire.com/rss/news-releases-list.rss',
    maxItems: 25,
  },
  {
    source: 'MarketWatch',
    category: 'Markets',
    url: 'https://feeds.content.dowjones.io/public/rss/mw_realtimeheadlines',
    maxItems: 25,
  },
  {
    source: 'CNBC',
    category: 'Markets',
    url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114',
    maxItems: 25,
  },
  {
    source: 'Reddit',
    category: 'Social',
    url: 'https://www.reddit.com/r/pennystocks/new/.rss?limit=20',
    maxItems: 20,
  },
  {
    source: 'Reddit',
    category: 'Social',
    url: 'https://www.reddit.com/r/wallstreetbets/new/.rss?limit=20',
    maxItems: 20,
  },
  {
    source: 'Reddit',
    category: 'Social',
    url: 'https://www.reddit.com/r/stocks/new/.rss?limit=20',
    maxItems: 20,
  },
  {
    source: 'Reddit',
    category: 'Politics',
    url: 'https://www.reddit.com/r/worldnews/new/.rss?limit=20',
    maxItems: 20,
  },
  {
    source: 'Stocktwits',
    category: 'Social',
    url: 'https://news.google.com/rss/search?q=' + encodeURIComponent('(site:stocktwits.com OR stocktwits) trending stock when:1d') + '&hl=en-US&gl=US&ceid=US:en',
    maxItems: 20,
  },
];

function parseAtomEntries(xml: string, fallbackPublisher: string, maxItems = 20): ParsedRssItem[] {
  const out: ParsedRssItem[] = [];
  const entryRegex = /<entry[^>]*>([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;
  while ((match = entryRegex.exec(xml)) !== null && out.length < maxItems) {
    const block = match[1];
    const titleRaw = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '';
    const title = titleRaw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').trim();
    const linkHref = /<link[^>]+href="([^"]+)"/i.exec(block)?.[1] ?? '';
    const updated = /<updated[^>]*>([\s\S]*?)<\/updated>/i.exec(block)?.[1]?.trim() ?? '';
    if (!title) continue;
    out.push({
      title: title.slice(0, 200),
      link: linkHref,
      publisher: fallbackPublisher,
      publishedAt: updated,
      sourceType: fallbackPublisher.includes('SEC') ? 'Filing' : fallbackPublisher.includes('Reddit') || fallbackPublisher.includes('Stocktwits') ? 'Social' : 'News',
      sentiment: scoreHeadlineWeighted(title).points >= 5 ? 'Bullish' : scoreHeadlineWeighted(title).points <= -5 ? 'Bearish' : 'Neutral',
    });
  }
  return out;
}

async function runOneSecondIntelScan(): Promise<void> {
  if (oneSecIntelInFlight) return;
  oneSecIntelInFlight = true;
  try {
    const slot = oneSecIntelCursor % (MULTI_SOURCE_FEEDS.length + 4);
    oneSecIntelCursor += 1;
    const now = Date.now();
    const knownSymbols = getAllKnownSymbolsMap();

    let sourceName = '';
    let categoryName = 'Global';
    let fetchedItems: ParsedRssItem[] = [];

    if (slot < MULTI_SOURCE_FEEDS.length) {
      const feed = MULTI_SOURCE_FEEDS[slot];
      sourceName = feed.source;
      categoryName = feed.category;
      const xml = await fetchTextWithTimeout(feed.url, 3500).catch(() => '');
      if (xml) {
        fetchedItems =
          feed.secAtom || (feed.source === 'Reddit' && xml.includes('<entry'))
            ? parseAtomEntries(xml, feed.source, feed.maxItems)
            : parseRssItems(xml, feed.source, feed.maxItems);
        for (const h of fetchedItems) {
          const key = h.title.toLowerCase().slice(0, 65);
          if (!recentGlobalHeadlineKeys.has(key)) {
            recentGlobalHeadlineKeys.add(key);
            recentGlobalHeadlines.unshift(h);
            if (recentGlobalHeadlines.length > 600) {
              const removed = recentGlobalHeadlines.pop();
              if (removed) recentGlobalHeadlineKeys.delete(removed.title.toLowerCase().slice(0, 65));
            }
            const macroPts = scoreMacroHeadline(h.title);
            if (macroPts !== 0) updateMacroMood(macroPts);
          }
          for (const [sym, name] of knownSymbols.entries()) {
            if (matchHeadlineToTicker(h.title, sym, name)) {
              mergeTickerHeadlines(sym, [h], now);
            }
          }
        }
      }
    } else {
      // Every few seconds also rotate direct ticker RSS & Bing News for active stocks
      const allSyms = Array.from(knownSymbols.keys());
      const start = allSyms.length > 0 ? (directNewsCursor % allSyms.length) : 0;
      const batchSyms: string[] = [];
      for (let i = 0; i < Math.min(4, allSyms.length); i++) {
        batchSyms.push(allSyms[(start + i) % allSyms.length]);
      }
      directNewsCursor = allSyms.length > 0 ? (start + 4) % allSyms.length : 0;
      sourceName = slot % 2 === 0 ? 'Ticker RSS' : 'Bing News';
      categoryName = 'Stocks';

      const batchResults = await mapWithConcurrency(batchSyms, 4, async (sym) => {
        try {
          const url =
            sourceName === 'Ticker RSS'
              ? `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(sym)}&region=US&lang=en-US`
              : `https://www.bing.com/news/search?q=${encodeURIComponent(sym + ' stock')}&format=rss`;
          const xml = await fetchTextWithTimeout(url, 3200);
          return { sym, items: parseRssItems(xml, sourceName, 6) };
        } catch {
          return { sym, items: [] as ParsedRssItem[] };
        }
      });

      for (const row of batchResults) {
        if (row.items.length > 0) {
          mergeTickerHeadlines(row.sym, row.items, now);
          fetchedItems.push(...row.items);
        }
      }
    }

    newsFeedStatus.totalScans += 1;
    newsFeedStatus.lastScanAtMs = now;
    newsFeedStatus.lastSource = sourceName;
    newsFeedStatus.lastCategory = categoryName;
    if (fetchedItems.length > 0) {
      newsFeedStatus.lastHeadline = fetchedItems[0].title.slice(0, 140);
    }
    newsFeedStatus.headlinesIndexed = recentGlobalHeadlines.length;
    newsFeedStatus.tickersWithNews = liveIntelMap.size;
  } catch {
    // keep previous intel state cleanly
  } finally {
    oneSecIntelInFlight = false;
  }
}

function computeSetupScore(input: {
  changePct: number;
  relVolume: number;
  newsScore: number;
  hasDilutionRisk: boolean;
  plan: {
    reward1Pct: number;
    distanceToDipPct: number;
    nearDip: boolean;
    nearHigh: boolean;
    riskRewardRatio: number;
  };
}): { setupScore: number; stage: 'At Dip' | 'Early' | 'Building' | 'Extended' } {
  const { changePct, relVolume, newsScore, hasDilutionRisk, plan } = input;
  let score = 20;

  // 1) Remaining room up to Sell High from current price (NOT how much it already ran!)
  score += Math.min(34, Math.max(0, plan.reward1Pct * 2.1));

  // 2) Proximity to structural Buy Dip support
  if (plan.distanceToDipPct <= 1.8) score += 24;
  else if (plan.distanceToDipPct <= 3.5) score += 16;
  else if (plan.distanceToDipPct <= 6) score += 8;
  else score -= 8;

  // 3) Quiet accumulation / early volume build
  if (changePct >= -4 && changePct <= 4.5) {
    score += relVolume >= 1.2 ? 16 : 8;
  } else if (changePct > 4.5 && changePct <= 8) {
    score -= 6;
  } else if (changePct > 8 && changePct <= 15) {
    score -= 18;
  } else if (changePct > 15) {
    score -= 30;
  }

  // 4) Penalize stocks already sitting near resistance / Sell High
  if (plan.nearHigh) score -= 18;

  // 5) Real verified live news & social catalyst score
  if (newsScore > 0) score += Math.min(18, Math.round(newsScore / 3.5));
  else if (newsScore < 0) score += Math.max(-24, Math.round(newsScore / 2.5));
  if (hasDilutionRisk) score -= 25;

  // 6) Risk/reward quality
  score += Math.min(10, Math.max(0, Math.round(plan.riskRewardRatio * 3)));

  const setupScore = Math.max(0, Math.min(100, Math.round(score)));
  const stage: 'At Dip' | 'Early' | 'Building' | 'Extended' =
    changePct >= 8 || plan.nearHigh
      ? 'Extended'
      : plan.nearDip
      ? 'At Dip'
      : changePct >= -3.5 && changePct <= 3.5
      ? 'Early'
      : 'Building';

  return { setupScore, stage };
}

function computePlan(
  priceEur: number,
  candles: CandlePoint[],
  volatilityHintPct?: number,
  newsScore = 0
) {
  const safePrice = Math.max(priceEur, 0.01);
  let atr: number | null = null;
  let swingLow = safePrice * 0.94;
  let swingHigh = safePrice * 1.1;

  if (candles.length >= 8) {
    const trs: number[] = [];
    for (let i = 1; i < candles.length; i++) {
      const prev = candles[i - 1];
      const curr = candles[i];
      trs.push(
        Math.max(
          curr.high - curr.low,
          Math.abs(curr.high - prev.close),
          Math.abs(curr.low - prev.close)
        )
      );
    }
    const slice = trs.slice(-24);
    atr = slice.reduce((a, b) => a + b, 0) / slice.length;

    // Multi-day structural support (dip) & resistance (high)
    const lookback = candles.slice(-80);
    const lowsSorted = lookback.map((c) => c.low).filter((v) => v > 0).sort((a, b) => a - b);
    const highsSorted = lookback.map((c) => c.high).filter((v) => v > 0).sort((a, b) => b - a);
    const q15Idx = Math.min(lowsSorted.length - 1, Math.floor(lowsSorted.length * 0.15));
    const q10HighIdx = Math.min(highsSorted.length - 1, Math.floor(highsSorted.length * 0.1));
    if (lowsSorted.length > 0) swingLow = lowsSorted[q15Idx];
    if (highsSorted.length > 0) swingHigh = highsSorted[q10HighIdx];
  }

  const fallbackVol = safePrice * Math.min(Math.max((volatilityHintPct ?? 5.5) / 100, 0.03), 0.14);
  const vol = atr && atr > 0 ? Math.min(Math.max(atr * 2.2, safePrice * 0.025), safePrice * 0.15) : fallbackVol;

  // Buy Dip: anchor near structural support, capped reasonably below live price (or at price if already sitting on support)
  let rawDip = Math.min(swingLow * 1.01, safePrice * 0.995);
  rawDip = Math.max(rawDip, safePrice * 0.84);
  const buyDipEur = roundPrice(rawDip);

  // News factor modestly adjusts Sell High resistance headroom (-5% to +6%)
  const newsMult = 1 + Math.max(-0.05, Math.min(0.06, newsScore / 1500));
  const baseHigh = Math.max(swingHigh * 0.99, safePrice + vol * 1.4, buyDipEur * 1.055);
  const sellHighEur = roundPrice(Math.min(baseHigh * newsMult, buyDipEur * 1.48));
  const target2Eur = roundPrice(Math.max(sellHighEur + vol * 1.1, sellHighEur * 1.06));
  const stopLossEur = roundPrice(Math.max(buyDipEur - vol * 0.65, buyDipEur * 0.88));

  const spreadEur = Math.max(0, roundPrice(sellHighEur - buyDipEur));
  const spreadPct = buyDipEur > 0 ? Math.round(((sellHighEur - buyDipEur) / buyDipEur) * 1000) / 10 : 0;
  const distanceToDipPct = buyDipEur > 0 ? Math.round(((safePrice - buyDipEur) / buyDipEur) * 1000) / 10 : 0;

  const riskPct = ((buyDipEur - stopLossEur) / Math.max(buyDipEur, 0.0001)) * 100;
  const reward1Pct = ((sellHighEur - safePrice) / safePrice) * 100;
  const reward2Pct = ((target2Eur - safePrice) / safePrice) * 100;

  return {
    entryEur: roundPrice(safePrice),
    buyDipEur,
    sellHighEur,
    stopLossEur,
    target1Eur: sellHighEur,
    target2Eur,
    spreadEur,
    spreadPct,
    distanceToDipPct,
    nearDip: distanceToDipPct <= 2.8,
    nearHigh: safePrice >= sellHighEur * 0.96,
    riskPct: Math.round(riskPct * 10) / 10,
    reward1Pct: Math.round(reward1Pct * 10) / 10,
    reward2Pct: Math.round(reward2Pct * 10) / 10,
    riskRewardRatio: riskPct > 0 ? Math.round((spreadPct / riskPct) * 100) / 100 : 0,
  };
}

function buildQuoteAndCandlesFromYahoo(
  symbol: string,
  result: any,
  fx: { eurPerUsd: number; eurPerGbp: number }
): { quote: StockQuoteServer; candles: CandlePoint[] } {
  const meta = result?.meta || {};
  const currency = String(meta.currency || 'USD');
  const mult = currencyToEurMultiplier(currency, fx);

  const timestamps: number[] = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const q = result?.indicators?.quote?.[0] || {};
  const opens: Array<number | null> = Array.isArray(q.open) ? q.open : [];
  const highs: Array<number | null> = Array.isArray(q.high) ? q.high : [];
  const lows: Array<number | null> = Array.isArray(q.low) ? q.low : [];
  const closes: Array<number | null> = Array.isArray(q.close) ? q.close : [];
  const volumes: Array<number | null> = Array.isArray(q.volume) ? q.volume : [];

  const candles: CandlePoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    if (o == null || h == null || l == null || c == null) continue;
    if (!Number.isFinite(o) || !Number.isFinite(c) || c <= 0) continue;
    candles.push({
      time: Math.floor(timestamps[i]),
      open: roundPrice(o * mult),
      high: roundPrice(h * mult),
      low: roundPrice(l * mult),
      close: roundPrice(c * mult),
      volume: Math.max(0, Math.round(Number(volumes[i] || 0))),
    });
  }

  const lastCandle = candles[candles.length - 1];
  const priceNative = Number(meta.regularMarketPrice ?? (lastCandle ? lastCandle.close / mult : 0));
  const priceEur = roundPrice(priceNative * mult);

  let prevCloseEur = 0;
  if (candles.length > 1) {
    const lastDayStr = new Date(candles[candles.length - 1].time * 1000).toISOString().slice(0, 10);
    for (let i = candles.length - 2; i >= 0; i--) {
      const dayStr = new Date(candles[i].time * 1000).toISOString().slice(0, 10);
      if (dayStr < lastDayStr) {
        prevCloseEur = candles[i].close;
        break;
      }
    }
  }
  const metaPrevClose = Number(meta.regularMarketPreviousClose ?? meta.previousClose);
  if (Number.isFinite(metaPrevClose) && metaPrevClose > 0) {
    prevCloseEur = roundPrice(metaPrevClose * mult);
  } else if (prevCloseEur <= 0) {
    const fallbackPrev = Number(meta.chartPreviousClose ?? (candles[0]?.open ? candles[0].open / mult : priceNative));
    prevCloseEur = roundPrice(fallbackPrev * mult);
  }

  const changePct = prevCloseEur > 0 ? Math.round(((priceEur - prevCloseEur) / prevCloseEur) * 10000) / 100 : 0;
  const dayHighEur = roundPrice(Number(meta.regularMarketDayHigh ?? (lastCandle ? lastCandle.high / mult : priceNative)) * mult);
  const dayLowEur = roundPrice(Number(meta.regularMarketDayLow ?? (lastCandle ? lastCandle.low / mult : priceNative)) * mult);
  const volume = Math.max(0, Math.round(Number(meta.regularMarketVolume ?? 0)));

  let avgVolume = Number(meta.averageDailyVolume10Day || meta.averageDailyVolume3Month || 0);
  if (!Number.isFinite(avgVolume) || avgVolume <= 0) {
    const dayTotals = new Map<string, number>();
    for (const c of candles) {
      const dayKey = new Date(c.time * 1000).toISOString().slice(0, 10);
      dayTotals.set(dayKey, (dayTotals.get(dayKey) || 0) + c.volume);
    }
    const vals = Array.from(dayTotals.values()).filter((v) => v > 0);
    avgVolume = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : Math.max(volume, 1);
  }
  const relVolume = avgVolume > 0 ? Math.round((volume / avgVolume) * 100) / 100 : 1;

  const stateRaw = String(meta.marketState || '').toUpperCase();
  const marketState: StockQuoteServer['marketState'] =
    stateRaw === 'PRE' || stateRaw === 'PREPRE'
      ? 'PRE'
      : stateRaw === 'REGULAR'
      ? 'REGULAR'
      : stateRaw === 'POST' || stateRaw === 'POSTPOST'
      ? 'POST'
      : stateRaw === 'CLOSED'
      ? 'CLOSED'
      : 'UNKNOWN';

  const universe = UNIVERSE_MAP.get(symbol);
  const anomalyTags: string[] = [];
  if (Math.abs(changePct) >= 8) anomalyTags.push('High Move');
  else if (Math.abs(changePct) >= 4) anomalyTags.push('Active Swing');
  if (relVolume >= 2) anomalyTags.push('Volume Spike');
  else if (relVolume >= 1.35) anomalyTags.push('Rising Vol');
  if (marketState === 'PRE') anomalyTags.push('Pre-Market');
  if (marketState === 'POST') anomalyTags.push('After-Hours');
  if (priceEur <= 5) anomalyTags.push('Under €5');

  const intel = getTickerIntel(symbol);
  const newsBoost = intel.score >= 15 ? Math.min(18, Math.round(intel.score / 4)) : intel.score <= -15 ? Math.max(-18, Math.round(intel.score / 4)) : 0;
  const momentumScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        Math.max(0, changePct * 3.2) +
          Math.min(30, relVolume * 12) +
          (Math.abs(dayHighEur - dayLowEur) / Math.max(priceEur, 0.01)) * 160 +
          newsBoost
      )
    )
  );

  const plan = computePlan(priceEur, candles, undefined, intel.score);
  const { setupScore, stage } = computeSetupScore({
    changePct,
    relVolume,
    newsScore: intel.score,
    hasDilutionRisk: intel.hasDilutionRisk,
    plan,
  });
  const exchangeName = String(meta.exchangeName || meta.fullExchangeName || 'US');
  const baseRisk =
    universe?.baseRisk ||
    (priceEur < 3 || Math.abs(changePct) > 10 ? 'Extreme' : priceEur < 10 ? 'High' : 'Moderate');
  const riskRating: StockQuoteServer['riskRating'] = intel.hasDilutionRisk ? 'Extreme' : baseRisk;

  const high52wNative = Number(meta.fiftyTwoWeekHigh);
  const low52wNative = Number(meta.fiftyTwoWeekLow);
  const high52wEur = Number.isFinite(high52wNative) && high52wNative > 0 ? roundPrice(high52wNative * mult) : null;
  const low52wEur = Number.isFinite(low52wNative) && low52wNative > 0 ? roundPrice(low52wNative * mult) : null;
  const upside52wPct =
    high52wEur && priceEur > 0 ? Math.round(((high52wEur - priceEur) / priceEur) * 1000) / 10 : null;

  const quote: StockQuoteServer = {
    symbol,
    name: String(meta.shortName || meta.longName || universe?.fallbackName || symbol).slice(0, 60),
    exchange: exchangeName,
    region: detectRegion(symbol, exchangeName, currency),
    sector: universe?.sector || 'Small-Cap',
    currency,
    priceNative: roundPrice(priceNative),
    priceEur,
    prevCloseEur,
    changeEur: Math.round((priceEur - prevCloseEur) * 10000) / 10000,
    changePct,
    prePostPriceEur: null,
    prePostChangePct: null,
    dayHighEur,
    dayLowEur,
    volume,
    avgVolume: Math.round(avgVolume),
    relVolume,
    marketCapEur: null,
    marketState,
    t212Status: universe?.t212Status || 'Check T212',
    riskRating,
    riskNote:
      intel.hasDilutionRisk
        ? 'Recent news mentions offering/dilution/halt risk — use strict stops.'
        : universe?.riskNote ||
          'Smaller equities under €20 can gap abruptly on news or share offerings. Confirm spread and T212 availability before trading.',
    anomalyTags,
    momentumScore,
    setupScore,
    stage,
    newsSentiment: intel.sentiment,
    newsScore: intel.score,
    newsCount: intel.newsCount,
    socialMentions: intel.socialMentions,
    topHeadline: intel.topHeadline,
    topHeadlineUrl: intel.topHeadlineUrl,
    driverLabel: intel.driverLabel,
    newsPublisher: intel.newsPublisher,
    high52wEur,
    low52wEur,
    upside52wPct,
    ...computeAnalystFields(symbol, priceNative, priceEur, mult),
    ...computeShortTermFields(symbol, priceEur, dayHighEur, dayLowEur, mult),
    plan,
    updatedAt: Date.now(),
    dataSource: 'live_yahoo',
  };

  return { quote, candles };
}

function buildQuoteFromScreenerItem(
  item: DiscoveredScreenerItem,
  fx: { eurPerUsd: number; eurPerGbp: number }
): StockQuoteServer {
  const mult = currencyToEurMultiplier(item.currency, fx);
  const priceEur = roundPrice(item.priceNative * mult);
  const prevCloseEur = roundPrice((item.prevCloseNative || item.priceNative) * mult);
  const dayHighEur = roundPrice((item.dayHighNative || item.priceNative) * mult);
  const dayLowEur = roundPrice((item.dayLowNative || item.priceNative) * mult);
  const changePct = Math.round(item.changePct * 100) / 100;
  const avgVol = Math.max(item.avgVolume || 0, 1);
  const relVolume = item.avgVolume >= 10_000 ? Math.min(99, Math.round((item.volume / avgVol) * 100) / 100) : 1;
  const marketCapEur = item.marketCap && item.marketCap > 0 ? Math.round(item.marketCap * mult) : null;
  const universe = UNIVERSE_MAP.get(item.symbol);
  const rangePct = priceEur > 0 ? (Math.abs(dayHighEur - dayLowEur) / priceEur) * 100 : 4.5;

  const anomalyTags: string[] = [item.sourceTag];
  if (relVolume >= 2) anomalyTags.push('Volume Spike');
  else if (relVolume >= 1.3) anomalyTags.push('Rising Vol');
  if (priceEur <= 5) anomalyTags.push('Under €5');

  const intel = getTickerIntel(item.symbol);
  const newsBoost = intel.score >= 15 ? Math.min(18, Math.round(intel.score / 4)) : intel.score <= -15 ? Math.max(-18, Math.round(intel.score / 4)) : 0;
  const momentumScore = Math.max(
    0,
    Math.min(100, Math.round(Math.max(0, changePct * 3.2) + Math.min(30, relVolume * 12) + rangePct * 1.6 + newsBoost))
  );

  const plan = computePlan(priceEur, [], rangePct, intel.score);
  const { setupScore, stage } = computeSetupScore({
    changePct,
    relVolume,
    newsScore: intel.score,
    hasDilutionRisk: intel.hasDilutionRisk,
    plan,
  });
  const baseRisk =
    universe?.baseRisk ||
    (priceEur < 3 || Math.abs(changePct) > 10 ? 'Extreme' : priceEur < 10 ? 'High' : 'Moderate');
  const riskRating: StockQuoteServer['riskRating'] = intel.hasDilutionRisk ? 'Extreme' : baseRisk;

  const high52wEur = item.high52wNative && item.high52wNative > 0 ? roundPrice(item.high52wNative * mult) : null;
  const low52wEur = item.low52wNative && item.low52wNative > 0 ? roundPrice(item.low52wNative * mult) : null;
  const upside52wPct =
    high52wEur && priceEur > 0 ? Math.round(((high52wEur - priceEur) / priceEur) * 1000) / 10 : null;

  return {
    symbol: item.symbol,
    name: item.name.slice(0, 60) || universe?.fallbackName || item.symbol,
    exchange: item.exchange || 'US',
    region: detectRegion(item.symbol, item.exchange || 'US', item.currency || 'USD'),
    sector: universe?.sector || (item.sourceTag === 'Small-Cap' ? 'Small-Cap' : 'Equity'),
    currency: item.currency || 'USD',
    priceNative: roundPrice(item.priceNative),
    priceEur,
    prevCloseEur,
    changeEur: Math.round((priceEur - prevCloseEur) * 10000) / 10000,
    changePct,
    prePostPriceEur: null,
    prePostChangePct: null,
    dayHighEur,
    dayLowEur,
    volume: Math.max(0, Math.round(item.volume || 0)),
    avgVolume: Math.round(avgVol),
    relVolume,
    marketCapEur,
    marketState: item.marketState || 'UNKNOWN',
    t212Status:
      universe?.t212Status || (marketCapEur && marketCapEur >= 250_000_000 ? 'Likely Invest' : 'Check T212'),
    riskRating,
    riskNote:
      intel.hasDilutionRisk
        ? 'Recent news mentions offering/dilution/halt risk — use strict stops.'
        : universe?.riskNote ||
          'Verify exact availability, live spread, and share dilution history before placing an order.',
    anomalyTags,
    momentumScore,
    setupScore,
    stage,
    newsSentiment: intel.sentiment,
    newsScore: intel.score,
    newsCount: intel.newsCount,
    socialMentions: intel.socialMentions,
    topHeadline: intel.topHeadline,
    topHeadlineUrl: intel.topHeadlineUrl,
    driverLabel: intel.driverLabel,
    newsPublisher: intel.newsPublisher,
    high52wEur,
    low52wEur,
    upside52wPct,
    ...computeAnalystFields(item.symbol, item.priceNative, priceEur, mult),
    ...computeShortTermFields(item.symbol, priceEur, dayHighEur, dayLowEur, mult),
    plan,
    updatedAt: Date.now(),
    dataSource: 'live_yahoo',
  };
}

async function discoverLiveMarketStocks(): Promise<{
  items: DiscoveredScreenerItem[];
  trendingSymbols: string[];
}> {
  if (Date.now() - discoveryCache.fetchedAt < 30_000 && discoveryCache.items.length > 0) {
    return { items: discoveryCache.items, trendingSymbols: discoveryCache.trendingSymbols };
  }

  const screenerDefs: Array<{ id: string; tag: string; count: number }> = [
    { id: 'small_cap_gainers', tag: 'Small-Cap', count: 25 },
    { id: 'aggressive_small_caps', tag: 'Small-Cap', count: 25 },
    { id: 'most_actives', tag: 'Most Active', count: 25 },
    { id: 'day_gainers', tag: 'Day Gainer', count: 25 },
  ];

  const bySymbol = new Map<string, DiscoveredScreenerItem>();
  let trendingSymbols: string[] = [];

  await Promise.all([
    ...screenerDefs.map(async (def) => {
      try {
        const url = `https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=${def.id}&count=${def.count}`;
        const json = await fetchJsonWithTimeout(url, 6000);
        const rawQuotes: any[] = json?.finance?.result?.[0]?.quotes || [];
        for (const q of rawQuotes) {
          if (q.quoteType && String(q.quoteType).toUpperCase() !== 'EQUITY') continue;
          const sym = sanitizeSymbol(String(q.symbol || ''));
          if (!isValidEquitySymbol(sym)) continue;
          const price = Number(q.regularMarketPrice);
          if (!Number.isFinite(price) || price <= 0) continue;
          const vol = Number(q.regularMarketVolume || 0);
          const avgV = Number(q.averageDailyVolume3Month || q.averageDailyVolume10Day || 0);
          if (vol < 25_000 && avgV < 50_000) continue;
          if (!bySymbol.has(sym)) {
            bySymbol.set(sym, {
              symbol: sym,
              name: String(q.shortName || q.longName || sym),
              exchange: String(q.exchange || 'US'),
              currency: String(q.currency || 'USD'),
              priceNative: price,
              prevCloseNative: Number(q.regularMarketPreviousClose || price),
              changePct: Number(q.regularMarketChangePercent || 0),
              dayHighNative: Number(q.regularMarketDayHigh || price),
              dayLowNative: Number(q.regularMarketDayLow || price),
              high52wNative: Number.isFinite(Number(q.fiftyTwoWeekHigh)) && Number(q.fiftyTwoWeekHigh) > 0 ? Number(q.fiftyTwoWeekHigh) : null,
              low52wNative: Number.isFinite(Number(q.fiftyTwoWeekLow)) && Number(q.fiftyTwoWeekLow) > 0 ? Number(q.fiftyTwoWeekLow) : null,
              volume: vol,
              avgVolume: avgV,
              marketCap: Number.isFinite(Number(q.marketCap)) ? Number(q.marketCap) : null,
              marketState: (() => {
                const raw = String(q.marketState || '').toUpperCase();
                if (raw === 'PRE' || raw === 'PREPRE') return 'PRE';
                if (raw === 'REGULAR') return 'REGULAR';
                if (raw === 'POST' || raw === 'POSTPOST') return 'POST';
                if (raw === 'CLOSED') return 'CLOSED';
                return 'UNKNOWN';
              })(),
              sourceTag: def.tag,
            });
          }
        }
      } catch {
        // continue with other screeners
      }
    }),
    (async () => {
      try {
        const json = await fetchJsonWithTimeout(
          'https://query1.finance.yahoo.com/v1/finance/trending/US',
          5000
        );
        const list: any[] = json?.finance?.result?.[0]?.quotes || [];
        trendingSymbols = list
          .map((x) => sanitizeSymbol(String(x.symbol || '')))
          .filter(isValidEquitySymbol)
          .slice(0, 18);
      } catch {
        // ignore
      }
    })(),
  ]);

  const items = Array.from(bySymbol.values());
  if (items.length > 0 || trendingSymbols.length > 0) {
    discoveryCache = { items, trendingSymbols, fetchedAt: Date.now() };
  }
  return { items: discoveryCache.items, trendingSymbols: discoveryCache.trendingSymbols };
}

async function fetchYahooQuote(
  symbol: string,
  fx: { eurPerUsd: number; eurPerGbp: number }
): Promise<StockQuoteServer | null> {
  const cached = quoteCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < 900) {
    return cached.quote;
  }
  const existing = inFlightQuotes.get(symbol);
  if (existing) return existing;

  const task = (async () => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        symbol
      )}?range=10d&interval=1h&includePrePost=true`;
      const json = await fetchJsonWithTimeout(url, 5000);
      const result = json?.chart?.result?.[0];
      if (!result) return cached?.quote || null;
      const { quote } = buildQuoteAndCandlesFromYahoo(symbol, result, fx);
      if (!quote.priceEur || quote.priceEur <= 0) return cached?.quote || null;
      quoteCache.set(symbol, { quote, fetchedAt: Date.now() });
      return quote;
    } catch {
      return cached?.quote || null;
    } finally {
      inFlightQuotes.delete(symbol);
    }
  })();

  inFlightQuotes.set(symbol, task);
  return task;
}

async function fetchYahooChart(
  symbol: string,
  interval: string,
  fx: { eurPerUsd: number; eurPerGbp: number }
): Promise<{ quote: StockQuoteServer; candles: CandlePoint[] }> {
  const rangeMap: Record<string, string> = {
    '1m': '1d',
    '5m': '5d',
    '15m': '5d',
    '1h': '1mo',
    '1d': '6mo',
  };
  const safeInterval = rangeMap[interval] ? interval : '5m';
  const range = rangeMap[safeInterval];
  const cacheKey = `${symbol}:${safeInterval}`;
  const cached = chartCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < 2500) {
    return { quote: cached.quote, candles: cached.candles };
  }
  const existing = inFlightCharts.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        symbol
      )}?range=${range}&interval=${safeInterval}&includePrePost=${safeInterval === '1d' ? 'false' : 'true'}`;
      const json = await fetchJsonWithTimeout(url, 6000);
      const result = json?.chart?.result?.[0];
      if (!result) {
        if (cached) return { quote: cached.quote, candles: cached.candles };
        throw new Error(`No market data returned for ${symbol}`);
      }
      const built = buildQuoteAndCandlesFromYahoo(symbol, result, fx);
      chartCache.set(cacheKey, { ...built, fetchedAt: Date.now() });
      quoteCache.set(symbol, { quote: built.quote, fetchedAt: Date.now() });
      return built;
    } finally {
      inFlightCharts.delete(cacheKey);
    }
  })();

  inFlightCharts.set(cacheKey, task);
  return task;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;
  async function run() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function classifyHeadlineSentiment(text: string): 'Bullish' | 'Neutral' | 'Bearish' {
  const t = text.toLowerCase();
  const bullWords = ['surge', 'jump', 'soar', 'rally', 'beat', 'approval', 'contract', 'deal', 'upgrade', 'breakout', 'record', 'growth', 'profit', 'launch', 'win', 'buy', 'boost', 'partnership'];
  const bearWords = ['drop', 'plunge', 'fall', 'miss', 'offering', 'dilution', 'lawsuit', 'downgrade', 'cut', 'loss', 'recall', 'halt', 'delay', 'crash', 'probe', 'sell', 'warning'];
  let score = 0;
  for (const w of bullWords) if (t.includes(w)) score += 1;
  for (const w of bearWords) if (t.includes(w)) score -= 1;
  if (score > 0) return 'Bullish';
  if (score < 0) return 'Bearish';
  return 'Neutral';
}

interface ParsedRssItem {
  title: string;
  link: string;
  publisher: string;
  publishedAt: string;
  sourceType: 'News' | 'Social' | 'Filing';
  sentiment: 'Bullish' | 'Neutral' | 'Bearish';
}

function parseRssItems(xml: string, fallbackPublisher: string, maxItems = 12): ParsedRssItem[] {
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  return itemMatches
    .slice(0, maxItems)
    .map((block) => {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const pubDateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/);
      const title = decodeHtmlEntities(titleMatch?.[1] || '');
      const link = decodeHtmlEntities(linkMatch?.[1] || '');
      const publisher = decodeHtmlEntities(sourceMatch?.[1] || fallbackPublisher);
      const publishedAt = pubDateMatch?.[1]?.trim() || new Date().toUTCString();
      const lower = title.toLowerCase();
      const sourceType: 'News' | 'Social' | 'Filing' =
        lower.includes('8-k') || lower.includes('10-q') || lower.includes('sec') || lower.includes('offering')
          ? 'Filing'
          : lower.includes('reddit') || lower.includes('stocktwits') || lower.includes('wallstreetbets') || lower.includes('pennystocks') || lower.includes('retail') || lower.includes('meme')
          ? 'Social'
          : 'News';
      return {
        title,
        link: /^https?:\/\//i.test(link) ? link : '',
        publisher,
        publishedAt,
        sourceType,
        sentiment: classifyHeadlineSentiment(title),
      };
    })
    .filter((n) => n.title.length > 0);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
function parseJsonBody(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Buffer.isBuffer(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string' || Buffer.isBuffer(raw)) {
    try {
      const parsed = JSON.parse(raw.toString('utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

const jsonParser = express.json({ limit: '1mb' });
app.use((req, res, next) => {
  // Vercel serverless may pre-parse JSON req.body before invoking the handler.
  if (req.body !== undefined && req.body !== null) {
    req.body = parseJsonBody(req.body);
    next();
    return;
  }
  jsonParser(req, res, next);
});

// Security headers (iframe-safe — do NOT set X-Frame-Options)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Download-Options', 'noopen');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (req.secure || forwardedProto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (req.path.startsWith('/api/auth') || req.path.startsWith('/api/ai')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
});

// Enforce same-origin on state-changing browser API calls (prevents CSRF)
app.use('/api', (req, res, next) => {
  if (
    req.path === '/ai/cron' ||
    req.method === 'GET' ||
    req.method === 'HEAD' ||
    req.method === 'OPTIONS'
  ) {
    next();
    return;
  }
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (!originHeader) {
    next();
    return;
  }
  try {
    const originHost = new URL(originHeader).host.toLowerCase();
    const expectedHosts = new Set<string>();
    const rawHost = String(req.headers.host || '').split(',')[0].trim().toLowerCase();
    const rawFwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    if (rawHost) expectedHosts.add(rawHost);
    if (rawFwdHost) expectedHosts.add(rawFwdHost);
    if (expectedHosts.size > 0 && !expectedHosts.has(originHost)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  next();
});

// ---- General API Sliding-Window Rate Limiter (memory-bounded) ----
const apiRateBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneRateMap(map: Map<string, { count: number; resetAt: number }>, now: number, maxSize = 2000) {
  if (map.size < maxSize) return;
  for (const [key, val] of map.entries()) {
    if (val.resetAt <= now) map.delete(key);
  }
}

function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    pruneRateMap(apiRateBuckets, now);
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 80);
    const key = `${bucketName}:${ip}`;
    const entry = apiRateBuckets.get(key);
    if (!entry || entry.resetAt <= now) {
      apiRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= maxRequests) {
      const waitSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(waitSec));
      res.status(429).json({ error: `Rate limit reached. Try again in ${waitSec}s.` });
      return;
    }
    entry.count += 1;
    next();
  };
}

// ---- Server-side Fixed App PIN Auth (async scrypt + timingSafeEqual + revocable HMAC session token) ----
const PIN_REGEX = /^\d{4,8}$/;
const PIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PIN_RATE_WINDOW_MS = 60_000;
const PIN_MAX_FAILS = 5;
const PIN_GLOBAL_WINDOW_MS = 5 * 60_000;
const PIN_GLOBAL_MAX_FAILS = 30;

// Pre-computed salted scrypt verifier for the fixed app access PIN (no plaintext stored).
// Setting process.env.APP_PIN in Secrets automatically overrides this default verifier.
const DEFAULT_PIN_SALT = 'e26cd45595b074362013a3908cad63ef';
const DEFAULT_PIN_HASH = Buffer.from(
  '88dfc63a4ac8a72e59b518110be32329ba11138985dca2c45d5a52311713c03c2bdb4ab94d70abab36b90c0b7a20921a33c2e6b4037fcd2d44c1ce288518a31c',
  'hex'
);
const SESSION_SECRET =
  process.env.APP_SESSION_SECRET ||
  crypto
    .createHmac('sha256', DEFAULT_PIN_HASH)
    .update(`${process.env.APP_PIN || ''}:${process.env.VERCEL_PROJECT_ID || 'bellwatch-session-v1'}`)
    .digest('hex');

const FIREBASE_PROJECT_ID = 'smurfy-sign-g3zd3';
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const pinRateMap = new Map<string, { fails: number; resetAt: number }>();
const globalPinRate = { fails: 0, resetAt: Date.now() + PIN_GLOBAL_WINDOW_MS };
const revokedTokenNonces = new Map<string, number>();

function pruneRevokedTokens(now: number) {
  if (revokedTokenNonces.size < 200) return;
  for (const [nonce, exp] of revokedTokenNonces.entries()) {
    if (exp <= now) revokedTokenNonces.delete(nonce);
  }
}

function hashPinAsync(pin: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(pin, salt, 64, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

async function verifyPinValue(candidate: string): Promise<boolean> {
  const rawEnvPin = (process.env.APP_PIN || '').trim().replace(/^["']|["']$/g, '').trim();
  if (PIN_REGEX.test(rawEnvPin)) {
    const salt = 'bellwatch_env_salt_v1';
    const [expected, actual] = await Promise.all([
      hashPinAsync(rawEnvPin, salt),
      hashPinAsync(candidate, salt),
    ]);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  }
  const actual = await hashPinAsync(candidate, DEFAULT_PIN_SALT);
  if (actual.length !== DEFAULT_PIN_HASH.length) return false;
  return crypto.timingSafeEqual(DEFAULT_PIN_HASH, actual);
}

function issuePinToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() + PIN_SESSION_TTL_MS, nonce: crypto.randomBytes(12).toString('hex') })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function parseVerifiedPinToken(token: string): { exp: number; nonce: string } | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      exp?: number;
      nonce?: string;
    };
    const now = Date.now();
    if (typeof parsed.exp !== 'number' || parsed.exp <= now) return null;
    const nonce = typeof parsed.nonce === 'string' ? parsed.nonce : '';
    if (!nonce) return null;
    const revokedExp = revokedTokenNonces.get(nonce);
    if (revokedExp && revokedExp > now) return null;
    return { exp: parsed.exp, nonce };
  } catch {
    return null;
  }
}

function verifyPinToken(token: string): boolean {
  return parseVerifiedPinToken(token) !== null;
}

function extractPinToken(req: express.Request): string {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.query.pinToken === 'string') {
    return req.query.pinToken.trim();
  }
  return '';
}

function getRateState(ip: string) {
  const now = Date.now();
  if (pinRateMap.size > 2000) {
    for (const [k, v] of pinRateMap.entries()) {
      if (v.resetAt <= now) pinRateMap.delete(k);
    }
  }
  const entry = pinRateMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    const fresh = { fails: 0, resetAt: now + PIN_RATE_WINDOW_MS };
    pinRateMap.set(ip, fresh);
    return fresh;
  }
  return entry;
}

function requirePinAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const token = extractPinToken(req);
  if (!verifyPinToken(token)) {
    res.status(401).json({ error: 'App is locked. Enter your PIN to continue.' });
    return;
  }
  next();
}

// ---- Cryptographic Firebase ID Token Verifier (RS256 via Google JWKs, zero IAM needed) ----
interface JwkKey {
  kid?: string;
  kty?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

let cachedJwks: { keys: JwkKey[]; expiresAt: number } | null = null;

async function fetchFirebaseJwks(forceRefresh = false): Promise<JwkKey[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJwks && cachedJwks.expiresAt > now) {
    return cachedJwks.keys;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const resp = await fetch(FIREBASE_JWKS_URL, { signal: ctrl.signal });
    if (!resp.ok) throw new Error('Unable to fetch Google token keys');
    const cc = resp.headers.get('cache-control') || '';
    const maxAgeMatch = cc.match(/max-age=(\d+)/i);
    const maxAgeMs = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) * 1000 : 3_600_000;
    const data = (await resp.json()) as { keys?: JwkKey[] };
    const keys = Array.isArray(data.keys) ? data.keys : [];
    cachedJwks = { keys, expiresAt: now + maxAgeMs };
    return keys;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; emailVerified: boolean } | null> {
  if (!idToken || idToken.length > 4096) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email_verified?: boolean;
  };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== FIREBASE_ISSUER || payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_\-]{1,128}$/.test(payload.sub)) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  let keys = await fetchFirebaseJwks(false);
  let jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) {
    keys = await fetchFirebaseJwks(true);
    jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA');
  }
  if (!jwk || !jwk.n || !jwk.e) return null;

  try {
    const publicKey = crypto.createPublicKey({
      key: { kty: 'RSA', n: jwk.n, e: jwk.e },
      format: 'jwk',
    });
    const verified = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${headerB64}.${payloadB64}`),
      publicKey,
      Buffer.from(sigB64, 'base64url')
    );
    if (!verified) return null;
    return {
      uid: payload.sub,
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

function timingSafeSecretMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

app.get('/api/auth/pin-status', (_req, res) => {
  res.json({ configured: true });
});

app.post('/api/auth/pin-verify', async (req, res) => {
  try {
    const now = Date.now();
    if (globalPinRate.resetAt <= now) {
      globalPinRate.fails = 0;
      globalPinRate.resetAt = now + PIN_GLOBAL_WINDOW_MS;
    }
    if (globalPinRate.fails >= PIN_GLOBAL_MAX_FAILS) {
      const waitSec = Math.max(1, Math.ceil((globalPinRate.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(waitSec));
      res.status(429).json({ error: `PIN temporarily locked for safety. Wait ${waitSec}s.` });
      return;
    }

    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 80);
    const rate = getRateState(ip);
    if (rate.fails >= PIN_MAX_FAILS) {
      const waitSec = Math.max(1, Math.ceil((rate.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(waitSec));
      res.status(429).json({ error: `Too many tries. Wait ${waitSec}s and try again.` });
      return;
    }
    const bodyObj = parseJsonBody(req.body);
    const rawPin =
      typeof bodyObj.pin === 'string' || typeof bodyObj.pin === 'number'
        ? String(bodyObj.pin).trim()
        : '';
    const valid = PIN_REGEX.test(rawPin) ? await verifyPinValue(rawPin) : false;
    if (!valid) {
      rate.fails += 1;
      globalPinRate.fails += 1;
      const remaining = Math.max(0, PIN_MAX_FAILS - rate.fails);
      res.status(401).json({
        error: remaining > 0 ? `Wrong PIN. ${remaining} tries left.` : 'Too many tries. Wait 60s.',
      });
      return;
    }
    pinRateMap.delete(ip);
    res.json({ ok: true, token: issuePinToken() });
  } catch (err) {
    console.error('PIN verify error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Unable to verify PIN right now. Please try again.' });
    }
  }
});

app.post('/api/auth/pin-logout', (req, res) => {
  const token = extractPinToken(req);
  const verified = parseVerifiedPinToken(token);
  if (verified) {
    pruneRevokedTokens(Date.now());
    revokedTokenNonces.set(verified.nonce, verified.exp);
  }
  res.json({ ok: true });
});

// Protect all market & scanner endpoints behind the verified PIN token + rate limits
app.use('/api/market', requirePinAuth, createRateLimiter('market', 600, 60_000));
app.use('/api/scanner', requirePinAuth, createRateLimiter('scanner', 40, 60_000));

app.get('/api/market/quotes', async (req, res) => {
  try {
    const maxPriceEur = Math.max(0.5, Math.min(500, Number(req.query.maxPriceEur || 20)));
    const extraSymbolsRaw = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const extraSymbols = extraSymbolsRaw
      .split(',')
      .map(sanitizeSymbol)
      .filter(Boolean)
      .slice(0, 28);

    const [fx, discovered] = await Promise.all([getFxRates(), discoverLiveMarketStocks()]);
    const mergedMap = new Map<string, StockQuoteServer>();

    // First populate fast live screener discoveries (real Yahoo data!)
    for (const item of discovered.items) {
      const q = buildQuoteFromScreenerItem(item, fx);
      if (q.priceEur > 0 && q.priceEur <= maxPriceEur) {
        mergedMap.set(q.symbol, q);
      }
    }

    // Also pull our curated liquid T212 universe + trending + user-requested symbols
    const symbolsToFetch = new Set<string>(SCANNER_UNIVERSE.map((u) => u.symbol));
    for (const s of discovered.trendingSymbols) symbolsToFetch.add(s);
    for (const s of extraSymbols) symbolsToFetch.add(s);

    // Avoid duplicate chart requests for symbols we just pulled fresh from screeners (unless priority)
    const prioritySet = new Set(extraSymbols);
    const allNeeded = Array.from(symbolsToFetch).filter(
      (sym) => prioritySet.has(sym) || !mergedMap.has(sym)
    );

    // Return cached live quotes instantly; refresh every 1.5s when markets are open, 20s when closed
    const nowMs = Date.now();
    const prelimStatus = computeMarketStatus(Array.from(mergedMap.values()));
    const staleAfterMs = prelimStatus.anyRegularOpen ? 1_500 : 20_000;
    const toRefresh: string[] = [];
    for (const sym of allNeeded) {
      const cached = quoteCache.get(sym);
      if (cached && cached.quote.priceEur > 0 && cached.quote.priceEur <= maxPriceEur) {
        mergedMap.set(sym, cached.quote);
      }
      const isStale = !cached || nowMs - cached.fetchedAt >= staleAfterMs;
      if (isStale && (prioritySet.has(sym) || toRefresh.length < 18)) {
        toRefresh.push(sym);
      }
    }

    if (toRefresh.length > 0) {
      const fetched = await mapWithConcurrency(toRefresh.slice(0, 24), 6, (sym) => fetchYahooQuote(sym, fx));
      for (const q of fetched) {
        if (q && q.priceEur > 0 && q.priceEur <= maxPriceEur) {
          mergedMap.set(q.symbol, q);
        }
      }
    }

    const filtered = Array.from(mergedMap.values());
    filtered.sort((a, b) => b.setupScore - a.setupScore || b.plan.reward1Pct - a.plan.reward1Pct);
    const marketStatus = computeMarketStatus(filtered);

    res.json({
      quotes: filtered,
      marketStatus,
      totalScanned: symbolsToFetch.size + discovered.items.length,
      totalReturned: filtered.length,
      excludedAboveMax: 0,
      maxPriceEur,
      eurPerUsd: Math.round(fx.eurPerUsd * 10000) / 10000,
      fxLive: fx.live,
      updatedAt: Date.now(),
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load live market quotes.',
    });
  }
});

app.get('/api/market/chart/:symbol', async (req, res) => {
  try {
    const symbol = sanitizeSymbol(String(req.params.symbol || ''));
    if (!symbol) {
      res.status(400).json({ error: 'Invalid ticker symbol.' });
      return;
    }
    const interval = typeof req.query.interval === 'string' ? req.query.interval : '5m';
    const fx = await getFxRates();
    const [{ quote, candles }] = await Promise.all([
      fetchYahooChart(symbol, interval, fx),
      ensureAnalystTarget(symbol),
      ensureShortTermStats(symbol),
    ]);
    const mult = currencyToEurMultiplier(quote.currency, fx);
    const enrichedQuote: StockQuoteServer = {
      ...quote,
      ...computeAnalystFields(symbol, quote.priceNative, quote.priceEur, mult),
      ...computeShortTermFields(symbol, quote.priceEur, quote.dayHighEur, quote.dayLowEur, mult),
    };
    res.json({
      symbol,
      interval,
      quote: enrichedQuote,
      candles,
      eurPerUsd: Math.round(fx.eurPerUsd * 10000) / 10000,
      fxLive: fx.live,
      updatedAt: Date.now(),
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load candlestick data.',
    });
  }
});

app.get('/api/market/news/:symbol', async (req, res) => {
  const symbol = sanitizeSymbol(String(req.params.symbol || ''));
  if (!symbol) {
    res.status(400).json({ error: 'Invalid ticker symbol.' });
    return;
  }
  try {
    const [yahooRss, googleRss] = await Promise.allSettled([
      fetchTextWithTimeout(
        `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`,
        6000
      ),
      fetchTextWithTimeout(
        `https://news.google.com/rss/search?q=${encodeURIComponent(symbol + ' stock')}&hl=en-US&gl=US&ceid=US:en`,
        6000
      ),
    ]);

    const seen = new Set<string>();
    const combined: ParsedRssItem[] = [];
    for (const [resItem, label] of [
      [yahooRss, 'Yahoo Finance'],
      [googleRss, 'Google News'],
    ] as const) {
      if (resItem.status === 'fulfilled') {
        for (const item of parseRssItems(resItem.value, label, 10)) {
          const key = item.title.toLowerCase().slice(0, 60);
          if (!seen.has(key)) {
            seen.add(key);
            combined.push(item);
          }
        }
      }
    }

    res.json({
      symbol,
      items: combined.slice(0, 12).map((item, idx) => ({ id: `${symbol}_${idx}`, ...item })),
      updatedAt: Date.now(),
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to fetch headline feed right now.',
      items: [],
    });
  }
});

app.get('/api/market/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const rawSymbols = typeof req.query.symbols === 'string' ? req.query.symbols : '';
  const symbols = rawSymbols
    .split(',')
    .map(sanitizeSymbol)
    .filter(Boolean)
    .slice(0, 16);

  if (symbols.length === 0) {
    res.write(`data: ${JSON.stringify({ type: 'ready', quotes: [], ts: Date.now() })}\n\n`);
  }

  let closed = false;
  let ticking = false;
  const isServerless = Boolean(process.env.VERCEL);
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    closed = true;
    clearInterval(intervalId);
    if (timeoutId) clearTimeout(timeoutId);
  };

  let lastPushAtMs = 0;
  const pushTick = async () => {
    if (closed || ticking || symbols.length === 0) return;
    const now = Date.now();
    const st = computeMarketStatus(Array.from(quoteCache.values()).map((c) => c.quote));
    const minIntervalMs = st.anyRegularOpen ? 950 : 15_000;
    if (lastPushAtMs > 0 && now - lastPushAtMs < minIntervalMs) return;
    ticking = true;
    try {
      const fx = await getFxRates();
      const quotes = await mapWithConcurrency(symbols, 6, (sym) => fetchYahooQuote(sym, fx));
      const valid = quotes.filter((q): q is StockQuoteServer => q !== null && q.priceEur > 0);
      lastPushAtMs = Date.now();
      if (!closed && !res.writableEnded && !res.destroyed && valid.length > 0) {
        res.write(`data: ${JSON.stringify({ type: 'quotes', quotes: valid, ts: Date.now() })}\n\n`);
      }
    } catch {
      // keep SSE open for next tick
    } finally {
      ticking = false;
    }
  };

  res.write('retry: 1500\n\n');
  const intervalId = setInterval(() => {
    if (closed) {
      cleanup();
      return;
    }
    void pushTick();
  }, 1000);

  if (isServerless) {
    timeoutId = setTimeout(() => {
      cleanup();
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }, 8_000);
  }

  req.on('close', cleanup);
  req.on('error', cleanup);
  res.on('close', cleanup);
  await pushTick();
});

// Zero-quota, 100% reliable live multi-source web, news, social & screener ingestion endpoint
app.post('/api/scanner/ingest', async (req, res) => {
  try {
    const bodyObj = parseJsonBody(req.body);
    const maxPriceEur = Math.max(1, Math.min(20, Number(bodyObj.maxPriceEur || 20)));
    const focusTopic = typeof bodyObj.focus === 'string' ? bodyObj.focus.trim().slice(0, 100) : '';
    const cacheKey = `${maxPriceEur}:${focusTopic.toLowerCase()}`;
    const cached = ingestCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < 15000) {
      res.json(cached.payload);
      return;
    }

    const [fx, discovered] = await Promise.all([getFxRates(), discoverLiveMarketStocks()]);

    // Collect top sub-€20 candidates across live screeners + curated universe
    const candidateMap = new Map<string, StockQuoteServer>();
    for (const item of discovered.items) {
      const q = buildQuoteFromScreenerItem(item, fx);
      if (q.priceEur > 0 && q.priceEur <= maxPriceEur) {
        candidateMap.set(q.symbol, q);
      }
    }
    for (const entry of SCANNER_UNIVERSE.slice(0, 16)) {
      const cachedQ = quoteCache.get(entry.symbol)?.quote;
      if (cachedQ && cachedQ.priceEur <= maxPriceEur && !candidateMap.has(entry.symbol)) {
        candidateMap.set(entry.symbol, cachedQ);
      }
    }

    const candidates = Array.from(candidateMap.values())
      .sort((a, b) => {
        const scoreA = a.momentumScore + (a.relVolume >= 1.5 ? 20 : 0);
        const scoreB = b.momentumScore + (b.relVolume >= 1.5 ? 20 : 0);
        return scoreB - scoreA;
      })
      .slice(0, 12);

    const tickerBatch = candidates.map((c) => c.symbol).join(',');
    const newsQuery = focusTopic
      ? `(${focusTopic}) stock (earnings OR FDA OR contract OR news) when:2d`
      : `(small cap OR penny stock) (FDA OR contract OR earnings OR upgrade OR launch) when:2d`;
    const socialQuery = focusTopic
      ? `(pennystocks OR wallstreetbets OR stocktwits) ${focusTopic} stock when:3d`
      : `(pennystocks OR wallstreetbets OR stocktwits) trending stock when:3d`;

    const [yahooMultiRss, catalystRss, socialRss] = await Promise.allSettled([
      tickerBatch
        ? fetchTextWithTimeout(
            `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(tickerBatch)}&region=US&lang=en-US`,
            6000
          )
        : Promise.resolve(''),
      fetchTextWithTimeout(
        `https://news.google.com/rss/search?q=${encodeURIComponent(newsQuery)}&hl=en-US&gl=US&ceid=US:en`,
        6000
      ),
      fetchTextWithTimeout(
        `https://news.google.com/rss/search?q=${encodeURIComponent(socialQuery)}&hl=en-US&gl=US&ceid=US:en`,
        6000
      ),
    ]);

    const tickerNews = yahooMultiRss.status === 'fulfilled' ? parseRssItems(yahooMultiRss.value, 'Yahoo Finance', 20) : [];
    const catalystNews = catalystRss.status === 'fulfilled' ? parseRssItems(catalystRss.value, 'Google News', 10) : [];
    const socialNews = socialRss.status === 'fulfilled' ? parseRssItems(socialRss.value, 'Social Web', 8) : [];

    // Fetch real per-ticker headlines in parallel so every card has verifiable live news
    const focusLower = focusTopic.toLowerCase();
    const sortedCandidates = [...candidates].sort((a, b) => {
      if (!focusLower) return 0;
      const aMatch = `${a.symbol} ${a.name} ${a.sector}`.toLowerCase().includes(focusLower) ? 1 : 0;
      const bMatch = `${b.symbol} ${b.name} ${b.sector}`.toLowerCase().includes(focusLower) ? 1 : 0;
      return bMatch - aMatch;
    });
    const top6 = sortedCandidates.slice(0, 6);

    const perTickerNews = await mapWithConcurrency(top6, 6, async (q) => {
      const [yRes, gRes] = await Promise.allSettled([
        fetchTextWithTimeout(
          `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(q.symbol)}&region=US&lang=en-US`,
          4500
        ),
        fetchTextWithTimeout(
          `https://news.google.com/rss/search?q=${encodeURIComponent(
            focusTopic ? `${q.symbol} ${focusTopic} stock` : `${q.symbol} stock news`
          )}&hl=en-US&gl=US&ceid=US:en`,
          4500
        ),
      ]);
      const items: ParsedRssItem[] = [];
      if (yRes.status === 'fulfilled') items.push(...parseRssItems(yRes.value, 'Yahoo Finance', 4));
      if (gRes.status === 'fulfilled') items.push(...parseRssItems(gRes.value, 'Google News', 4));
      return { symbol: q.symbol, items };
    });
    const perTickerMap = new Map<string, ParsedRssItem[]>();
    for (const row of perTickerNews) perTickerMap.set(row.symbol, row.items);

    const allFetchedHeadlines = [
      ...tickerNews,
      ...catalystNews,
      ...socialNews,
      ...perTickerNews.flatMap((r) => r.items),
    ];

    const anomalies = top6.map((q) => {
      const symLower = q.symbol.toLowerCase();
      const firstWord = q.name.toLowerCase().split(/[\s,]+/)[0];
      const directItems = perTickerMap.get(q.symbol) || [];
      const broadMatched = [...tickerNews, ...catalystNews, ...socialNews].filter((h) => {
        const lower = h.title.toLowerCase();
        return (
          new RegExp(`\\b${symLower.replace(/[^a-z0-9]/g, '')}\\b`, 'i').test(h.title) ||
          (firstWord.length >= 4 && lower.includes(firstWord))
        );
      });
      const seenH = new Set<string>();
      const matchedHeadlines: ParsedRssItem[] = [];
      for (const h of [...directItems, ...broadMatched]) {
        const key = h.title.toLowerCase().slice(0, 60);
        if (!seenH.has(key)) {
          seenH.add(key);
          matchedHeadlines.push(h);
        }
      }

      const bestHeadline = focusLower
        ? matchedHeadlines.find((h) => h.title.toLowerCase().includes(focusLower)) || matchedHeadlines[0]
        : matchedHeadlines[0];
      const isEarly = q.changePct >= -2 && q.changePct <= 2.5;
      const sentiment: 'Bullish' | 'Mixed' | 'Bearish' = bestHeadline
        ? bestHeadline.sentiment === 'Bullish'
          ? 'Bullish'
          : bestHeadline.sentiment === 'Bearish'
          ? 'Bearish'
          : 'Mixed'
        : q.changePct >= 3
        ? 'Bullish'
        : q.changePct <= -3
        ? 'Bearish'
        : 'Mixed';

      const riskWarnings: string[] = [];
      if (q.priceEur < 2) riskWarnings.push('Sub-€2 volatility & wide spread');
      if (q.changePct >= 8) riskWarnings.push('Already extended — pullback risk');
      if (q.relVolume >= 2) riskWarnings.push(`Unusual volume (${q.relVolume.toFixed(1)}x)`);
      if (riskWarnings.length === 0) riskWarnings.push(q.riskRating === 'Extreme' ? 'Fast intraday reversals' : 'Standard small-cap swings');

      const sourcesChecked = ['Yahoo Screeners', 'Yahoo Finance RSS', 'Google News'];
      if (matchedHeadlines.some((h) => h.sourceType === 'Social')) sourcesChecked.push('Reddit / Stocktwits');

      return {
        symbol: q.symbol,
        companyName: q.name,
        estimatedPriceEur: q.priceEur,
        catalystHeadline: bestHeadline
          ? bestHeadline.title.slice(0, 160)
          : isEarly
          ? `${q.symbol} trading near ${q.priceEur.toFixed(2)} € (${q.relVolume.toFixed(2)}x avg volume)`
          : `${q.symbol} ${q.changePct >= 0 ? 'up' : 'down'} ${Math.abs(q.changePct).toFixed(2)}% on ${q.relVolume.toFixed(2)}x normal volume`,
        sourceSummary: bestHeadline
          ? `Reported by ${bestHeadline.publisher} · Live price €${q.priceEur.toFixed(q.priceEur < 1 ? 4 : 2)} (${q.changePct >= 0 ? '+' : ''}${q.changePct.toFixed(2)}%).`
          : `Active in live ${q.anomalyTags.join(', ')} feeds · Range today €${q.dayLowEur.toFixed(2)} – €${q.dayHighEur.toFixed(2)}.`,
        sourcesChecked,
        sentiment,
        riskLevel: q.riskRating,
        riskWarnings: riskWarnings.slice(0, 2),
        t212Note: `${q.t212Status} · ${q.exchange}`,
        exitIdea: `Safety stop €${q.plan.stopLossEur} · Goal 1 €${q.plan.target1Eur} · Goal 2 €${q.plan.target2Eur}`,
        citationUrls: (bestHeadline?.link ? [bestHeadline.link, ...matchedHeadlines.map((h) => h.link)] : matchedHeadlines.map((h) => h.link))
          .filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx)
          .slice(0, 2),
      };
    });

    const sourceList: Array<{ url: string; title?: string }> = [];
    const seenUrls = new Set<string>();
    for (const h of [...catalystNews, ...socialNews, ...allFetchedHeadlines]) {
      if (h.link && !seenUrls.has(h.link)) {
        seenUrls.add(h.link);
        sourceList.push({ url: h.link, title: h.title.slice(0, 90) });
      }
      if (sourceList.length >= 12) break;
    }

    const activeNames = anomalies.slice(0, 3).map((a) => a.symbol).join(', ');
    const payload = {
      scannedAt: new Date().toISOString(),
      marketBrief:
        anomalies.length > 0
          ? `${candidates.length} active stocks under €${maxPriceEur}${activeNames ? ` led by ${activeNames}` : ''} matched with ${allFetchedHeadlines.length} live news & social headlines.`
          : `Checked live screeners & news feeds under €${maxPriceEur}.`,
      anomalies,
      sources: sourceList,
      eurPerUsd: Math.round(fx.eurPerUsd * 10000) / 10000,
    };

    ingestCache.set(cacheKey, { payload, fetchedAt: Date.now() });
    res.json(payload);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Live feed scan failed.',
    });
  }
});

// ---- Persistent 24/7 Server-Side AI Trading Engine ----
type ServerAiStrategy = 'scalp5' | 'conservative' | 'balanced' | 'aggressive';
type ServerAiHoldHorizon = 'SCALP' | 'HOLD_1H';

interface ServerAiPosition {
  id: string;
  symbol: string;
  name: string;
  status: 'open' | 'closed';
  shares: number;
  entryPriceEur: number;
  stopLossEur: number;
  target1Eur: number;
  target2Eur: number;
  peakPriceEur: number;
  exitPriceEur?: number;
  realizedPnlEur?: number;
  holdHorizon: ServerAiHoldHorizon;
  holdLabel: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
  closedAtMs?: number;
}

interface ServerAiLogEntry {
  id: string;
  timeMs: number;
  action: 'BUY' | 'SELL' | 'INFO';
  symbol: string;
  priceEur: number;
  amountEur?: number;
  pnlEur?: number;
  reason: string;
}

interface PendingAiOrderServer {
  id: string;
  symbol: string;
  name: string;
  mode: 'AI' | 'MANUAL';
  reservedEur: number;
  estimatedPriceEur: number;
  stopLossEur?: number;
  target1Eur?: number;
  target2Eur?: number;
  notes?: string;
  createdAtMs: number;
}

interface ServerAiAccountState {
  accountKey: string;
  ownerId: string;
  label: string;
  createdAtMs: number;
  enabled: boolean;
  strategy: ServerAiStrategy;
  maxOpenPositions?: number;
  startingBalanceEur: number;
  cashBalanceEur: number;
  realizedPnlEur: number;
  tradesCount: number;
  winsCount: number;
  lossesCount: number;
  startedAtMs: number | null;
  stoppedAtMs: number | null;
  lastBuyAtMs: number;
  lastTickAtMs: number | null;
  totalTicks: number;
  stateUpdatedAtMs?: number;
  lastStatusMsg: string | null;
  pendingOrders: PendingAiOrderServer[];
  openPositions: ServerAiPosition[];
  closedPositions: ServerAiPosition[];
  logs: ServerAiLogEntry[];
}

const SERVER_AI_STRATEGY_CONFIG: Record<
  ServerAiStrategy,
  {
    label: string;
    minScoreToBuy: number;
    maxOpenPositions: number;
    allocationPct: number;
    allowExtremeRisk: boolean;
    stopLossPct: number;
    takeProfitPct: number;
    breakevenArmPct: number;
    breakevenFloorPct: number;
    trailingArmPct: number;
    trailingDropPct: number;
    buyCooldownMs: number;
    dailyTargetPct: number;
    drawdownBrakePct: number;
  }
> = {
  scalp5: {
    label: '5%+ Target',
    minScoreToBuy: 50,
    maxOpenPositions: 10,
    allocationPct: 0.1,
    allowExtremeRisk: false,
    stopLossPct: 2.2,
    takeProfitPct: 5.5,
    breakevenArmPct: 3.0,
    breakevenFloorPct: 0.8,
    trailingArmPct: 5.5,
    trailingDropPct: 0.7,
    buyCooldownMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -100,
  },
  conservative: {
    label: 'Steady 5%',
    minScoreToBuy: 56,
    maxOpenPositions: 10,
    allocationPct: 0.1,
    allowExtremeRisk: false,
    stopLossPct: 2.0,
    takeProfitPct: 5.0,
    breakevenArmPct: 2.8,
    breakevenFloorPct: 0.7,
    trailingArmPct: 5.3,
    trailingDropPct: 0.65,
    buyCooldownMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -100,
  },
  balanced: {
    label: 'Balanced 5–6%',
    minScoreToBuy: 52,
    maxOpenPositions: 10,
    allocationPct: 0.1,
    allowExtremeRisk: true,
    stopLossPct: 2.5,
    takeProfitPct: 6.0,
    breakevenArmPct: 3.2,
    breakevenFloorPct: 0.8,
    trailingArmPct: 5.8,
    trailingDropPct: 0.8,
    buyCooldownMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -100,
  },
  aggressive: {
    label: 'Fast Movers 5–7.5%',
    minScoreToBuy: 46,
    maxOpenPositions: 10,
    allocationPct: 0.1,
    allowExtremeRisk: true,
    stopLossPct: 3.0,
    takeProfitPct: 7.5,
    breakevenArmPct: 3.5,
    breakevenFloorPct: 0.9,
    trailingArmPct: 6.2,
    trailingDropPct: 0.95,
    buyCooldownMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -100,
  },
};

function sanitizeMaxOpenPositions(raw: unknown): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return 10;
  return Math.max(1, Math.min(10, n));
}

function getEffectiveMaxOpenPositions(acct: ServerAiAccountState): number {
  return sanitizeMaxOpenPositions(acct.maxOpenPositions ?? 10);
}

function getEffectiveAllocationPct(acct: ServerAiAccountState): number {
  return 1 / getEffectiveMaxOpenPositions(acct);
}

const VALID_AI_STRATEGIES = new Set<ServerAiStrategy>([
  'scalp5',
  'conservative',
  'balanced',
  'aggressive',
]);

const AI_STATE_FILE = process.env.VERCEL
  ? '/tmp/balt-ai-state.json'
  : path.resolve(process.cwd(), 'data', 'balt-ai-state.json');

const aiAccounts = new Map<string, ServerAiAccountState>();
let aiStateLoaded = false;
let aiLoopRunning = false;
let aiLoopIntervalId: ReturnType<typeof setInterval> | null = null;

function roundMoney2(n: number): number {
  return Math.round(n * 100) / 100;
}

const AI_OWNER_KEY_RE = /^u_[a-zA-Z0-9_\-]{1,128}$/;

function createFreshAiAccount(
  accountKey: string,
  startingBalanceEur = 100
): ServerAiAccountState {
  const cleanBalance = Math.max(1, Math.min(10_000_000, roundMoney2(startingBalanceEur)));
  return {
    accountKey,
    ownerId: accountKey,
    label: 'Demo Account',
    createdAtMs: Date.now(),
    enabled: false,
    strategy: 'scalp5',
    maxOpenPositions: 10,
    startingBalanceEur: cleanBalance,
    cashBalanceEur: cleanBalance,
    realizedPnlEur: 0,
    tradesCount: 0,
    winsCount: 0,
    lossesCount: 0,
    startedAtMs: null,
    stoppedAtMs: null,
    lastBuyAtMs: 0,
    lastTickAtMs: null,
    totalTicks: 0,
    stateUpdatedAtMs: Date.now(),
    lastStatusMsg: null,
    pendingOrders: [],
    openPositions: [],
    closedPositions: [],
    logs: [],
  };
}

function loadAiStateFromDisk() {
  if (aiStateLoaded) return;
  aiStateLoaded = true;
  try {
    if (!fs.existsSync(AI_STATE_FILE)) return;
    const raw = fs.readFileSync(AI_STATE_FILE, 'utf8');
    if (!raw || raw.length > 5_000_000) return;
    const parsed = JSON.parse(raw) as { accounts?: Record<string, ServerAiAccountState> };
    if (!parsed || typeof parsed !== 'object' || !parsed.accounts) return;
    for (const [k, acct] of Object.entries(parsed.accounts)) {
      // Strictly one canonical account per owner (ignore any old multi-account test keys)
      if (!AI_OWNER_KEY_RE.test(k)) continue;
      if (!acct || typeof acct !== 'object') continue;
      const strategy: ServerAiStrategy = VALID_AI_STRATEGIES.has(acct.strategy) ? acct.strategy : 'scalp5';
      aiAccounts.set(k, {
        ...createFreshAiAccount(k, Number(acct.startingBalanceEur) || 100),
        ...acct,
        accountKey: k,
        ownerId: k,
        label: 'Demo Account',
        createdAtMs: Number(acct.createdAtMs) || Date.now(),
        enabled: Boolean(acct.enabled),
        strategy,
        maxOpenPositions: sanitizeMaxOpenPositions(acct.maxOpenPositions ?? 10),
        pendingOrders: Array.isArray(acct.pendingOrders)
          ? acct.pendingOrders
              .map(sanitizeHydratedPendingOrder)
              .filter((o): o is PendingAiOrderServer => o !== null)
              .slice(0, 20)
          : [],
        openPositions: Array.isArray(acct.openPositions) ? acct.openPositions.slice(0, 20) : [],
        closedPositions: Array.isArray(acct.closedPositions) ? acct.closedPositions.slice(0, 100) : [],
        logs: Array.isArray(acct.logs) ? acct.logs.slice(0, 50) : [],
      });
    }
  } catch (err) {
    console.error('Failed to load AI state:', err);
  }
}

function persistAiStateToDisk() {
  const tmpPath = `${AI_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
  try {
    const dir = path.dirname(AI_STATE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const obj: Record<string, ServerAiAccountState> = {};
    for (const [k, v] of aiAccounts.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(tmpPath, JSON.stringify({ updatedAtMs: Date.now(), accounts: obj }), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, AI_STATE_FILE);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    console.error('Failed to persist AI state:', err);
  }
}

function getOrCreateSingleAccount(ownerId: string): ServerAiAccountState {
  loadAiStateFromDisk();
  let acct = aiAccounts.get(ownerId);
  if (!acct) {
    acct = createFreshAiAccount(ownerId, 100);
    aiAccounts.set(ownerId, acct);
    persistAiStateToDisk();
  }
  return acct;
}

function pushServerAiLog(
  acct: ServerAiAccountState,
  entry: Omit<ServerAiLogEntry, 'id' | 'timeMs'>
) {
  acct.logs = [
    {
      id: `sal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timeMs: Date.now(),
      ...entry,
    },
    ...acct.logs,
  ].slice(0, 50);
}

function getServerAiRiskState(_strategy: ServerAiStrategy, _accountReturnPct: number) {
  return { sizeMultiplier: 1, extraMinScore: 0, tightStopScale: 1 };
}

function evaluateServerHoldHorizon(quote: StockQuoteServer): {
  horizon: ServerAiHoldHorizon;
  label: string;
} {
  if (quote.driverLabel === 'Dilution Risk' || quote.newsSentiment === 'Bearish') {
    return { horizon: 'SCALP', label: 'Quick exit / Risk' };
  }
  const move1h = quote.timeframeStats?.['1h']?.avgPct ?? quote.avg2hMovePct ?? 0;
  const move2h = quote.timeframeStats?.['2h']?.avgPct ?? quote.avg2hMovePct ?? 0;
  const bullishNews = quote.newsSentiment === 'Bullish' && quote.newsScore >= 16;
  const strongRoom =
    (quote.upside5dPct !== null && quote.upside5dPct >= 4) || quote.plan.reward1Pct >= 4.0;
  const healthyTrend = quote.changePct >= 0.2 && quote.changePct <= 8.5 && quote.relVolume >= 1.15;
  const enoughSwing = move1h >= 1.8 || move2h >= 3.0;

  if (
    (bullishNews && strongRoom && quote.changePct >= -0.5) ||
    (healthyTrend && strongRoom && enoughSwing)
  ) {
    return { horizon: 'HOLD_1H', label: '5%+ · up to 2h' };
  }
  return { horizon: 'HOLD_1H', label: '5%+ · mins–2h' };
}

interface ServerAiScoredPick {
  quote: StockQuoteServer;
  score: number;
  side: 'BUY' | 'HOLD' | 'AVOID';
  holdHorizon: ServerAiHoldHorizon;
  holdLabel: string;
  reasons: string[];
  allocationPct: number;
  stopLossEur: number;
  target1Eur: number;
  target2Eur: number;
}

function scoreQuoteForServerAi(
  quote: StockQuoteServer,
  strategy: ServerAiStrategy,
  accountReturnPct: number
): ServerAiScoredPick {
  const cfg = SERVER_AI_STRATEGY_CONFIG[strategy];
  const risk = getServerAiRiskState(strategy, accountReturnPct);
  const reasons: string[] = [];
  let score = 20;

  if (quote.newsSentiment === 'Bullish') {
    score += Math.min(28, Math.max(12, Math.round(quote.newsScore * 0.55)));
    reasons.push(quote.driverLabel ? `Bullish ${quote.driverLabel}` : `Bullish news (+${quote.newsScore})`);
  } else if (quote.newsSentiment === 'Bearish') {
    score -= Math.min(40, Math.max(18, Math.abs(quote.newsScore) * 0.7));
    reasons.push(quote.driverLabel ? `Bearish ${quote.driverLabel}` : `Bearish news (${quote.newsScore})`);
  }

  if (quote.driverLabel === 'Dilution Risk') {
    score -= 55;
    reasons.push('Offering/dilution risk');
  }

  const move15m = quote.timeframeStats?.['15m']?.avgPct ?? 0;
  const move2h = quote.timeframeStats?.['2h']?.avgPct ?? quote.avg2hMovePct ?? 0;
  const move1d = quote.timeframeStats?.['1d']?.avgPct ?? quote.avg2dMovePct ?? 0;

  if (strategy === 'scalp5' || strategy === 'aggressive') {
    if (move15m >= 0.6) {
      score += Math.min(18, Math.round(move15m * 7));
      reasons.push(`±${move15m.toFixed(1)}% 15m swing`);
    } else if (move2h >= 2.0) {
      score += Math.min(18, Math.round(move2h * 3));
      reasons.push(`±${move2h.toFixed(1)}% 2h swing`);
    } else if (move1d >= 5) {
      score += Math.min(14, Math.round(move1d * 1.2));
      reasons.push(`±${move1d.toFixed(1)}% 1d swing`);
    }
  } else if (move2h >= 1.5 && move2h <= 10) {
    score += Math.min(16, Math.round(move2h * 2));
    reasons.push(`±${move2h.toFixed(1)}% 2h swing`);
  }

  if (quote.changePct >= 0.25 && quote.changePct <= 5.5) {
    score += 20;
    reasons.push(`Building +${quote.changePct.toFixed(1)}%`);
  } else if (quote.changePct >= -2.5 && quote.changePct < 0.25 && quote.plan.nearDip) {
    score += 18;
    reasons.push('Near dip support');
  } else if (quote.changePct > 10) {
    score -= 28;
    reasons.push(`Extended +${quote.changePct.toFixed(1)}%`);
  } else if (quote.changePct < -6) {
    score -= 26;
    reasons.push(`Weak drop ${quote.changePct.toFixed(1)}%`);
  }

  if (quote.relVolume >= 1.25) {
    score += Math.min(18, Math.round((quote.relVolume - 0.9) * 8));
    reasons.push(`${quote.relVolume.toFixed(1)}x volume`);
  } else if (quote.relVolume > 0 && quote.relVolume < 0.55) {
    score -= 10;
  }

  if (quote.plan.reward1Pct >= 3.5 && quote.plan.riskRewardRatio >= 1.25) {
    score += Math.min(14, Math.round(quote.plan.reward1Pct * 0.65));
  }

  if (!cfg.allowExtremeRisk && quote.riskRating === 'Extreme') {
    score -= 40;
    reasons.push('Too volatile for shield');
  } else if ((strategy === 'conservative' || strategy === 'scalp5') && quote.riskRating === 'Moderate') {
    score += 10;
  }

  // Factor live global politics / central bank / macro risk mood into AI entry scoring
  if (newsFeedStatus.macroScore >= 12) {
    score += Math.min(6, Math.round(newsFeedStatus.macroScore / 8));
  } else if (newsFeedStatus.macroScore <= -12) {
    score -= Math.min(6, Math.round(Math.abs(newsFeedStatus.macroScore) / 8));
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const effectiveStopPct = Math.max(0.5, cfg.stopLossPct * risk.tightStopScale);
  const takeProfitPct = Math.max(5.0, cfg.takeProfitPct);
  const t212Exec = estimateT212ServerExecution(quote);
  const entry = Math.max(0.0001, t212Exec.buyPriceEur);
  const stopLossEur = roundPrice(entry * (1 - effectiveStopPct / 100));
  const target1Eur = roundPrice(entry * (1 + takeProfitPct / 100));
  const target2Eur = roundPrice(entry * (1 + (takeProfitPct * 1.6) / 100));
  const requiredScore = cfg.minScoreToBuy + risk.extraMinScore;
  const horizonInfo = evaluateServerHoldHorizon(quote);

  const side: ServerAiScoredPick['side'] =
    quote.driverLabel === 'Dilution Risk' || quote.newsSentiment === 'Bearish' || quote.changePct < -6
      ? 'AVOID'
      : finalScore >= requiredScore && (cfg.allowExtremeRisk || quote.riskRating !== 'Extreme')
      ? 'BUY'
      : 'HOLD';

  if (reasons.length === 0) {
    reasons.push(`${quote.riskRating} risk · €${quote.priceEur.toFixed(2)}`);
  }

  return {
    quote,
    score: finalScore,
    side,
    holdHorizon: horizonInfo.horizon,
    holdLabel: horizonInfo.label,
    reasons: [horizonInfo.label, ...reasons].slice(0, 3),
    allocationPct: cfg.allocationPct,
    stopLossEur,
    target1Eur,
    target2Eur,
  };
}

function sumReservedEur(acct: ServerAiAccountState): number {
  let total = 0;
  for (const o of acct.pendingOrders ?? []) {
    if (Number.isFinite(o.reservedEur) && o.reservedEur > 0) total += o.reservedEur;
  }
  return roundMoney2(total);
}

function computeServerAiReturnPct(
  acct: ServerAiAccountState,
  quotesMap: Map<string, StockQuoteServer>
): number {
  let openVal = 0;
  for (const pos of acct.openPositions) {
    const q = quotesMap.get(pos.symbol);
    const live = q && q.priceEur > 0 ? estimateT212ServerExecution(q).sellPriceEur : pos.entryPriceEur;
    openVal += pos.shares * live;
  }
  const reserved = sumReservedEur(acct);
  return acct.startingBalanceEur > 0
    ? ((acct.cashBalanceEur + reserved + openVal - acct.startingBalanceEur) / acct.startingBalanceEur) * 100
    : 0;
}

function executeServerAiClose(
  acct: ServerAiAccountState,
  pos: ServerAiPosition,
  exitPriceEur: number,
  reason: string
) {
  const now = Date.now();
  const cleanExit = Math.max(0.0001, exitPriceEur);
  const proceeds = roundMoney2(pos.shares * cleanExit);
  const cost = roundMoney2(pos.shares * pos.entryPriceEur);
  const pnlEur = roundMoney2(proceeds - cost);

  acct.openPositions = acct.openPositions.filter((p) => p.id !== pos.id);
  const closed: ServerAiPosition = {
    ...pos,
    status: 'closed',
    exitPriceEur: cleanExit,
    realizedPnlEur: pnlEur,
    updatedAtMs: now,
    closedAtMs: now,
    notes: `${pos.notes} · Exit: ${reason}`.slice(0, 300),
  };
  acct.closedPositions = [closed, ...acct.closedPositions].slice(0, 100);
  acct.cashBalanceEur = Math.max(0, roundMoney2(acct.cashBalanceEur + proceeds));
  acct.realizedPnlEur = roundMoney2(acct.realizedPnlEur + pnlEur);
  acct.tradesCount += 1;
  if (pnlEur > 0) acct.winsCount += 1;
  else if (pnlEur < 0) acct.lossesCount += 1;
  acct.lastStatusMsg = `Sold ${pos.symbol} at €${cleanExit.toFixed(cleanExit < 1 ? 4 : 2)} (${pnlEur >= 0 ? '+' : ''}€${pnlEur.toFixed(2)})`;
  acct.stateUpdatedAtMs = now;
  pushServerAiLog(acct, {
    action: 'SELL',
    symbol: pos.symbol,
    priceEur: cleanExit,
    pnlEur,
    reason,
  });
}

function executeServerAiBuy(
  acct: ServerAiAccountState,
  pick: ServerAiScoredPick,
  isManual: boolean
): boolean {
  const cfg = SERVER_AI_STRATEGY_CONFIG[acct.strategy];
  const maxAllowed = getEffectiveMaxOpenPositions(acct);
  if (!isManual) {
    const buyMarketStatus = computeMarketStatus([
      pick.quote,
      ...Array.from(quoteCache.values()).map((c) => c.quote),
    ]);
    if (!isQuoteRegularMarketOpen(pick.quote, buyMarketStatus)) return false;
  }
  if (acct.openPositions.some((p) => p.symbol === pick.quote.symbol)) return false;
  if ((acct.pendingOrders ?? []).some((o) => o.symbol === pick.quote.symbol)) return false;
  if (!isManual && acct.openPositions.length + (acct.pendingOrders?.length ?? 0) >= maxAllowed) return false;
  if (acct.cashBalanceEur < 2) return false;

  // Size each trade off TOTAL account equity divided by chosen max stocks (1 stock = 100%, 2 = 50%, 10 = 10%)
  let openValueEur = 0;
  for (const p of acct.openPositions) {
    const heldQ = quoteCache.get(p.symbol)?.quote;
    const liveP = heldQ && heldQ.priceEur > 0 ? estimateT212ServerExecution(heldQ).sellPriceEur : p.entryPriceEur;
    openValueEur += p.shares * liveP;
  }
  const reservedEur = sumReservedEur(acct);
  const equityEur = Math.max(acct.startingBalanceEur, acct.cashBalanceEur + reservedEur + openValueEur);
  const currentReturnPct =
    acct.startingBalanceEur > 0
      ? ((acct.cashBalanceEur + reservedEur + openValueEur - acct.startingBalanceEur) / acct.startingBalanceEur) * 100
      : 0;
  const allocPct = getEffectiveAllocationPct(acct);
  const desiredEur = roundMoney2(equityEur * allocPct);
  const minTradeEur = acct.cashBalanceEur >= 5 ? 5 : acct.cashBalanceEur;
  const targetEur = Math.min(acct.cashBalanceEur, Math.max(minTradeEur, desiredEur));
  const t212Exec = estimateT212ServerExecution(pick.quote);
  const entryPriceEur = t212Exec.buyPriceEur;
  const shares = Math.round((targetEur / entryPriceEur) * 10000) / 10000;
  const costEur = roundMoney2(shares * entryPriceEur);
  if (shares <= 0 || costEur > acct.cashBalanceEur + 0.01) return false;

  const now = Date.now();
  const reasonSummary = pick.reasons.join(' · ');
  const stopPct = Math.max(0.5, cfg.stopLossPct * getServerAiRiskState(acct.strategy, currentReturnPct).tightStopScale);
  const targetPct = Math.max(5.0, cfg.takeProfitPct);
  const buyStopLossEur = roundPrice(entryPriceEur * (1 - stopPct / 100));
  const buyTarget1Eur = roundPrice(entryPriceEur * (1 + targetPct / 100));
  const buyTarget2Eur = roundPrice(entryPriceEur * (1 + (targetPct * 1.6) / 100));
  const pos: ServerAiPosition = {
    id: `ai_${now}_${crypto.randomBytes(4).toString('hex')}`,
    symbol: pick.quote.symbol,
    name: pick.quote.name.slice(0, 80),
    status: 'open',
    shares,
    entryPriceEur,
    stopLossEur: Math.min(pick.stopLossEur, buyStopLossEur) > 0 ? buyStopLossEur : pick.stopLossEur,
    target1Eur: Math.max(pick.target1Eur, buyTarget1Eur),
    target2Eur: Math.max(pick.target2Eur, buyTarget2Eur),
    peakPriceEur: entryPriceEur,
    holdHorizon: pick.holdHorizon,
    holdLabel: pick.holdLabel,
    notes: `AI: ${cfg.label} (${pick.score}/100) · ${reasonSummary}`.slice(0, 290),
    createdAtMs: now,
    updatedAtMs: now,
  };
  acct.openPositions = [pos, ...acct.openPositions];
  acct.cashBalanceEur = Math.max(0, roundMoney2(acct.cashBalanceEur - costEur));
  acct.lastBuyAtMs = now;
  acct.stateUpdatedAtMs = now;
  acct.lastStatusMsg = `Bought €${costEur.toFixed(2)} of ${pick.quote.symbol} at €${entryPriceEur.toFixed(entryPriceEur < 1 ? 4 : 3)} (incl. T212 +${t212Exec.buyMarkupPct.toFixed(2)}%)`;
  pushServerAiLog(acct, {
    action: 'BUY',
    symbol: pick.quote.symbol,
    priceEur: entryPriceEur,
    amountEur: costEur,
    reason: `${pick.score}/100 · ${reasonSummary} · T212 +${t212Exec.buyMarkupPct.toFixed(2)}%`,
  });
  return true;
}

async function collectLiveMarketQuotesMap(extraSymbols: string[]): Promise<Map<string, StockQuoteServer>> {
  const [fx, discovered] = await Promise.all([getFxRates(), discoverLiveMarketStocks()]);
  const map = new Map<string, StockQuoteServer>();
  for (const item of discovered.items) {
    const q = buildQuoteFromScreenerItem(item, fx);
    if (q.priceEur > 0 && q.priceEur <= 20) {
      map.set(q.symbol, q);
    }
  }
  // Always refresh live Yahoo prices for currently held AI positions so exits fire accurately
  const uniqueHeld = Array.from(new Set(extraSymbols.map(sanitizeSymbol).filter(Boolean))).slice(0, 24);
  if (uniqueHeld.length > 0) {
    const fresh = await mapWithConcurrency(uniqueHeld, 6, (sym) => fetchYahooQuote(sym, fx));
    for (const q of fresh) {
      if (q && q.priceEur > 0) {
        map.set(q.symbol, q);
      }
    }
  }
  return map;
}

function tickSingleAiAccount(
  acct: ServerAiAccountState,
  quotesMap: Map<string, StockQuoteServer>
): boolean {
  if (!acct.enabled) return false;
  const now = Date.now();
  acct.lastTickAtMs = now;
  acct.totalTicks += 1;

  const cfg = SERVER_AI_STRATEGY_CONFIG[acct.strategy];
  const accountReturnPct = computeServerAiReturnPct(acct, quotesMap);
  const risk = getServerAiRiskState(acct.strategy, accountReturnPct);
  const tightDropPct = Math.max(0.2, cfg.trailingDropPct * risk.tightStopScale);
  const allQuotes = Array.from(quotesMap.values());
  const marketStatus = computeMarketStatus(allQuotes);
  let mutated = false;

  // 1) Evaluate exits on open positions ONLY when that stock's real exchange is REGULAR open
  for (const pos of [...acct.openPositions]) {
    const q = quotesMap.get(pos.symbol);
    if (!q || q.priceEur <= 0) continue;
    if (!isQuoteRegularMarketOpen(q, marketStatus)) continue;

    const live = estimateT212ServerExecution(q).sellPriceEur;
    const isManual = pos.notes?.startsWith('MANUAL:');
    const peak = Math.max(pos.peakPriceEur || pos.entryPriceEur, live, pos.entryPriceEur);
    if (peak !== pos.peakPriceEur) {
      pos.peakPriceEur = peak;
      mutated = true;
    }

    const holdMs = Math.max(0, now - pos.createdAtMs);
    const pnlPct = pos.entryPriceEur > 0 ? ((live - pos.entryPriceEur) / pos.entryPriceEur) * 100 : 0;
    const peakGainPct = pos.entryPriceEur > 0 ? ((peak - pos.entryPriceEur) / pos.entryPriceEur) * 100 : 0;
    const pullbackFromPeakPct = peak > 0 ? ((peak - live) / peak) * 100 : 0;

    // Manual trades keep the user's own target/stop rules untouched (AI 5% rule is strictly for AI trades)
    if (isManual) {
      if (pos.target1Eur > 0 && live >= pos.target1Eur) {
        executeServerAiClose(acct, pos, live, `Manual target hit (+${pnlPct.toFixed(2)}%)`);
        mutated = true;
        continue;
      }
      if (pos.stopLossEur > 0 && live <= pos.stopLossEur) {
        executeServerAiClose(acct, pos, live, `Manual stop-loss hit (${pnlPct.toFixed(2)}%)`);
        mutated = true;
      }
      continue;
    }

    const hz = evaluateServerHoldHorizon(q);
    if (pos.holdHorizon !== hz.horizon || pos.holdLabel !== hz.label) {
      pos.holdHorizon = hz.horizon;
      pos.holdLabel = hz.label;
      mutated = true;
    }

    // AI STRICT RULE: NEVER close a profitable trade below +5.0%
    const effectiveTargetEur = Math.max(pos.target1Eur, roundPrice(pos.entryPriceEur * 1.05));
    if (effectiveTargetEur > 0 && live >= effectiveTargetEur && pnlPct >= 5.0) {
      executeServerAiClose(acct, pos, live, `Take-profit target hit (+${pnlPct.toFixed(2)}%)`);
      mutated = true;
      continue;
    }

    // News safety exits only cut LOSING positions — never dump a green trade under +5.0%
    if (q.driverLabel === 'Dilution Risk' && pnlPct < 0) {
      executeServerAiClose(acct, pos, live, `News dilution exit (${pnlPct.toFixed(1)}%)`);
      mutated = true;
      continue;
    }
    if (q.newsSentiment === 'Bearish' && q.newsScore <= -18 && pnlPct < 0) {
      executeServerAiClose(acct, pos, live, `Bearish news exit (${q.newsScore})`);
      mutated = true;
      continue;
    }

    // Hard downside stop-loss (protects capital from larger losses)
    if (pos.stopLossEur > 0 && live <= pos.stopLossEur) {
      executeServerAiClose(acct, pos, live, `Stop-loss cut (${pnlPct.toFixed(2)}%)`);
      mutated = true;
      continue;
    }

    // Ratchet profit locks strictly guarantee at least +5.0% locked profit
    let ratchetFloorPct: number | null = null;
    if (peakGainPct >= 8.0) ratchetFloorPct = 6.5;
    else if (peakGainPct >= 7.0) ratchetFloorPct = 5.8;
    else if (peakGainPct >= 6.2) ratchetFloorPct = 5.2;
    else if (peakGainPct >= 5.5) ratchetFloorPct = 5.0;

    if (ratchetFloorPct !== null && pnlPct <= ratchetFloorPct && pnlPct >= 5.0) {
      executeServerAiClose(
        acct,
        pos,
        live,
        `Profit lock exit (+${pnlPct.toFixed(2)}% from peak +${peakGainPct.toFixed(2)}%)`
      );
      mutated = true;
      continue;
    }

    // Trailing profit lock strictly >= +5.0%
    if (peakGainPct >= cfg.trailingArmPct && pullbackFromPeakPct >= tightDropPct && pnlPct >= 5.0) {
      executeServerAiClose(
        acct,
        pos,
        live,
        `Trailing profit lock (+${pnlPct.toFixed(2)}% from peak +${peakGainPct.toFixed(2)}%)`
      );
      mutated = true;
      continue;
    }

    // Past 2-hour hold: only close once >= +5.0% is reached (never take a smaller profit)
    if (holdMs >= 7_200_000 && pnlPct >= 5.0) {
      executeServerAiClose(
        acct,
        pos,
        live,
        `2h target reached (+${pnlPct.toFixed(2)}%)`
      );
      mutated = true;
    }
  }

  // 2) If all tracked regular markets are closed, pause AI cleanly
  if (!marketStatus.anyRegularOpen) {
    const closedMsg = `${marketStatus.label} — AI waiting for market open.`;
    if (acct.lastStatusMsg !== closedMsg) {
      acct.lastStatusMsg = closedMsg;
      acct.stateUpdatedAtMs = now;
      mutated = true;
    }
    return mutated;
  }

  // 3) Keep buying top qualifying LIVE OPEN-MARKET stocks up to chosen maxOpenPositions (1..10)
  const maxAllowed = getEffectiveMaxOpenPositions(acct);
  if (
    now - acct.lastBuyAtMs >= cfg.buyCooldownMs &&
    acct.openPositions.length + (acct.pendingOrders?.length ?? 0) < maxAllowed &&
    acct.cashBalanceEur >= 2
  ) {
    const held = new Set([
      ...acct.openPositions.map((p) => p.symbol),
      ...(acct.pendingOrders ?? []).map((o) => o.symbol),
    ]);
    const updatedReturn = computeServerAiReturnPct(acct, quotesMap);
    const ranked = allQuotes
      .filter(
        (q) =>
          q.priceEur > 0.05 &&
          q.priceEur <= 20 &&
          !held.has(q.symbol) &&
          isQuoteRegularMarketOpen(q, marketStatus)
      )
      .map((q) => scoreQuoteForServerAi(q, acct.strategy, updatedReturn))
      .sort((a, b) => b.score - a.score);
    const topBuy = ranked.find((p) => p.side === 'BUY');
    if (topBuy && executeServerAiBuy(acct, topBuy, false)) {
      mutated = true;
    }
  }

  if (mutated) {
    acct.stateUpdatedAtMs = now;
  }

  return mutated;
}

function queuePendingOrder(
  acct: ServerAiAccountState,
  quote: StockQuoteServer,
  mode: 'AI' | 'MANUAL',
  reservedEur: number,
  options?: {
    stopLossEur?: number;
    target1Eur?: number;
    target2Eur?: number;
    notes?: string;
  }
): { ok: true; order: PendingAiOrderServer } | { ok: false; error: string } {
  if (!acct.pendingOrders) acct.pendingOrders = [];
  if (acct.openPositions.some((p) => p.symbol === quote.symbol)) {
    return { ok: false, error: `You already hold ${quote.symbol} in your demo account.` };
  }
  if (acct.pendingOrders.some((o) => o.symbol === quote.symbol)) {
    return { ok: false, error: `${quote.symbol} is already queued and waiting for market open.` };
  }
  if (acct.pendingOrders.length >= 20) {
    return { ok: false, error: 'Maximum of 20 pending orders reached. Cancel one first.' };
  }
  const cleanReserved = roundMoney2(reservedEur);
  if (!Number.isFinite(cleanReserved) || cleanReserved < 1) {
    return { ok: false, error: 'Order amount must be at least €1.00.' };
  }
  if (cleanReserved > acct.cashBalanceEur + 0.01) {
    return {
      ok: false,
      error: `Not enough free cash. Order reserves €${cleanReserved.toFixed(2)}, free cash is €${acct.cashBalanceEur.toFixed(2)}.`,
    };
  }
  const actualReserve = Math.min(acct.cashBalanceEur, cleanReserved);
  const t212Exec = estimateT212ServerExecution(quote);
  const now = Date.now();
  const order: PendingAiOrderServer = {
    id: `ord_${now}_${crypto.randomBytes(4).toString('hex')}`,
    symbol: quote.symbol,
    name: quote.name.slice(0, 80),
    mode,
    reservedEur: roundMoney2(actualReserve),
    estimatedPriceEur: t212Exec.buyPriceEur,
    createdAtMs: now,
  };
  if (options?.stopLossEur && Number.isFinite(options.stopLossEur) && options.stopLossEur > 0) {
    order.stopLossEur = roundPrice(options.stopLossEur);
  }
  if (options?.target1Eur && Number.isFinite(options.target1Eur) && options.target1Eur > 0) {
    order.target1Eur = roundPrice(options.target1Eur);
  }
  if (options?.target2Eur && Number.isFinite(options.target2Eur) && options.target2Eur > 0) {
    order.target2Eur = roundPrice(options.target2Eur);
  }
  if (options?.notes) {
    const cleanedNote = options.notes.replace(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, 200);
    if (cleanedNote) order.notes = cleanedNote;
  }
  acct.pendingOrders = [order, ...acct.pendingOrders];
  acct.cashBalanceEur = Math.max(0, roundMoney2(acct.cashBalanceEur - order.reservedEur));
  acct.stateUpdatedAtMs = now;
  acct.lastStatusMsg = `Queued ${mode === 'MANUAL' ? 'demo' : 'AI'} buy: €${order.reservedEur.toFixed(2)} of ${quote.symbol} — buys automatically when market opens.`;
  pushServerAiLog(acct, {
    action: 'INFO',
    symbol: quote.symbol,
    priceEur: t212Exec.buyPriceEur,
    amountEur: order.reservedEur,
    reason: `Queued ${mode === 'MANUAL' ? 'demo' : 'AI'} buy until market open (est. T212 +${t212Exec.buyMarkupPct.toFixed(2)}%)`,
  });
  return { ok: true, order };
}

function fillDuePendingOrders(
  acct: ServerAiAccountState,
  quotesMap: Map<string, StockQuoteServer>,
  marketStatus: MarketSessionSummaryServer
): boolean {
  if (!acct.pendingOrders || acct.pendingOrders.length === 0) return false;
  let mutated = false;
  const remaining: PendingAiOrderServer[] = [];
  const cfg = SERVER_AI_STRATEGY_CONFIG[acct.strategy];
  const currentReturnPct = computeServerAiReturnPct(acct, quotesMap);

  for (const ord of acct.pendingOrders) {
    const q = quotesMap.get(ord.symbol);
    if (!q || q.priceEur <= 0 || !isQuoteRegularMarketOpen(q, marketStatus)) {
      remaining.push(ord);
      continue;
    }

    mutated = true;
    if (acct.openPositions.some((p) => p.symbol === ord.symbol)) {
      acct.cashBalanceEur = roundMoney2(acct.cashBalanceEur + ord.reservedEur);
      acct.lastStatusMsg = `Refunded queued ${ord.symbol} (€${ord.reservedEur.toFixed(2)}) — already holding.`;
      pushServerAiLog(acct, {
        action: 'INFO',
        symbol: ord.symbol,
        priceEur: ord.estimatedPriceEur,
        amountEur: ord.reservedEur,
        reason: 'Queued order refunded (already held)',
      });
      continue;
    }

    const t212Exec = estimateT212ServerExecution(q);
    const entryPriceEur = t212Exec.buyPriceEur;
    let finalShares = Math.round((ord.reservedEur / entryPriceEur) * 10000) / 10000;
    let costEur = roundMoney2(finalShares * entryPriceEur);
    if (costEur > ord.reservedEur) {
      finalShares = Math.floor((ord.reservedEur / entryPriceEur) * 10000) / 10000;
      costEur = roundMoney2(finalShares * entryPriceEur);
    }
    if (!Number.isFinite(finalShares) || finalShares <= 0) {
      acct.cashBalanceEur = roundMoney2(acct.cashBalanceEur + ord.reservedEur);
      pushServerAiLog(acct, {
        action: 'INFO',
        symbol: ord.symbol,
        priceEur: entryPriceEur,
        amountEur: ord.reservedEur,
        reason: 'Queued order refunded (fill price invalid)',
      });
      continue;
    }
    const dustRefund = Math.max(0, roundMoney2(ord.reservedEur - costEur));
    if (dustRefund > 0) {
      acct.cashBalanceEur = roundMoney2(acct.cashBalanceEur + dustRefund);
    }

    const now = Date.now();
    if (ord.mode === 'MANUAL') {
      const stopLossEur =
        ord.stopLossEur && ord.stopLossEur > 0 ? roundPrice(ord.stopLossEur) : roundPrice(entryPriceEur * 0.94);
      const target1Eur =
        ord.target1Eur && ord.target1Eur > 0 ? roundPrice(ord.target1Eur) : roundPrice(entryPriceEur * 1.1);
      const target2Eur =
        ord.target2Eur && ord.target2Eur > 0 ? roundPrice(ord.target2Eur) : roundPrice(entryPriceEur * 1.2);
      const pos: ServerAiPosition = {
        id: `man_${now}_${crypto.randomBytes(4).toString('hex')}`,
        symbol: q.symbol,
        name: q.name.slice(0, 80),
        status: 'open',
        shares: finalShares,
        entryPriceEur,
        stopLossEur,
        target1Eur,
        target2Eur,
        peakPriceEur: entryPriceEur,
        holdHorizon: 'HOLD_1H',
        holdLabel: 'Manual trade',
        notes: ord.notes ? `MANUAL: ${ord.notes}` : 'MANUAL: Queued demo buy (filled at open)',
        createdAtMs: now,
        updatedAtMs: now,
      };
      acct.openPositions = [pos, ...acct.openPositions];
      acct.lastStatusMsg = `Filled queued demo buy: €${costEur.toFixed(2)} of ${q.symbol} at €${entryPriceEur.toFixed(entryPriceEur < 1 ? 4 : 3)} (T212 +${t212Exec.buyMarkupPct.toFixed(2)}%)`;
      pushServerAiLog(acct, {
        action: 'BUY',
        symbol: q.symbol,
        priceEur: entryPriceEur,
        amountEur: costEur,
        reason: `Queued demo order filled at market open · T212 +${t212Exec.buyMarkupPct.toFixed(2)}%`,
      });
    } else {
      const pick = scoreQuoteForServerAi(q, acct.strategy, currentReturnPct);
      const stopPct = Math.max(
        0.5,
        cfg.stopLossPct * getServerAiRiskState(acct.strategy, currentReturnPct).tightStopScale
      );
      const targetPct = Math.max(5.0, cfg.takeProfitPct);
      const buyStopLossEur = roundPrice(entryPriceEur * (1 - stopPct / 100));
      const buyTarget1Eur = roundPrice(entryPriceEur * (1 + targetPct / 100));
      const buyTarget2Eur = roundPrice(entryPriceEur * (1 + (targetPct * 1.6) / 100));
      const pos: ServerAiPosition = {
        id: `ai_${now}_${crypto.randomBytes(4).toString('hex')}`,
        symbol: q.symbol,
        name: q.name.slice(0, 80),
        status: 'open',
        shares: finalShares,
        entryPriceEur,
        stopLossEur: buyStopLossEur,
        target1Eur: buyTarget1Eur,
        target2Eur: buyTarget2Eur,
        peakPriceEur: entryPriceEur,
        holdHorizon: pick.holdHorizon,
        holdLabel: pick.holdLabel,
        notes: `AI: ${cfg.label} (${pick.score}/100) · Filled queued order at open`.slice(0, 290),
        createdAtMs: now,
        updatedAtMs: now,
      };
      acct.openPositions = [pos, ...acct.openPositions];
      acct.lastBuyAtMs = now;
      acct.lastStatusMsg = `Filled queued AI buy: €${costEur.toFixed(2)} of ${q.symbol} at €${entryPriceEur.toFixed(entryPriceEur < 1 ? 4 : 3)} (T212 +${t212Exec.buyMarkupPct.toFixed(2)}%)`;
      pushServerAiLog(acct, {
        action: 'BUY',
        symbol: q.symbol,
        priceEur: entryPriceEur,
        amountEur: costEur,
        reason: `Queued AI order filled at market open · T212 +${t212Exec.buyMarkupPct.toFixed(2)}%`,
      });
    }
    acct.stateUpdatedAtMs = now;
  }

  if (mutated) {
    acct.pendingOrders = remaining;
    acct.stateUpdatedAtMs = Date.now();
  }
  return mutated;
}

async function runAllActiveServerAiTicks(targetAccountKey?: string): Promise<number> {
  if (aiLoopRunning) return 0;
  loadAiStateFromDisk();
  const activeAccounts = Array.from(aiAccounts.values()).filter(
    (a) =>
      (a.enabled || (a.pendingOrders?.length ?? 0) > 0) &&
      (!targetAccountKey || a.accountKey === targetAccountKey)
  );
  if (activeAccounts.length === 0) return 0;

  aiLoopRunning = true;
  try {
    const heldAndPendingSymbols: string[] = [];
    for (const a of activeAccounts) {
      for (const p of a.openPositions) heldAndPendingSymbols.push(p.symbol);
      for (const o of a.pendingOrders ?? []) heldAndPendingSymbols.push(o.symbol);
    }
    const quotesMap = await collectLiveMarketQuotesMap(heldAndPendingSymbols);
    if (quotesMap.size === 0) return 0;
    const marketStatus = computeMarketStatus(Array.from(quotesMap.values()));

    let anyMutated = false;
    for (const acct of activeAccounts) {
      if (fillDuePendingOrders(acct, quotesMap, marketStatus)) {
        anyMutated = true;
      }
      if (acct.enabled && tickSingleAiAccount(acct, quotesMap)) {
        anyMutated = true;
      }
    }
    // Persist every trade/peak update immediately, and heartbeat every 10 ticks (~10s)
    if (anyMutated || activeAccounts.some((a) => a.enabled && a.totalTicks % 10 === 0)) {
      persistAiStateToDisk();
    }
    return activeAccounts.length;
  } catch (err) {
    console.error('Server AI tick error:', err);
    return 0;
  } finally {
    aiLoopRunning = false;
  }
}

function isAiAccountBrandNew(acct: ServerAiAccountState): boolean {
  return (
    acct.totalTicks === 0 &&
    acct.tradesCount === 0 &&
    (acct.pendingOrders?.length ?? 0) === 0 &&
    acct.openPositions.length === 0 &&
    acct.closedPositions.length === 0 &&
    acct.logs.length === 0 &&
    !acct.enabled &&
    acct.stoppedAtMs === null &&
    acct.startingBalanceEur === 100 &&
    acct.cashBalanceEur === 100 &&
    getEffectiveMaxOpenPositions(acct) === 10
  );
}

function serializeAiState(acct: ServerAiAccountState) {
  loadAiStateFromDisk();
  let activeBackgroundCount = 0;
  for (const a of aiAccounts.values()) {
    if (a.enabled) activeBackgroundCount += 1;
  }
  const cachedQuotes = Array.from(quoteCache.values()).map((c) => c.quote);
  const marketStatus = computeMarketStatus(cachedQuotes);
  return {
    scope: 'user',
    enabled: acct.enabled,
    strategy: acct.strategy,
    maxOpenPositions: getEffectiveMaxOpenPositions(acct),
    startingBalanceEur: acct.startingBalanceEur,
    cashBalanceEur: acct.cashBalanceEur,
    realizedPnlEur: acct.realizedPnlEur,
    tradesCount: acct.tradesCount,
    winsCount: acct.winsCount,
    lossesCount: acct.lossesCount,
    startedAtMs: acct.startedAtMs,
    stoppedAtMs: acct.stoppedAtMs,
    lastTickAtMs: acct.lastTickAtMs,
    totalTicks: acct.totalTicks,
    stateUpdatedAtMs: acct.stateUpdatedAtMs ?? acct.lastTickAtMs ?? acct.createdAtMs,
    lastStatusMsg: acct.lastStatusMsg,
    pendingOrders: acct.pendingOrders ?? [],
    openPositions: acct.openPositions,
    closedPositions: acct.closedPositions,
    logs: acct.logs,
    serverContinuousLoop: !process.env.VERCEL,
    activeBackgroundCount,
    isFreshAccount: isAiAccountBrandNew(acct),
    marketStatus,
    intelStatus: {
      totalScans: newsFeedStatus.totalScans,
      lastScanAtMs: newsFeedStatus.lastScanAtMs,
      lastSource: newsFeedStatus.lastSource,
      lastCategory: newsFeedStatus.lastCategory,
      lastHeadline: newsFeedStatus.lastHeadline,
      headlinesIndexed: newsFeedStatus.headlinesIndexed,
      tickersWithNews: liveIntelMap.size,
      sourcesActive: newsFeedStatus.sourcesActive,
      macroMood: newsFeedStatus.macroMood,
      macroScore: newsFeedStatus.macroScore,
    },
  };
}

async function resolveAiOwnerId(
  req: express.Request,
  res: express.Response
): Promise<string | null> {
  const fbToken =
    typeof req.headers['x-firebase-id-token'] === 'string'
      ? req.headers['x-firebase-id-token'].trim()
      : '';
  if (!fbToken) {
    res.status(401).json({ error: 'Please sign in to access your personal demo account.' });
    return null;
  }
  const verified = await verifyFirebaseIdToken(fbToken);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired sign-in token. Please sign in again.' });
    return null;
  }
  if (!verified.emailVerified) {
    res.status(403).json({ error: 'Verify your email before using your demo trading account.' });
    return null;
  }
  return `u_${verified.uid}`;
}

// Secret-gated cron wake endpoint (for Vercel Cron / external schedulers)
app.all('/api/ai/cron', async (req, res) => {
  const expectedSecret = (process.env.CRON_SECRET || '').trim();
  if (!expectedSecret) {
    res.status(503).json({ error: 'CRON_SECRET is not configured on this deployment.' });
    return;
  }
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!timingSafeSecretMatch(provided, expectedSecret)) {
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }
  const ticked = await runAllActiveServerAiTicks();
  res.json({ ok: true, tickedAccounts: ticked, timestamp: Date.now() });
});

app.use('/api/ai', requirePinAuth);

app.get('/api/ai/state', createRateLimiter('ai-state', 300, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const acct = getOrCreateSingleAccount(ownerId);
    // On persistent servers the 1s background loop owns ticking so GET stays instant and never blocks UI;
    // on serverless (Vercel) tick inline whenever >= 950ms elapsed (or when queued orders wait for open).
    if (
      (acct.enabled || (acct.pendingOrders?.length ?? 0) > 0) &&
      (process.env.VERCEL
        ? !acct.lastTickAtMs || Date.now() - acct.lastTickAtMs >= 950
        : !aiLoopIntervalId && (!acct.lastTickAtMs || Date.now() - acct.lastTickAtMs > 2_500))
    ) {
      await runAllActiveServerAiTicks(acct.accountKey);
    }
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI state error:', err);
    res.status(500).json({ error: 'Unable to load demo account state.' });
  }
});

function sanitizeHydratedPendingOrder(raw: unknown): PendingAiOrderServer | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const symbol = typeof o.symbol === 'string' ? o.symbol.trim().toUpperCase() : '';
  if (!/^[A-Z0-9.\-]{1,16}$/.test(symbol)) return null;
  const reservedEur = Number(o.reservedEur);
  const estimatedPriceEur = Number(o.estimatedPriceEur);
  if (
    !Number.isFinite(reservedEur) || reservedEur <= 0 || reservedEur > 10_000_000 ||
    !Number.isFinite(estimatedPriceEur) || estimatedPriceEur <= 0 || estimatedPriceEur > 10_000
  ) {
    return null;
  }
  const out: PendingAiOrderServer = {
    id:
      typeof o.id === 'string' && /^[a-zA-Z0-9_\-]{1,64}$/.test(o.id)
        ? o.id
        : `ord_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    symbol,
    name: typeof o.name === 'string' ? o.name.slice(0, 80) : symbol,
    mode: o.mode === 'MANUAL' ? 'MANUAL' : 'AI',
    reservedEur: roundMoney2(reservedEur),
    estimatedPriceEur,
    createdAtMs: Number.isFinite(Number(o.createdAtMs)) ? Number(o.createdAtMs) : Date.now(),
  };
  if (o.stopLossEur !== undefined && Number.isFinite(Number(o.stopLossEur)) && Number(o.stopLossEur) > 0) {
    out.stopLossEur = Math.min(10_000, Number(o.stopLossEur));
  }
  if (o.target1Eur !== undefined && Number.isFinite(Number(o.target1Eur)) && Number(o.target1Eur) > 0) {
    out.target1Eur = Math.min(10_000, Number(o.target1Eur));
  }
  if (o.target2Eur !== undefined && Number.isFinite(Number(o.target2Eur)) && Number(o.target2Eur) > 0) {
    out.target2Eur = Math.min(10_000, Number(o.target2Eur));
  }
  if (typeof o.notes === 'string' && o.notes.trim()) {
    out.notes = o.notes.slice(0, 200);
  }
  return out;
}

function sanitizeHydratedPosition(raw: unknown): ServerAiPosition | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const symbol = typeof p.symbol === 'string' ? p.symbol.trim().toUpperCase() : '';
  if (!/^[A-Z0-9.\-]{1,16}$/.test(symbol)) return null;
  const shares = Number(p.shares);
  const entryPriceEur = Number(p.entryPriceEur);
  const stopLossEur = Number(p.stopLossEur);
  const target1Eur = Number(p.target1Eur);
  const target2Eur = Number(p.target2Eur);
  const peakPriceEur = Number(p.peakPriceEur);
  if (
    !Number.isFinite(shares) || shares <= 0 || shares > 1_000_000 ||
    !Number.isFinite(entryPriceEur) || entryPriceEur <= 0 || entryPriceEur > 10_000
  ) {
    return null;
  }
  const status: 'open' | 'closed' = p.status === 'closed' ? 'closed' : 'open';
  const out: ServerAiPosition = {
    id:
      typeof p.id === 'string' && /^[a-zA-Z0-9_\-]{1,64}$/.test(p.id)
        ? p.id
        : `ai_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    symbol,
    name: typeof p.name === 'string' ? p.name.slice(0, 80) : symbol,
    status,
    shares,
    entryPriceEur,
    stopLossEur: Number.isFinite(stopLossEur) && stopLossEur > 0 ? Math.min(10_000, stopLossEur) : entryPriceEur * 0.95,
    target1Eur: Number.isFinite(target1Eur) && target1Eur > 0 ? Math.min(10_000, target1Eur) : entryPriceEur * 1.05,
    target2Eur: Number.isFinite(target2Eur) && target2Eur > 0 ? Math.min(10_000, target2Eur) : entryPriceEur * 1.1,
    peakPriceEur: Number.isFinite(peakPriceEur) && peakPriceEur > 0 ? Math.min(10_000, peakPriceEur) : entryPriceEur,
    holdHorizon: p.holdHorizon === 'HOLD_1H' ? 'HOLD_1H' : 'SCALP',
    holdLabel: typeof p.holdLabel === 'string' ? p.holdLabel.slice(0, 40) : 'Scalp',
    notes: typeof p.notes === 'string' ? p.notes.slice(0, 300) : '',
    createdAtMs: Number.isFinite(Number(p.createdAtMs)) ? Number(p.createdAtMs) : Date.now(),
    updatedAtMs: Number.isFinite(Number(p.updatedAtMs)) ? Number(p.updatedAtMs) : Date.now(),
  };
  if (p.exitPriceEur !== undefined && Number.isFinite(Number(p.exitPriceEur)) && Number(p.exitPriceEur) > 0) {
    out.exitPriceEur = Math.min(10_000, Number(p.exitPriceEur));
  }
  if (p.realizedPnlEur !== undefined && Number.isFinite(Number(p.realizedPnlEur))) {
    out.realizedPnlEur = Math.max(-10_000_000, Math.min(10_000_000, Number(p.realizedPnlEur)));
  }
  if (p.closedAtMs !== undefined && Number.isFinite(Number(p.closedAtMs))) {
    out.closedAtMs = Number(p.closedAtMs);
  }
  return out;
}

function sanitizeHydratedLog(raw: unknown): ServerAiLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const l = raw as Record<string, unknown>;
  const action = l.action === 'BUY' || l.action === 'SELL' ? l.action : 'INFO';
  const symbol = typeof l.symbol === 'string' ? l.symbol.trim().toUpperCase().slice(0, 16) : 'AI';
  const priceEur = Number(l.priceEur);
  const out: ServerAiLogEntry = {
    id:
      typeof l.id === 'string' && /^[a-zA-Z0-9_\-]{1,64}$/.test(l.id)
        ? l.id
        : `sal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timeMs: Number.isFinite(Number(l.timeMs)) ? Number(l.timeMs) : Date.now(),
    action,
    symbol,
    priceEur: Number.isFinite(priceEur) && priceEur >= 0 ? Math.min(10_000, priceEur) : 0,
    reason: typeof l.reason === 'string' ? l.reason.slice(0, 240) : '',
  };
  if (l.amountEur !== undefined && Number.isFinite(Number(l.amountEur))) {
    out.amountEur = Math.max(0, Math.min(10_000_000, Number(l.amountEur)));
  }
  if (l.pnlEur !== undefined && Number.isFinite(Number(l.pnlEur))) {
    out.pnlEur = Math.max(-10_000_000, Math.min(10_000_000, Number(l.pnlEur)));
  }
  return out;
}

function tryHydrateAccountFromSnapshot(
  acct: ServerAiAccountState,
  rawSnap: unknown,
  allowOnlyIfBrandNew = false
): boolean {
  if (!rawSnap || typeof rawSnap !== 'object') return false;
  const snap = rawSnap as Record<string, unknown>;

  const snapTotalTicks = Math.max(0, Math.floor(Number(snap.totalTicks) || 0));
  const snapTradesCount = Math.max(0, Math.floor(Number(snap.tradesCount) || 0));
  const snapUpdatedAt = Number.isFinite(Number(snap.stateUpdatedAtMs)) ? Number(snap.stateUpdatedAtMs) : 0;
  const snapStartBal = Number(snap.startingBalanceEur);
  const snapCashBal = Number(snap.cashBalanceEur);
  const snapPending = Array.isArray(snap.pendingOrders)
    ? snap.pendingOrders
        .map(sanitizeHydratedPendingOrder)
        .filter((o): o is PendingAiOrderServer => o !== null)
        .slice(0, 20)
    : [];
  const snapOpen = Array.isArray(snap.openPositions)
    ? snap.openPositions.map(sanitizeHydratedPosition).filter((p): p is ServerAiPosition => p !== null).slice(0, 20)
    : [];
  const snapClosed = Array.isArray(snap.closedPositions)
    ? snap.closedPositions.map(sanitizeHydratedPosition).filter((p): p is ServerAiPosition => p !== null).slice(0, 50)
    : [];
  const snapLogs = Array.isArray(snap.logs)
    ? snap.logs.map(sanitizeHydratedLog).filter((l): l is ServerAiLogEntry => l !== null).slice(0, 30)
    : [];

  const serverIsBrandNew = isAiAccountBrandNew(acct);
  const snapHasHistory =
    snapTotalTicks > 0 ||
    snapTradesCount > 0 ||
    snapPending.length > 0 ||
    snapOpen.length > 0 ||
    snapClosed.length > 0 ||
    snapLogs.length > 0 ||
    Boolean(snap.enabled) ||
    (Number.isFinite(snap.stoppedAtMs) && Number(snap.stoppedAtMs) > 0) ||
    (Number.isFinite(snapStartBal) && snapStartBal !== 100) ||
    (Number.isFinite(snapCashBal) && snapCashBal !== 100) ||
    (snap.maxOpenPositions !== undefined && sanitizeMaxOpenPositions(snap.maxOpenPositions) !== 10);

  const serverUpdatedAt = acct.stateUpdatedAtMs ?? acct.lastTickAtMs ?? acct.createdAtMs;
  const snapIsStrictlyNewer =
    !allowOnlyIfBrandNew &&
    snapUpdatedAt > serverUpdatedAt &&
    snapTotalTicks >= acct.totalTicks &&
    snapTradesCount >= acct.tradesCount;

  if ((serverIsBrandNew && snapHasHistory) || snapIsStrictlyNewer) {
    const strategy: ServerAiStrategy =
      typeof snap.strategy === 'string' && VALID_AI_STRATEGIES.has(snap.strategy as ServerAiStrategy)
        ? (snap.strategy as ServerAiStrategy)
        : acct.strategy;
    const startingBalanceEur =
      Number.isFinite(snapStartBal) && snapStartBal >= 1
        ? Math.min(10_000_000, roundMoney2(snapStartBal))
        : 100;
    const cashBalanceEur =
      Number.isFinite(snapCashBal) && snapCashBal >= 0
        ? Math.min(10_000_000, roundMoney2(snapCashBal))
        : startingBalanceEur;
    const rawRealized = Number(snap.realizedPnlEur);
    const realizedPnlEur = Number.isFinite(rawRealized)
      ? Math.max(-10_000_000, Math.min(10_000_000, roundMoney2(rawRealized)))
      : 0;

    acct.enabled = Boolean(snap.enabled);
    acct.strategy = strategy;
    if (snap.maxOpenPositions !== undefined) {
      acct.maxOpenPositions = sanitizeMaxOpenPositions(snap.maxOpenPositions);
    }
    acct.startingBalanceEur = startingBalanceEur;
    acct.cashBalanceEur = cashBalanceEur;
    acct.realizedPnlEur = realizedPnlEur;
    acct.tradesCount = Math.min(1_000_000, snapTradesCount);
    acct.winsCount = Math.max(0, Math.min(1_000_000, Math.floor(Number(snap.winsCount) || 0)));
    acct.lossesCount = Math.max(0, Math.min(1_000_000, Math.floor(Number(snap.lossesCount) || 0)));
    acct.startedAtMs =
      snap.startedAtMs !== null && Number.isFinite(Number(snap.startedAtMs))
        ? Number(snap.startedAtMs)
        : acct.startedAtMs;
    acct.stoppedAtMs =
      snap.stoppedAtMs !== null && Number.isFinite(Number(snap.stoppedAtMs))
        ? Number(snap.stoppedAtMs)
        : acct.stoppedAtMs;
    acct.lastTickAtMs =
      snap.lastTickAtMs !== null && Number.isFinite(Number(snap.lastTickAtMs))
        ? Number(snap.lastTickAtMs)
        : acct.lastTickAtMs;
    acct.totalTicks = Math.min(100_000_000, snapTotalTicks);
    acct.stateUpdatedAtMs = snapUpdatedAt || Date.now();
    acct.lastStatusMsg =
      typeof snap.lastStatusMsg === 'string' ? snap.lastStatusMsg.slice(0, 300) : acct.lastStatusMsg;
    acct.pendingOrders = snapPending;
    acct.openPositions = snapOpen;
    acct.closedPositions = snapClosed;
    acct.logs = snapLogs;
    persistAiStateToDisk();
    return true;
  }
  return false;
}

app.post('/api/ai/hydrate', createRateLimiter('ai-hydrate', 120, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const acct = getOrCreateSingleAccount(ownerId);
    const body = parseJsonBody(req.body);
    tryHydrateAccountFromSnapshot(acct, body.snapshot, false);
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI hydrate error:', err);
    res.status(500).json({ error: 'Unable to restore saved demo account.' });
  }
});

app.post('/api/ai/start', createRateLimiter('ai-start', 60, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const acct = getOrCreateSingleAccount(ownerId);
    const body = parseJsonBody(req.body);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }
    if (typeof body.strategy === 'string' && VALID_AI_STRATEGIES.has(body.strategy as ServerAiStrategy)) {
      acct.strategy = body.strategy as ServerAiStrategy;
    }
    if (body.maxOpenPositions !== undefined) {
      acct.maxOpenPositions = sanitizeMaxOpenPositions(body.maxOpenPositions);
    }
    const startMarketStatus = computeMarketStatus(Array.from(quoteCache.values()).map((c) => c.quote));
    acct.enabled = true;
    acct.startedAtMs = Date.now();
    acct.stoppedAtMs = null;
    acct.stateUpdatedAtMs = Date.now();
    acct.lastStatusMsg = startMarketStatus.anyRegularOpen
      ? `AI Mode ON — max ${getEffectiveMaxOpenPositions(acct)} stock${getEffectiveMaxOpenPositions(acct) === 1 ? '' : 's'} at once, strict +5%+ target.`
      : `${startMarketStatus.label} — AI Mode ON (armed, waiting for market open).`;
    pushServerAiLog(acct, {
      action: 'INFO',
      symbol: 'AI',
      priceEur: 0,
      reason: `Turned AI Mode ON (${SERVER_AI_STRATEGY_CONFIG[acct.strategy].label} · max ${getEffectiveMaxOpenPositions(acct)}${startMarketStatus.anyRegularOpen ? '' : ' · waiting for market open'})`,
    });
    persistAiStateToDisk();
    if (process.env.VERCEL || !aiLoopIntervalId) {
      await runAllActiveServerAiTicks(acct.accountKey);
    }
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI start error:', err);
    res.status(500).json({ error: 'Unable to start AI mode.' });
  }
});

app.post('/api/ai/refresh', createRateLimiter('ai-refresh', 90, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const acct = getOrCreateSingleAccount(ownerId);
    const body = parseJsonBody(req.body);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }
    const refreshStatus = computeMarketStatus(Array.from(quoteCache.values()).map((c) => c.quote));
    await Promise.allSettled([
      runOneSecondIntelScan(),
      acct.enabled
        ? runAllActiveServerAiTicks(acct.accountKey)
        : acct.openPositions.length > 0 && refreshStatus.anyRegularOpen
        ? (async () => {
            const fx = await getFxRates();
            await mapWithConcurrency(acct.openPositions.slice(0, 12), 6, (p) => fetchYahooQuote(p.symbol, fx));
          })()
        : Promise.resolve(),
    ]);
    if (acct.enabled && !refreshStatus.anyRegularOpen) {
      const closedMsg = `${refreshStatus.label} — AI waiting for market open.`;
      if (acct.lastStatusMsg !== closedMsg) {
        acct.lastStatusMsg = closedMsg;
        acct.stateUpdatedAtMs = Date.now();
        persistAiStateToDisk();
      }
    }
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI refresh error:', err);
    res.status(500).json({ error: 'Unable to refresh AI right now.' });
  }
});

app.post('/api/ai/stop', createRateLimiter('ai-stop', 60, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const acct = getOrCreateSingleAccount(ownerId);
    const body = parseJsonBody(req.body);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }
    acct.enabled = false;
    acct.stoppedAtMs = Date.now();
    acct.stateUpdatedAtMs = Date.now();
    acct.lastStatusMsg = 'AI Mode OFF — all balances & trades saved. Press Start AI anytime to resume.';
    pushServerAiLog(acct, {
      action: 'INFO',
      symbol: 'AI',
      priceEur: 0,
      reason: 'Turned AI Mode OFF by user',
    });
    persistAiStateToDisk();
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI stop error:', err);
    res.status(500).json({ error: 'Unable to stop AI mode.' });
  }
});

app.post('/api/ai/strategy', createRateLimiter('ai-strategy', 60, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const body = parseJsonBody(req.body);
    const acct = getOrCreateSingleAccount(ownerId);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }
    let updated = false;
    if (body.strategy !== undefined) {
      if (typeof body.strategy !== 'string' || !VALID_AI_STRATEGIES.has(body.strategy as ServerAiStrategy)) {
        res.status(400).json({ error: 'Invalid strategy.' });
        return;
      }
      acct.strategy = body.strategy as ServerAiStrategy;
      updated = true;
    }
    if (body.maxOpenPositions !== undefined) {
      const nextMax = sanitizeMaxOpenPositions(body.maxOpenPositions);
      acct.maxOpenPositions = nextMax;
      acct.lastStatusMsg = `AI max stocks set to ${nextMax} (${Math.round(100 / nextMax)}% per trade · 5%+ target).`;
      updated = true;
    }
    if (!updated) {
      res.status(400).json({ error: 'No setting provided.' });
      return;
    }
    acct.stateUpdatedAtMs = Date.now();
    persistAiStateToDisk();
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI strategy error:', err);
    res.status(500).json({ error: 'Unable to update AI settings.' });
  }
});

app.post('/api/ai/buy', createRateLimiter('ai-buy', 60, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const acct = getOrCreateSingleAccount(ownerId);
    const body = parseJsonBody(req.body);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }
    const requestedSymbol = typeof body.symbol === 'string' ? sanitizeSymbol(body.symbol) : '';
    const isManualOrder = body.manual === true;
    const quotesMap = await collectLiveMarketQuotesMap(
      requestedSymbol ? [requestedSymbol, ...acct.openPositions.map((p) => p.symbol)] : acct.openPositions.map((p) => p.symbol)
    );
    const accountReturnPct = computeServerAiReturnPct(acct, quotesMap);

    const buyMarketStatus = computeMarketStatus(Array.from(quotesMap.values()));

    // Optional manual order sizing (for the Demo Buy ticket on the exact same single account)
    if (isManualOrder && requestedSymbol) {
      const q = quotesMap.get(requestedSymbol);
      if (!q || q.priceEur <= 0) {
        res.status(404).json({ error: `Live quote for ${requestedSymbol} not found.` });
        return;
      }
      const t212Exec = estimateT212ServerExecution(q);
      const entryPriceEur = t212Exec.buyPriceEur;
      let shares = 0;
      let requestedEur = 0;
      if (body.shares !== undefined && Number(body.shares) > 0) {
        shares = Math.round(Number(body.shares) * 10000) / 10000;
        requestedEur = roundMoney2(shares * entryPriceEur);
      } else if (body.amountEur !== undefined && Number(body.amountEur) > 0) {
        requestedEur = roundMoney2(Number(body.amountEur));
        shares = Math.round((requestedEur / entryPriceEur) * 10000) / 10000;
      }
      if (!Number.isFinite(shares) || shares <= 0) {
        res.status(400).json({ error: 'Order amount must be greater than zero.' });
        return;
      }
      const rawStop = Number(body.stopLossEur);
      const rawT1 = Number(body.target1Eur);
      const rawT2 = Number(body.target2Eur);
      const rawNote =
        typeof body.notes === 'string'
          ? body.notes.replace(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, 200)
          : '';

      // If exchange is closed, queue as a Trading 212-style PENDING order until market opens!
      if (!isQuoteRegularMarketOpen(q, buyMarketStatus)) {
        const queued = queuePendingOrder(acct, q, 'MANUAL', requestedEur, {
          stopLossEur: Number.isFinite(rawStop) && rawStop > 0 ? rawStop : undefined,
          target1Eur: Number.isFinite(rawT1) && rawT1 > 0 ? rawT1 : undefined,
          target2Eur: Number.isFinite(rawT2) && rawT2 > 0 ? rawT2 : undefined,
          notes: rawNote || undefined,
        });
        if (!queued.ok) {
          res.status(409).json({ error: queued.error });
          return;
        }
        persistAiStateToDisk();
        res.json(serializeAiState(acct));
        return;
      }

      const costEur = roundMoney2(shares * entryPriceEur);
      if (costEur > acct.cashBalanceEur + 0.01) {
        res.status(409).json({
          error: `Not enough cash. Cost is €${costEur.toFixed(2)}, available is €${acct.cashBalanceEur.toFixed(2)}.`,
        });
        return;
      }
      const stopLossEur = Number.isFinite(rawStop) && rawStop > 0 ? roundPrice(rawStop) : roundPrice(entryPriceEur * 0.94);
      const target1Eur = Number.isFinite(rawT1) && rawT1 > 0 ? roundPrice(rawT1) : roundPrice(entryPriceEur * 1.1);
      const target2Eur = Number.isFinite(rawT2) && rawT2 > 0 ? roundPrice(rawT2) : roundPrice(entryPriceEur * 1.2);
      const now = Date.now();
      const pos: ServerAiPosition = {
        id: `man_${now}_${crypto.randomBytes(4).toString('hex')}`,
        symbol: q.symbol,
        name: q.name.slice(0, 80),
        status: 'open',
        shares,
        entryPriceEur,
        stopLossEur,
        target1Eur,
        target2Eur,
        peakPriceEur: entryPriceEur,
        holdHorizon: 'HOLD_1H',
        holdLabel: 'Manual trade',
        notes: rawNote ? `MANUAL: ${rawNote}` : 'MANUAL: Demo Buy',
        createdAtMs: now,
        updatedAtMs: now,
      };
      acct.openPositions = [pos, ...acct.openPositions];
      acct.cashBalanceEur = Math.max(0, roundMoney2(acct.cashBalanceEur - costEur));
      acct.stateUpdatedAtMs = now;
      acct.lastStatusMsg = `Bought €${costEur.toFixed(2)} of ${q.symbol} at €${entryPriceEur.toFixed(entryPriceEur < 1 ? 4 : 3)} (incl. T212 +${t212Exec.buyMarkupPct.toFixed(2)}%)`;
      pushServerAiLog(acct, {
        action: 'BUY',
        symbol: q.symbol,
        priceEur: entryPriceEur,
        amountEur: costEur,
        reason: `${rawNote || 'Manual demo buy'} · T212 +${t212Exec.buyMarkupPct.toFixed(2)}%`,
      });
      persistAiStateToDisk();
      res.json(serializeAiState(acct));
      return;
    }

    const computeAiOrderEur = (): number => {
      let openVal = 0;
      for (const p of acct.openPositions) {
        const heldQ = quotesMap.get(p.symbol) ?? quoteCache.get(p.symbol)?.quote;
        const liveP = heldQ && heldQ.priceEur > 0 ? estimateT212ServerExecution(heldQ).sellPriceEur : p.entryPriceEur;
        openVal += p.shares * liveP;
      }
      const equityEur = Math.max(
        acct.startingBalanceEur,
        acct.cashBalanceEur + sumReservedEur(acct) + openVal
      );
      const desiredEur = roundMoney2(equityEur * getEffectiveAllocationPct(acct));
      const minTradeEur = acct.cashBalanceEur >= 5 ? 5 : acct.cashBalanceEur;
      return Math.min(acct.cashBalanceEur, Math.max(minTradeEur, desiredEur));
    };

    let candidate: ServerAiScoredPick | undefined;
    if (requestedSymbol) {
      const q = quotesMap.get(requestedSymbol);
      if (!q || q.priceEur <= 0) {
        res.status(404).json({ error: `Live quote for ${requestedSymbol} not found.` });
        return;
      }
      if (acct.openPositions.some((p) => p.symbol === requestedSymbol)) {
        res.status(409).json({ error: `You already hold ${requestedSymbol} in your demo account.` });
        return;
      }
      if ((acct.pendingOrders ?? []).some((o) => o.symbol === requestedSymbol)) {
        res.status(409).json({ error: `${requestedSymbol} is already queued and waiting for market open.` });
        return;
      }
      // If market is closed, save AI buy as a PENDING order until the exchange opens!
      if (!isQuoteRegularMarketOpen(q, buyMarketStatus)) {
        const queued = queuePendingOrder(acct, q, 'AI', computeAiOrderEur());
        if (!queued.ok) {
          res.status(409).json({ error: queued.error });
          return;
        }
        persistAiStateToDisk();
        res.json(serializeAiState(acct));
        return;
      }
      candidate = scoreQuoteForServerAi(q, acct.strategy, accountReturnPct);
    } else {
      const heldOrQueued = new Set([
        ...acct.openPositions.map((p) => p.symbol),
        ...(acct.pendingOrders ?? []).map((o) => o.symbol),
      ]);
      if (!buyMarketStatus.anyRegularOpen) {
        // Queue top non-bearish pick for the next market open
        const nextOpenPick = Array.from(quotesMap.values())
          .filter((q) => q.priceEur > 0.05 && q.priceEur <= 20 && !heldOrQueued.has(q.symbol))
          .map((q) => scoreQuoteForServerAi(q, acct.strategy, accountReturnPct))
          .sort((a, b) => b.score - a.score)
          .find((p) => p.side !== 'AVOID');
        if (!nextOpenPick) {
          res.status(409).json({ error: 'No non-bearish stock available to queue right now.' });
          return;
        }
        const queued = queuePendingOrder(acct, nextOpenPick.quote, 'AI', computeAiOrderEur());
        if (!queued.ok) {
          res.status(409).json({ error: queued.error });
          return;
        }
        persistAiStateToDisk();
        res.json(serializeAiState(acct));
        return;
      }
      candidate = Array.from(quotesMap.values())
        .filter(
          (q) =>
            q.priceEur > 0.05 &&
            q.priceEur <= 20 &&
            !heldOrQueued.has(q.symbol) &&
            isQuoteRegularMarketOpen(q, buyMarketStatus)
        )
        .map((q) => scoreQuoteForServerAi(q, acct.strategy, accountReturnPct))
        .sort((a, b) => b.score - a.score)
        .find((p) => p.side !== 'AVOID');
    }

    if (!candidate) {
      res.status(409).json({ error: 'No fresh open-market non-bearish stock available right now.' });
      return;
    }
    if (!executeServerAiBuy(acct, candidate, true)) {
      res.status(409).json({ error: 'Not enough free cash left. Close a trade or update balance.' });
      return;
    }
    persistAiStateToDisk();
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI buy error:', err);
    res.status(500).json({ error: 'Unable to execute buy.' });
  }
});

app.post('/api/ai/cancel-order', createRateLimiter('ai-cancel', 60, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const body = parseJsonBody(req.body);
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(orderId)) {
      res.status(400).json({ error: 'Invalid order ID.' });
      return;
    }
    const acct = getOrCreateSingleAccount(ownerId);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }
    const ord = (acct.pendingOrders ?? []).find((o) => o.id === orderId);
    if (!ord) {
      res.status(404).json({ error: 'Pending order not found.' });
      return;
    }
    acct.pendingOrders = (acct.pendingOrders ?? []).filter((o) => o.id !== orderId);
    acct.cashBalanceEur = roundMoney2(acct.cashBalanceEur + ord.reservedEur);
    acct.stateUpdatedAtMs = Date.now();
    acct.lastStatusMsg = `Cancelled queued ${ord.symbol} order — refunded €${ord.reservedEur.toFixed(2)}.`;
    pushServerAiLog(acct, {
      action: 'INFO',
      symbol: ord.symbol,
      priceEur: ord.estimatedPriceEur,
      amountEur: ord.reservedEur,
      reason: `Cancelled queued ${ord.mode === 'MANUAL' ? 'demo' : 'AI'} buy (cash refunded)`,
    });
    persistAiStateToDisk();
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI cancel order error:', err);
    res.status(500).json({ error: 'Unable to cancel pending order.' });
  }
});

app.post('/api/ai/close', createRateLimiter('ai-close', 60, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const body = parseJsonBody(req.body);
    const positionId = typeof body.positionId === 'string' ? body.positionId.trim() : '';
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(positionId)) {
      res.status(400).json({ error: 'Invalid position ID.' });
      return;
    }
    const acct = getOrCreateSingleAccount(ownerId);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }
    const pos = acct.openPositions.find((p) => p.id === positionId);
    if (!pos) {
      res.status(404).json({ error: 'Open position not found.' });
      return;
    }
    const fx = await getFxRates();
    const liveQuote = await fetchYahooQuote(pos.symbol, fx);
    const isManualPos = Boolean(pos.notes?.startsWith('MANUAL:'));
    if (!isManualPos) {
      const closeStatus = computeMarketStatus([
        ...(liveQuote ? [liveQuote] : []),
        ...Array.from(quoteCache.values()).map((c) => c.quote),
      ]);
      const quoteForCheck = liveQuote ?? ({ symbol: pos.symbol, region: pos.symbol.includes('.') ? 'EU' : 'US', marketState: 'UNKNOWN' } as StockQuoteServer);
      if (!isQuoteRegularMarketOpen(quoteForCheck, closeStatus)) {
        res.status(409).json({
          error: `Market is closed for ${pos.symbol} (${closeStatus.label}). AI positions cannot be sold while the market is closed.`,
        });
        return;
      }
    }
    const exitExec = liveQuote ? estimateT212ServerExecution(liveQuote) : null;
    const exitPriceEur = exitExec ? exitExec.sellPriceEur : pos.entryPriceEur;
    const closeReason = exitExec
      ? `Manual close by user (T212 -${exitExec.sellDiscountPct.toFixed(2)}%)`
      : 'Manual close by user';
    executeServerAiClose(acct, pos, exitPriceEur, closeReason);
    persistAiStateToDisk();
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI close error:', err);
    res.status(500).json({ error: 'Unable to close position.' });
  }
});

app.post('/api/ai/reset', createRateLimiter('ai-reset', 30, 60_000), async (req, res) => {
  try {
    const ownerId = await resolveAiOwnerId(req, res);
    if (!ownerId) return;
    const body = parseJsonBody(req.body);
    const rawBalance = Number(body.startingBalanceEur);
    if (!Number.isFinite(rawBalance) || rawBalance < 1 || rawBalance > 10_000_000) {
      res.status(400).json({ error: 'Balance must be between €1 and €10,000,000.' });
      return;
    }
    const resetHistory = Boolean(body.resetHistory);
    const cleanBalance = roundMoney2(rawBalance);
    const acct = getOrCreateSingleAccount(ownerId);
    if (body.snapshot) {
      tryHydrateAccountFromSnapshot(acct, body.snapshot, true);
    }

    if (resetHistory) {
      acct.enabled = false;
      acct.startedAtMs = null;
      acct.stoppedAtMs = Date.now();
      acct.startingBalanceEur = cleanBalance;
      acct.cashBalanceEur = cleanBalance;
      acct.realizedPnlEur = 0;
      acct.tradesCount = 0;
      acct.winsCount = 0;
      acct.lossesCount = 0;
      acct.totalTicks = 0;
      acct.lastBuyAtMs = 0;
      acct.pendingOrders = [];
      acct.openPositions = [];
      acct.closedPositions = [];
      acct.logs = [];
      acct.lastStatusMsg = `Demo account restarted — €${cleanBalance.toFixed(2)}, no stocks, no trades.`;
    } else {
      const delta = cleanBalance - acct.startingBalanceEur;
      acct.startingBalanceEur = cleanBalance;
      acct.cashBalanceEur = Math.max(0, Math.min(10_000_000, roundMoney2(acct.cashBalanceEur + delta)));
      acct.lastStatusMsg = `Starting balance updated to €${cleanBalance.toFixed(2)}.`;
    }
    acct.stateUpdatedAtMs = Date.now();
    persistAiStateToDisk();
    res.json(serializeAiState(acct));
  } catch (err) {
    console.error('AI reset error:', err);
    res.status(500).json({ error: 'Unable to update demo balance.' });
  }
});

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const errObj = err as { type?: string; status?: number };
  if (errObj?.type === 'entity.parse.failed' || errObj?.status === 400) {
    res.status(400).json({ error: 'Invalid request body.' });
    return;
  }
  console.error('API error:', err);
  res.status(500).json({ error: 'Server error. Please try again.' });
});

let backgroundIntelStarted = false;
export function startBackgroundIntel() {
  if (backgroundIntelStarted || process.env.VERCEL) return;
  backgroundIntelStarted = true;
  // Defer background enrichment slightly so initial page loads & Vite transforms stay instant
  setTimeout(() => {
    void runOneSecondIntelScan();
    setInterval(() => {
      void runOneSecondIntelScan();
    }, 1_000);

    void refreshLiveNewsIntel();
    setInterval(() => {
      void refreshLiveNewsIntel();
    }, 60_000);

    void refreshAnalystTargets();
    setInterval(() => {
      void refreshAnalystTargets();
    }, 60_000);

    void refreshShortTermStats();
    setInterval(() => {
      void refreshShortTermStats();
    }, 45_000);
  }, 1_500);
}

let shutdownFlushBound = false;
export function startServerAiLoop() {
  if (aiLoopIntervalId || process.env.VERCEL) return;
  loadAiStateFromDisk();
  if (!shutdownFlushBound) {
    shutdownFlushBound = true;
    const flushAndKeep = () => {
      if (aiAccounts.size > 0) persistAiStateToDisk();
    };
    process.once('SIGTERM', flushAndKeep);
    process.once('SIGINT', flushAndKeep);
  }
  setTimeout(() => {
    void runAllActiveServerAiTicks();
    aiLoopIntervalId = setInterval(() => {
      void runAllActiveServerAiTicks();
    }, 1_000);
  }, 1_000);
}

export { app };

export default function handler(req: express.Request, res: express.Response) {
  try {
    return app(req, res);
  } catch (err) {
    console.error('API handler error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Server error. Please try again.' });
    }
  }
}
