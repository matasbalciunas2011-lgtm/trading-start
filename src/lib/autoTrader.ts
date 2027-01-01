import { roundPrice } from './indicators';
import type { PositionRecord, StockQuote } from '../types';

export type AiStrategy = 'scalp5' | 'conservative' | 'balanced' | 'aggressive';

export type AiHoldHorizon = 'SCALP' | 'HOLD_1H';

export interface AiPick {
  quote: StockQuote;
  score: number;
  side: 'BUY' | 'HOLD' | 'AVOID';
  holdHorizon: AiHoldHorizon;
  holdLabel: string;
  reasons: string[];
  allocationPct: number;
  stopLossEur: number;
  target1Eur: number;
  target2Eur: number;
  suggestedMoveLabel: string;
}

export interface AiExitDecision {
  position: PositionRecord;
  exitPriceEur: number;
  reason: string;
}

export interface AiLogEntry {
  id: string;
  timeMs: number;
  action: 'BUY' | 'SELL' | 'SKIP';
  symbol: string;
  priceEur: number;
  amountEur?: number;
  pnlEur?: number;
  reason: string;
}

export interface AiRiskState {
  mode: 'normal' | 'profit_lock' | 'drawdown_brake';
  label: string;
  sizeMultiplier: number;
  extraMinScore: number;
  tightStopScale: number;
}

export const AI_STRATEGY_CONFIG: Record<
  AiStrategy,
  {
    label: string;
    description: string;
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
    cycleIntervalMs: number;
    dailyTargetPct: number;
    drawdownBrakePct: number;
  }
> = {
  scalp5: {
    label: '5% Goal (Capital Shield)',
    description: 'Bigger focused trades (~32% each), strict stops & fast breakeven lock targeting +5%/day',
    minScoreToBuy: 50,
    maxOpenPositions: 3,
    allocationPct: 0.32,
    allowExtremeRisk: false,
    stopLossPct: 1.2,
    takeProfitPct: 3.0,
    breakevenArmPct: 0.55,
    breakevenFloorPct: 0.15,
    trailingArmPct: 1.0,
    trailingDropPct: 0.35,
    buyCooldownMs: 3_000,
    cycleIntervalMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -1.0,
  },
  conservative: {
    label: 'Steady',
    description: 'Focused lower-risk picks (~30% each), tight breakeven shield, avoids Extreme swings',
    minScoreToBuy: 56,
    maxOpenPositions: 3,
    allocationPct: 0.3,
    allowExtremeRisk: false,
    stopLossPct: 1.5,
    takeProfitPct: 4.0,
    breakevenArmPct: 0.65,
    breakevenFloorPct: 0.18,
    trailingArmPct: 1.4,
    trailingDropPct: 0.45,
    buyCooldownMs: 4_000,
    cycleIntervalMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -0.8,
  },
  balanced: {
    label: 'Balanced',
    description: 'Mix of momentum, real news catalysts & dip setups (~32% each) with tight profit locks',
    minScoreToBuy: 52,
    maxOpenPositions: 3,
    allocationPct: 0.32,
    allowExtremeRisk: true,
    stopLossPct: 2.0,
    takeProfitPct: 5.5,
    breakevenArmPct: 0.8,
    breakevenFloorPct: 0.2,
    trailingArmPct: 1.8,
    trailingDropPct: 0.6,
    buyCooldownMs: 3_000,
    cycleIntervalMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -1.2,
  },
  aggressive: {
    label: 'Fast Movers',
    description: 'Up to 4 volatile stocks (~24% each) targeting big real intraday swings with breakeven locks',
    minScoreToBuy: 46,
    maxOpenPositions: 4,
    allocationPct: 0.24,
    allowExtremeRisk: true,
    stopLossPct: 2.8,
    takeProfitPct: 8.5,
    breakevenArmPct: 1.0,
    breakevenFloorPct: 0.25,
    trailingArmPct: 2.2,
    trailingDropPct: 0.75,
    buyCooldownMs: 2_500,
    cycleIntervalMs: 1_000,
    dailyTargetPct: 5,
    drawdownBrakePct: -1.8,
  },
};

