import type { StockQuote } from '../types';

export interface T212ExecutionBreakdown {
  midPriceEur: number;
  halfSpreadPct: number;
  fxFeePct: number;
  stampDutyPct: number;
  buyMarkupPct: number;
  sellDiscountPct: number;
  buyPriceEur: number;
  sellPriceEur: number;
}

type T212QuoteLike = Pick<StockQuote, 'symbol' | 'priceEur' | 'currency' | 'region' | 'avgVolume'>;

function roundT212ExecPrice(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value < 10) return Math.round(value * 10000) / 10000;
  return Math.round(value * 1000) / 1000;
}

export function estimateT212Execution(quote: T212QuoteLike): T212ExecutionBreakdown {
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

  // Trading 212 EUR account charges 0.15% FX conversion fee on non-EUR buys & sells
  const fxFeePct = isEur ? 0 : 0.15;
  // UK Stamp Duty Reserve Tax (0.50%) applies on London share buys
  const stampDutyPct = isUk ? 0.5 : 0;

  const buyMarkupPct = Math.round((halfSpreadPct + fxFeePct + stampDutyPct) * 100) / 100;
  const sellDiscountPct = Math.round((halfSpreadPct + fxFeePct) * 100) / 100;

  const buyPriceEur = roundT212ExecPrice(mid * (1 + buyMarkupPct / 100));
  const sellPriceEur = Math.max(0.0001, roundT212ExecPrice(mid * (1 - sellDiscountPct / 100)));

  return {
    midPriceEur: mid,
    halfSpreadPct,
    fxFeePct,
    stampDutyPct,
    buyMarkupPct,
    sellDiscountPct,
    buyPriceEur,
    sellPriceEur,
  };
}

export function getT212BuyPriceEur(quote: T212QuoteLike): number {
  return estimateT212Execution(quote).buyPriceEur;
}

export function getT212SellPriceEur(quote: T212QuoteLike): number {
  return estimateT212Execution(quote).sellPriceEur;
}
