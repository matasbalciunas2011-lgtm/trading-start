import type { CandlePoint, ExitLevelPlan, ExitSignalEvaluation } from '../types';

export function calculateEMA(values: number[], period: number): Array<number | null> {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) {
    let ema = values[0];
    for (let i = 0; i < values.length; i++) {
      ema = values[i] * k + ema * (1 - k);
      out[i] = ema;
    }
    return out;
  }

  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let ema = sum / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calculateVWAPSeries(candles: CandlePoint[]): Array<number | null> {
  if (candles.length === 0) return [];
  const out: Array<number | null> = [];
  let cumPV = 0;
  let cumVol = 0;
  let lastDay = '';

  for (const c of candles) {
    const d = new Date(c.time * 1000).toISOString().slice(0, 10);
    if (d !== lastDay) {
      cumPV = 0;
      cumVol = 0;
      lastDay = d;
    }
    const typical = (c.high + c.low + c.close) / 3;
    const vol = Math.max(c.volume || 0, 1);
    cumPV += typical * vol;
    cumVol += vol;
    out.push(cumVol > 0 ? cumPV / cumVol : typical);
  }
  return out;
}

export function calculateRSI(closes: number[], period = 14): number | null {
  if (closes.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;
  }
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

export function calculateATR(candles: CandlePoint[], period = 14): number | null {
  if (candles.length < 2) return null;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1];
    const curr = candles[i];
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-period);
  if (slice.length === 0) return null;
  return slice.reduce((acc, v) => acc + v, 0) / slice.length;
}

export function roundPrice(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 1) return Math.round(value * 10000) / 10000;
  if (value < 5) return Math.round(value * 1000) / 1000;
  return Math.round(value * 100) / 100;
}

export function computeExitPlan(currentPriceEur: number, atrEur: number | null): ExitLevelPlan {
  const safePrice = Math.max(currentPriceEur, 0.01);
  const fallbackVol = safePrice * 0.05;
  const vol = atrEur && atrEur > 0 ? Math.min(Math.max(atrEur * 1.8, safePrice * 0.03), safePrice * 0.16) : fallbackVol;

  const buyDipEur = roundPrice(Math.max(safePrice - vol * 0.65, safePrice * 0.85));
  const sellHighEur = roundPrice(safePrice + vol * 1.75);
  const target2Eur = roundPrice(safePrice + vol * 3.0);
  const stopLossEur = roundPrice(Math.max(buyDipEur - vol * 0.75, buyDipEur * 0.88));
  const spreadEur = Math.max(0, roundPrice(sellHighEur - buyDipEur));
  const spreadPct = buyDipEur > 0 ? Math.round(((sellHighEur - buyDipEur) / buyDipEur) * 1000) / 10 : 0;
  const distanceToDipPct = buyDipEur > 0 ? Math.round(((safePrice - buyDipEur) / buyDipEur) * 1000) / 10 : 0;

  const riskPct = ((buyDipEur - stopLossEur) / Math.max(buyDipEur, 0.0001)) * 100;
  const reward1Pct = ((sellHighEur - safePrice) / safePrice) * 100;
  const reward2Pct = ((target2Eur - safePrice) / safePrice) * 100;
  const riskRewardRatio = riskPct > 0 ? Math.round((spreadPct / riskPct) * 100) / 100 : 0;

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
    nearDip: distanceToDipPct <= 2.5,
    nearHigh: safePrice >= sellHighEur * 0.96,
    riskPct: Math.round(riskPct * 10) / 10,
    reward1Pct: Math.round(reward1Pct * 10) / 10,
    reward2Pct: Math.round(reward2Pct * 10) / 10,
    riskRewardRatio,
  };
}

export interface SwingPivot {
  time: number;
  type: 'dip' | 'high';
  price: number;
}

/**
 * Finds meaningful structural swing lows (buy dips) and swing highs (sell highs)
 * while ignoring tiny short-term noise.
 */
export function detectSwingPoints(candles: CandlePoint[], minSwingPct = 2.2): SwingPivot[] {
  if (candles.length < 15) return [];
  const windowSize = Math.max(4, Math.min(8, Math.floor(candles.length / 22)));
  const raw: SwingPivot[] = [];

  for (let i = windowSize; i < candles.length - windowSize; i++) {
    const c = candles[i];
    let isLow = true;
    let isHigh = true;
    for (let j = i - windowSize; j <= i + windowSize; j++) {
      if (j === i) continue;
      if (candles[j].low <= c.low) isLow = false;
      if (candles[j].high >= c.high) isHigh = false;
    }
    if (isLow) raw.push({ time: c.time, type: 'dip', price: c.low });
    else if (isHigh) raw.push({ time: c.time, type: 'high', price: c.high });
  }

  // Filter consecutive same-type pivots to keep the strongest dip/high & enforce meaningful swing %
  const filtered: SwingPivot[] = [];
  for (const p of raw) {
    const last = filtered[filtered.length - 1];
    if (!last) {
      filtered.push(p);
      continue;
    }
    if (last.type === p.type) {
      if ((p.type === 'dip' && p.price < last.price) || (p.type === 'high' && p.price > last.price)) {
        filtered[filtered.length - 1] = p;
      }
      continue;
    }
    const pctDiff = Math.abs(p.price - last.price) / Math.max(Math.min(p.price, last.price), 0.0001) * 100;
    if (pctDiff >= minSwingPct) {
      filtered.push(p);
    }
  }

  return filtered.slice(-10);
}