export function getAiRiskState(strategy: AiStrategy, accountReturnPct = 0): AiRiskState {
  const cfg = AI_STRATEGY_CONFIG[strategy];
  if (accountReturnPct >= cfg.dailyTargetPct) {
    return {
      mode: 'profit_lock',
      label: 'Profit Shield Active (+5% reached)',
      sizeMultiplier: 0.75,
      extraMinScore: 10,
      tightStopScale: 0.7,
    };
  }
  if (accountReturnPct <= cfg.drawdownBrakePct) {
    return {
      mode: 'drawdown_brake',
      label: 'Drawdown Brake Active',
      sizeMultiplier: 0.7,
      extraMinScore: 12,
      tightStopScale: 0.75,
    };
  }
  return {
    mode: 'normal',
    label: 'Capital Shield Active',
    sizeMultiplier: 1,
    extraMinScore: 0,
    tightStopScale: 1,
  };
}

export function isAiPosition(pos: PositionRecord): boolean {
  return Boolean(pos.notes && pos.notes.startsWith('AI:'));
}

export function evaluateHoldHorizon(quote: StockQuote): {
  horizon: AiHoldHorizon;
  label: string;
} {
  if (quote.driverLabel === 'Dilution Risk' || quote.newsSentiment === 'Bearish') {
    return { horizon: 'SCALP', label: 'Quick exit / Scalp' };
  }
  const move1h = quote.timeframeStats?.['1h']?.avgPct ?? quote.avg2hMovePct ?? 0;
  const move2h = quote.timeframeStats?.['2h']?.avgPct ?? quote.avg2hMovePct ?? 0;
  const bullishNews = quote.newsSentiment === 'Bullish' && quote.newsScore >= 16;
  const strongRoom =
    (quote.upside5dPct !== null && quote.upside5dPct >= 4) || quote.plan.reward1Pct >= 4.5;
  const healthyTrend =
    quote.changePct >= 0.2 && quote.changePct <= 8.5 && quote.relVolume >= 1.15;
  const enoughSwing = move1h >= 1.2 || move2h >= 2.2;

  if ((bullishNews && strongRoom && quote.changePct >= -0.5) || (healthyTrend && strongRoom && enoughSwing)) {
    return { horizon: 'HOLD_1H', label: 'Hold 1h+ (upside setup)' };
  }
  return { horizon: 'SCALP', label: '1–2m Scalp' };
}

