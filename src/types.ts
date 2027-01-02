export type AppTab = 'scanner' | 'chart' | 'portfolio' | 'alerts';

export type MarketState = 'PRE' | 'REGULAR' | 'POST' | 'CLOSED' | 'UNKNOWN';

export interface MarketSessionSummary {
  anyOpen: boolean;
  anyRegularOpen: boolean;
  usState: MarketState;
  euState: MarketState;
  ukState: MarketState;
  label: string;
  detail: string;
  nextOpenText: string;
  checkedAtMs: number;
}

export type ChartInterval = '1m' | '5m' | '15m' | '1h' | '1d';

export interface CandlePoint {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ExitLevelPlan {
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
}

export interface ExitSignalEvaluation {
  status: 'HOLD' | 'WATCH' | 'TAKE_PROFIT' | 'STOP_RISK';
  headline: string;
  reasons: string[];
  rsi14: number | null;
  ema9: number | null;
  ema21: number | null;
  vwap: number | null;
  atrPct: number | null;
}

export interface StockQuote {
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
  marketState: MarketState;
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
  timeframeStats: Partial<Record<TimeframeKey, TimeframeMoveStat>> | null;
  plan: ExitLevelPlan;
  updatedAt: number;
  dataSource: 'live_yahoo';
}

export type TimeframeKey = '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '2d';

export interface TimeframeMoveStat {
  avgPct: number;
  maxPct: number;
}

export interface DemoAccountRecord {
  ownerId: string;
  startingBalanceEur: number;
  cashBalanceEur: number;
  realizedPnlEur: number;
  tradesCount: number;
  winsCount: number;
  lossesCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface NewsItem {
  id: string;
  title: string;
  link: string;
  publisher: string;
  publishedAt: string;
  sourceType: 'News' | 'Social' | 'Filing';
  sentiment: 'Bullish' | 'Neutral' | 'Bearish';
}

export interface GroundedSource {
  url: string;
  title?: string;
}

export interface CatalystAnomaly {
  symbol: string;
  companyName: string;
  estimatedPriceEur: number | null;
  catalystHeadline: string;
  sourceSummary: string;
  sourcesChecked: string[];
  sentiment: 'Bullish' | 'Mixed' | 'Bearish';
  riskLevel: 'Moderate' | 'High' | 'Extreme';
  riskWarnings: string[];
  t212Note: string;
  exitIdea: string;
  citationUrls: string[];
}

export interface ScannerIngestionResult {
  scannedAt: string;
  marketBrief: string;
  anomalies: CatalystAnomaly[];
  sources: GroundedSource[];
  eurPerUsd: number;
}

export interface PositionRecord {
  id: string;
  ownerId: string;
  symbol: string;
  name: string;
  status: 'open' | 'closed';
  shares: number;
  entryPriceEur: number;
  stopLossEur: number;
  target1Eur: number;
  target2Eur: number;
  exitPriceEur?: number;
  realizedPnlEur?: number;
  notes?: string;
  createdAtMs: number;
  updatedAtMs: number;
  closedAtMs?: number;
}

export type AlertCondition =
  | 'price_above'
  | 'price_below'
  | 'change_pct_above'
  | 'rel_volume_above';

export interface AlertRuleRecord {
  id: string;
  ownerId: string;
  symbol: string;
  condition: AlertCondition;
  threshold: number;
  label: string;
  active: boolean;
  triggered: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TriggeredAlertEvent {
  id: string;
  alertId: string;
  symbol: string;
  label: string;
  message: string;
  priceEur: number;
  triggeredAtMs: number;
}

export interface ServerAiPosition {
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
  holdHorizon: 'SCALP' | 'HOLD_1H';
  holdLabel: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
  closedAtMs?: number;
}

export interface ServerAiLogEntry {
  id: string;
  timeMs: number;
  action: 'BUY' | 'SELL' | 'INFO';
  symbol: string;
  priceEur: number;
  amountEur?: number;
  pnlEur?: number;
  reason: string;
}

export interface NewsFeedStatus {
  totalScans: number;
  lastScanAtMs: number;
  lastSource: string;
  lastCategory?: string;
  lastHeadline: string | null;
  headlinesIndexed: number;
  tickersWithNews: number;
  sourcesActive: string[];
  macroMood?: 'Risk-On' | 'Neutral' | 'Risk-Off';
  macroScore?: number;
}

export interface PendingAiOrder {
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

export interface ServerAiState {
  scope: 'user';
  enabled: boolean;
  strategy: 'scalp5' | 'conservative' | 'balanced' | 'aggressive';
  maxOpenPositions?: number;
  startingBalanceEur: number;
  cashBalanceEur: number;
  realizedPnlEur: number;
  tradesCount: number;
  winsCount: number;
  lossesCount: number;
  startedAtMs: number | null;
  stoppedAtMs: number | null;
  lastTickAtMs: number | null;
  totalTicks: number;
  stateUpdatedAtMs?: number;
  lastStatusMsg: string | null;
  openPositions: ServerAiPosition[];
  closedPositions: ServerAiPosition[];
  pendingOrders?: PendingAiOrder[];
  logs: ServerAiLogEntry[];
  serverContinuousLoop: boolean;
  activeBackgroundCount: number;
  isFreshAccount?: boolean;
  marketStatus?: MarketSessionSummary;
  intelStatus?: NewsFeedStatus;
}
