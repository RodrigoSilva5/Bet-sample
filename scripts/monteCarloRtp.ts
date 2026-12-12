import {
  executeFastSlotSpin,
  getFeatureTriggerProbability,
  TARGET_RTP,
} from '../server/fortuneTiger.ts';
import { getRtpForStage } from '../server/rtpPolicy.ts';

// Ultra-fast deterministic 32-bit XorShift PRNG matching uniform integer intervals cleanly
class FastRng32 {
  private state: number;
  constructor(seed = 0x243f6a88) {
    this.state = seed | 0 || 0x12345678;
  }
  public nextInt = (minInclusive: number, maxExclusive: number): number => {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x;
    return minInclusive + ((x >>> 0) % (maxExclusive - minInclusive));
  };
}

export interface MonteCarloSummary {
  spins: number;
  betCents: number;
  theoreticalRtp: number;
  actualRtp: number;
  errorPctPoints: number;
  withinTolerance: boolean;
  stdDevMultiplier: number;
  zeroWinRatePct: number;
  hitFrequencyPct: number;
  ldwShareOfHitsPct: number;
  ldwTotalRatePct: number;
  trueWinRatePct: number;
  spike15To50Count: number;
  spike15To50RatePct: number;
  mysteryCardCount: number;
  fullScreen10xCount: number;
  maxConsecutiveLosses: number;
  featureTriggerProbability: number;
  durationMs: number;
}

export function runMonteCarloSimulation(
  spins = 10_000_000,
  betCents = 200,
  forceMode?: 'normal' | 'feature',
  targetRtp = TARGET_RTP
): MonteCarloSummary {
  const startedAt = Date.now();
  const rng = new FastRng32();

  let totalWagered = 0;
  let totalWon = 0;
  let multSum = 0;
  let multSqSum = 0;
  let zeroWinCount = 0;
  let totalHits = 0;
  let ldwCount = 0;
  let trueWinCount = 0;
  let spike15To50Count = 0;
  let mysteryCardCount = 0;
  let fullScreen10xCount = 0;
  let consecutiveLosses = 0;
  let maxConsecutiveLosses = 0;

  for (let i = 0; i < spins; i++) {
    const res = executeFastSlotSpin({
      betCents,
      consecutiveLosses,
      randInt: rng.nextInt,
      targetRtp,
      forceMode,
    });

    totalWagered += betCents;
    totalWon += res.totalWinCents;

    const mult = res.totalWinCents / betCents;
    multSum += mult;
    multSqSum += mult * mult;

    if (res.mysteryTriggered) {
      mysteryCardCount++;
    }
    if (res.isFullScreenWin) {
      fullScreen10xCount++;
    }

    if (res.totalWinCents === 0) {
      zeroWinCount++;
    } else {
      totalHits++;
      if (mult >= 15 && mult <= 50) {
        spike15To50Count++;
      }
      if (res.winTier === 'LDW') {
        ldwCount++;
      } else {
        trueWinCount++;
      }
    }

    consecutiveLosses = res.nextConsecutiveLosses;
    if (consecutiveLosses > maxConsecutiveLosses) {
      maxConsecutiveLosses = consecutiveLosses;
    }
  }

  const actualRtp = totalWon / totalWagered;
  const meanMult = multSum / spins;
  const variance = Math.max(0, multSqSum / spins - meanMult * meanMult);
  const stdDevMultiplier = Math.sqrt(variance);
  const errorPctPoints = Math.abs(actualRtp - targetRtp) * 100;
  const withinTolerance = errorPctPoints < 0.25;

  return {
    spins,
    betCents,
    theoreticalRtp: targetRtp,
    actualRtp,
    errorPctPoints,
    withinTolerance,
    stdDevMultiplier,
    zeroWinRatePct: (zeroWinCount / spins) * 100,
    hitFrequencyPct: (totalHits / spins) * 100,
    ldwShareOfHitsPct: totalHits > 0 ? (ldwCount / totalHits) * 100 : 0,
    ldwTotalRatePct: (ldwCount / spins) * 100,
    trueWinRatePct: (trueWinCount / spins) * 100,
    spike15To50Count,
    spike15To50RatePct: (spike15To50Count / spins) * 100,
    mysteryCardCount,
    fullScreen10xCount,
    maxConsecutiveLosses,
    featureTriggerProbability: getFeatureTriggerProbability(targetRtp),
    durationMs: Date.now() - startedAt,
  };
}

const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.includes('monteCarloRtp');

if (isCliEntry) {
  const cliSpinsArg = Number(process.argv[2]);
  const spins =
    Number.isFinite(cliSpinsArg) && cliSpinsArg >= 100_000
      ? Math.round(cliSpinsArg)
      : 10_000_000;

  const stages = [
    { label: 'Dia 1 (Estágio 1 · 96%)', rtp: getRtpForStage(1) },
    { label: 'Dia 3 / 1º Depósito (Estágio 3 · 75%)', rtp: getRtpForStage(3) },
    { label: 'Dia 5 / 2º Depósito (Estágio 5 · 55%)', rtp: getRtpForStage(5) },
    { label: 'Dia 7 / 3º+ Depósito (Estágio 7 · 40%)', rtp: getRtpForStage(7) },
  ];

  console.log('=== FORTUNE TIGER HIGH-VARIANCE MONTE CARLO VALIDATION ===');
  let allOk = true;
  for (const s of stages) {
    const summary = runMonteCarloSimulation(spins, 200, undefined, s.rtp);
    console.log(`--- ${s.label} ---`);
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.withinTolerance) {
      allOk = false;
    }
  }

  if (!allOk) {
    console.error('[FAIL] RTP real fora da tolerância de alta variância (< 0.25%).');
    process.exit(1);
  }
}