export function scoreStockForAi(
  quote: StockQuote,
  strategy: AiStrategy,
  accountReturnPct = 0
): AiPick {
  const cfg = AI_STRATEGY_CONFIG[strategy];
  const riskState = getAiRiskState(strategy, accountReturnPct);
  const reasons: string[] = [];
  let score = 20;

  // 1) Real news & social catalyst score (verified live RSS)
  if (quote.newsSentiment === 'Bullish') {
    const bonus = Math.min(28, Math.max(12, Math.round(quote.newsScore * 0.55)));
    score += bonus;
    reasons.push(
      quote.driverLabel ? `Bullish ${quote.driverLabel}` : `Bullish news (+${quote.newsScore})`
    );
  } else if (quote.newsSentiment === 'Bearish') {
    score -= Math.min(40, Math.max(18, Math.abs(quote.newsScore) * 0.7));
    reasons.push(
      quote.driverLabel ? `Bearish ${quote.driverLabel}` : `Bearish news (${quote.newsScore})`
    );
  }

  // Dilution / offering hard penalty
  if (quote.driverLabel === 'Dilution Risk') {
    score -= 55;
    reasons.push('Offering/dilution risk');
  }

  // 2) Real measured 15m / 1h / 2h / 1d swing activity (stocks must actually move to scalp!)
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

  // 3) Real intraday momentum & dip entry (strictly avoid chasing vertical spikes or falling knives)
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

  // 4) Real unusual volume confirmation (protects against thin/illiquid spreads)
  if (quote.relVolume >= 1.25) {
    score += Math.min(18, Math.round((quote.relVolume - 0.9) * 8));
    reasons.push(`${quote.relVolume.toFixed(1)}x volume`);
  } else if (quote.relVolume > 0 && quote.relVolume < 0.55) {
    score -= 10;
  }

  // 5) Real structural upside room to resistance
  if (quote.plan.reward1Pct >= 3.5 && quote.plan.riskRewardRatio >= 1.25) {
    score += Math.min(14, Math.round(quote.plan.reward1Pct * 0.65));
  }

  // 6) Risk discipline
  if (!cfg.allowExtremeRisk && quote.riskRating === 'Extreme') {
    score -= 40;
    reasons.push('Too volatile for shield');
  } else if ((strategy === 'conservative' || strategy === 'scalp5') && quote.riskRating === 'Moderate') {
    score += 10;
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const effectiveStopPct = Math.max(0.5, cfg.stopLossPct * riskState.tightStopScale);
  const entry = Math.max(0.0001, quote.priceEur);
  const stopLossEur = roundPrice(entry * (1 - effectiveStopPct / 100));
  const target1Eur = roundPrice(entry * (1 + cfg.takeProfitPct / 100));
  const target2Eur = roundPrice(entry * (1 + (cfg.takeProfitPct * 1.6) / 100));
  const requiredScore = cfg.minScoreToBuy + riskState.extraMinScore;

  const horizonInfo = evaluateHoldHorizon(quote);
  const side: AiPick['side'] =
    quote.driverLabel === 'Dilution Risk' || quote.newsSentiment === 'Bearish' || quote.changePct < -6
      ? 'AVOID'
      : finalScore >= requiredScore && (cfg.allowExtremeRisk || quote.riskRating !== 'Extreme')
      ? 'BUY'
      : 'HOLD';

  const suggestedMoveLabel =
    horizonInfo.horizon === 'HOLD_1H'
      ? move1hLabel(quote)
      : move15m > 0
      ? `±${move15m.toFixed(1)}% / 15m`
      : move2h > 0
      ? `±${move2h.toFixed(1)}% / 2h`
      : move1d > 0
      ? `±${move1d.toFixed(1)}% / 1d`
      : 'Live data';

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
    allocationPct: Math.max(0.18, Math.round(cfg.allocationPct * riskState.sizeMultiplier * 100) / 100),
    stopLossEur,
    target1Eur,
    target2Eur,
    suggestedMoveLabel,
  };
}

function move1hLabel(quote: StockQuote): string {
  const m1h = quote.timeframeStats?.['1h']?.avgPct ?? quote.avg2hMovePct ?? 0;
  return m1h > 0 ? `±${m1h.toFixed(1)}% / 1h` : '1h+ trend';
}

export function rankTopAiPicks(
  quotes: StockQuote[],
  strategy: AiStrategy,
  maxPriceEur = 20,
  limitCount = 6,
  accountReturnPct = 0
): AiPick[] {
  const valid = quotes.filter((q) => q.priceEur > 0.05 && q.priceEur <= maxPriceEur);
  const scored = valid.map((q) => scoreStockForAi(q, strategy, accountReturnPct));
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limitCount);
}