export function evaluateExitSignal(
  candles: CandlePoint[],
  plan: ExitLevelPlan,
  customStopEur?: number,
  customTarget1Eur?: number
): ExitSignalEvaluation {
  if (candles.length < 3) {
    return {
      status: 'WATCH',
      headline: 'Waiting for more price bars',
      reasons: ['Not enough recent candles yet to calculate momentum and exit indicators.'],
      rsi14: null,
      ema9: null,
      ema21: null,
      vwap: null,
      atrPct: null,
    };
  }

  const closes = candles.map((c) => c.close);
  const lastPrice = closes[closes.length - 1];
  const ema9Arr = calculateEMA(closes, 9);
  const ema21Arr = calculateEMA(closes, 21);
  const vwapArr = calculateVWAPSeries(candles);
  const rsi14 = calculateRSI(closes, 14);
  const atr = calculateATR(candles, 14);

  const ema9 = ema9Arr[ema9Arr.length - 1];
  const ema21 = ema21Arr[ema21Arr.length - 1];
  const vwap = vwapArr[vwapArr.length - 1];
  const atrPct = atr && lastPrice > 0 ? (atr / lastPrice) * 100 : null;

  const stopLevel = customStopEur ?? plan.stopLossEur;
  const targetLevel = customTarget1Eur ?? plan.target1Eur;
  const reasons: string[] = [];

  if (lastPrice <= stopLevel * 1.01) {
    reasons.push(`Price (€${formatEurNumber(lastPrice)}) is at or below the stop-loss guide (€${formatEurNumber(stopLevel)}).`);
    if (vwap && lastPrice < vwap) {
      reasons.push('Trading below session VWAP confirms selling pressure.');
    }
    return {
      status: 'STOP_RISK',
      headline: 'Exit risk triggered — review stop-loss',
      reasons,
      rsi14: rsi14 !== null ? Math.round(rsi14 * 10) / 10 : null,
      ema9: ema9 !== null ? roundPrice(ema9) : null,
      ema21: ema21 !== null ? roundPrice(ema21) : null,
      vwap: vwap !== null ? roundPrice(vwap) : null,
      atrPct: atrPct !== null ? Math.round(atrPct * 100) / 100 : null,
    };
  }

  if (lastPrice >= targetLevel * 0.985 || (rsi14 !== null && rsi14 >= 74)) {
    if (lastPrice >= targetLevel * 0.985) {
      reasons.push(`Price (€${formatEurNumber(lastPrice)}) is within 1.5% of Target 1 (€${formatEurNumber(targetLevel)}).`);
    }
    if (rsi14 !== null && rsi14 >= 74) {
      reasons.push(`RSI (14) is ${rsi14.toFixed(1)} — short-term spikes above 70 often pull back sharply.`);
    }
    reasons.push('Beginners often lock in partial profit here and trail the stop-loss up to entry.');
    return {
      status: 'TAKE_PROFIT',
      headline: 'Consider taking partial profit',
      reasons,
      rsi14: rsi14 !== null ? Math.round(rsi14 * 10) / 10 : null,
      ema9: ema9 !== null ? roundPrice(ema9) : null,
      ema21: ema21 !== null ? roundPrice(ema21) : null,
      vwap: vwap !== null ? roundPrice(vwap) : null,
      atrPct: atrPct !== null ? Math.round(atrPct * 100) / 100 : null,
    };
  }

  if (ema9 !== null && ema21 !== null && vwap !== null) {
    if (lastPrice >= vwap && ema9 >= ema21) {
      reasons.push('Price is above VWAP and fast EMA 9 is above EMA 21 — intraday trend stays upward.');
      if (rsi14 !== null && rsi14 >= 45 && rsi14 < 68) {
        reasons.push(`RSI (14) is ${rsi14.toFixed(1)}, leaving room before typical overbought levels (70+).`);
      }
      return {
        status: 'HOLD',
        headline: 'Momentum intact — trail stop upward',
        reasons,
        rsi14: rsi14 !== null ? Math.round(rsi14 * 10) / 10 : null,
        ema9: roundPrice(ema9),
        ema21: roundPrice(ema21),
        vwap: roundPrice(vwap),
        atrPct: atrPct !== null ? Math.round(atrPct * 100) / 100 : null,
      };
    }

    if (lastPrice < vwap) {
      reasons.push('Price slipped below session VWAP — buyers are losing short-term control.');
    }
    if (ema9 < ema21) {
      reasons.push('Fast EMA 9 crossed below EMA 21 — watch closely before adding size.');
    }
  }

  if (reasons.length === 0) {
    reasons.push('Sideways consolidation near current price. Wait for a clear break above VWAP or tighter stop.');
  }

  return {
    status: 'WATCH',
    headline: 'Watch closely — momentum cooling',
    reasons,
    rsi14: rsi14 !== null ? Math.round(rsi14 * 10) / 10 : null,
    ema9: ema9 !== null ? roundPrice(ema9) : null,
    ema21: ema21 !== null ? roundPrice(ema21) : null,
    vwap: vwap !== null ? roundPrice(vwap) : null,
    atrPct: atrPct !== null ? Math.round(atrPct * 100) / 100 : null,
  };
}

export function formatEurNumber(value: number): string {
  if (!Number.isFinite(value)) return '0.00';
  if (Math.abs(value) < 1 && Math.abs(value) > 0) return value.toFixed(4);
  if (Math.abs(value) < 5 && Math.abs(value) > 0) return value.toFixed(3);
  return value.toFixed(2);
}

export function formatEur(value: number): string {
  return `€${formatEurNumber(value)}`;
}

export function formatSignedEur(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}€${formatEurNumber(Math.abs(value))}`;
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return String(Math.round(vol));
}