export function evaluateAiExit(
  openPositions: PositionRecord[],
  quotesMap: Map<string, StockQuote>,
  peakPrices: Map<string, number>,
  strategy: AiStrategy,
  accountReturnPct = 0
): AiExitDecision | null {
  const cfg = AI_STRATEGY_CONFIG[strategy];
  const riskState = getAiRiskState(strategy, accountReturnPct);
  const tightDropPct = Math.max(0.2, cfg.trailingDropPct * riskState.tightStopScale);

  const nowMs = Date.now();
  for (const pos of openPositions) {
    if (!isAiPosition(pos)) continue;
    const q = quotesMap.get(pos.symbol);
    if (!q || q.priceEur <= 0) continue;

    const live = q.priceEur;
    const prevPeak = peakPrices.get(pos.id) ?? pos.entryPriceEur;
    const peak = Math.max(prevPeak, live, pos.entryPriceEur);
    peakPrices.set(pos.id, peak);

    const holdMs = Math.max(0, nowMs - (pos.createdAtMs || nowMs));
    const { horizon } = evaluateHoldHorizon(q);
    const isHourlyHold = horizon === 'HOLD_1H';

    const pnlPct = pos.entryPriceEur > 0 ? ((live - pos.entryPriceEur) / pos.entryPriceEur) * 100 : 0;
    const peakGainPct =
      pos.entryPriceEur > 0 ? ((peak - pos.entryPriceEur) / pos.entryPriceEur) * 100 : 0;
    const pullbackFromPeakPct = peak > 0 ? ((peak - live) / peak) * 100 : 0;

    // 1) Hard take-profit target hit (always bank full target)
    if (pos.target1Eur > 0 && live >= pos.target1Eur) {
      return {
        position: pos,
        exitPriceEur: live,
        reason: `Take-profit hit (+${pnlPct.toFixed(2)}%)`,
      };
    }

    // 2) Emergency live news exits (always exit regardless of hold horizon)
    if (q.driverLabel === 'Dilution Risk') {
      return {
        position: pos,
        exitPriceEur: live,
        reason: `News dilution exit (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`,
      };
    }
    if (q.newsSentiment === 'Bearish' && q.newsScore <= -15) {
      return {
        position: pos,
        exitPriceEur: live,
        reason: `Bearish news exit (${q.newsScore})`,
      };
    }

    // 3) Hard capital-protection stop-loss
    if (pos.stopLossEur > 0 && live <= pos.stopLossEur) {
      return {
        position: pos,
        exitPriceEur: live,
        reason: `Stop-loss cut (${pnlPct.toFixed(2)}%)`,
      };
    }

    // 4) Fast 1–2 minute scalp exits when live data does NOT predict a 1h+ climb
    if (!isHourlyHold) {
      if (holdMs >= 60_000 && pnlPct >= 0.35 && pullbackFromPeakPct >= 0.15) {
        return {
          position: pos,
          exitPriceEur: live,
          reason: `Fast scalp profit (${Math.floor(holdMs / 1000)}s · +${pnlPct.toFixed(2)}%)`,
        };
      }
      if (holdMs >= 120_000 && pnlPct >= 0.2) {
        return {
          position: pos,
          exitPriceEur: live,
          reason: `2m scalp bank (+${pnlPct.toFixed(2)}%)`,
        };
      }
      if (holdMs >= 180_000 && pnlPct <= -0.1 && pnlPct > -0.6 && q.newsSentiment !== 'Bullish') {
        return {
          position: pos,
          exitPriceEur: live,
          reason: `Stalled scalp exit (${pnlPct.toFixed(2)}%)`,
        };
      }
    }

    // 5) Profit ratchet floors (1h+ holds get slightly wider breathing room so hourly trends don't get shook out early)
    const beArm = isHourlyHold ? Math.max(cfg.breakevenArmPct, 0.9) : cfg.breakevenArmPct;
    let ratchetFloorPct: number | null = null;
    if (peakGainPct >= 4.0) ratchetFloorPct = isHourlyHold ? 2.8 : 3.1;
    else if (peakGainPct >= 3.0) ratchetFloorPct = isHourlyHold ? 1.9 : 2.2;
    else if (peakGainPct >= 2.0) ratchetFloorPct = isHourlyHold ? 1.1 : 1.35;
    else if (peakGainPct >= 1.2) ratchetFloorPct = isHourlyHold ? 0.5 : 0.65;
    else if (peakGainPct >= beArm) ratchetFloorPct = cfg.breakevenFloorPct;

    if (ratchetFloorPct !== null && pnlPct <= ratchetFloorPct) {
      return {
        position: pos,
        exitPriceEur: live,
        reason:
          ratchetFloorPct <= cfg.breakevenFloorPct
            ? `Breakeven shield exit (+${pnlPct.toFixed(2)}% from peak +${peakGainPct.toFixed(2)}%)`
            : `Profit ratchet lock (+${pnlPct.toFixed(2)}% from peak +${peakGainPct.toFixed(2)}%)`,
      };
    }

    // 6) Trailing profit lock: protect gains on fast pullback
    const trailArm = isHourlyHold ? Math.max(cfg.trailingArmPct, 1.6) : cfg.trailingArmPct;
    const trailDrop = isHourlyHold ? Math.max(tightDropPct, 0.6) : tightDropPct;
    if (peakGainPct >= trailArm && pullbackFromPeakPct >= trailDrop && pnlPct > 0.15) {
      return {
        position: pos,
        exitPriceEur: live,
        reason: `${isHourlyHold ? '1h+ hold' : 'Scalp'} trailing lock (+${pnlPct.toFixed(2)}% from peak +${peakGainPct.toFixed(2)}%)`,
      };
    }
  }
  return null;
}
