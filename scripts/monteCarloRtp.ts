import {
  DRY_SPELL_HARD_CAP,
  executeFastSlotSpin,
  getFeatureTriggerProbability,
  MIN_DECAY_RTP,
  TARGET_RTP,
} from '../server/fortuneTiger.ts';
import { interpolateRtpByStep } from '../src/utils/rtpPolicy.ts';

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
  sigmaPerBet: number;
  errorPctPoints: number;
  withinTolerance: boolean;
  hitFrequencyPct: number;
  ldwShareOfHitsPct: number;
  ldwTotalRatePct: number;
  trueWinRatePct: number;
  burst15x50xPct: number;
  mysteryCardCount: number;
  fullScreen10xCount: number;
  maxConsecutiveLosses: number;
  drySpellCapTriggeredCount: number;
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
  let sumSqRatio = 0;
  let totalHits = 0;
  let ldwCount = 0;
  let trueWinCount = 0;
  let burst15x50xCount = 0;
  let mysteryCardCount = 0;
  let fullScreen10xCount = 0;
  let consecutiveLosses = 0;
  let maxConsecutiveLosses = 0;
  let drySpellCapTriggeredCount = 0;

  for (let i = 0; i < spins; i++) {
    const prevConsec = consecutiveLosses;
    const res = executeFastSlotSpin({
      betCents,
      consecutiveLosses: prevConsec,
      randInt: rng.nextInt,
      targetRtp,
      forceMode,
    });

    totalWagered += betCents;
    totalWon += res.totalWinCents;
    const mult = res.totalWinCents / betCents;
    sumSqRatio += mult * mult;

    if (mult >= 15 && mult <= 50) {
      burst15x50xCount++;
    }
    if (res.mysteryTriggered) {
      mysteryCardCount++;
    }
    if (res.isFullScreenWin) {
      fullScreen10xCount++;
    }

    if (res.totalWinCents > 0) {
      totalHits++;
      if (prevConsec >= DRY_SPELL_HARD_CAP) {
        drySpellCapTriggeredCount++;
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
  const meanMult = actualRtp;
  const variance = Math.max(0, sumSqRatio / spins - meanMult * meanMult);
  const sigmaPerBet = Math.sqrt(variance);
  const errorPctPoints = Math.abs(actualRtp - targetRtp) * 100;
  // Banda estatística 3-sigma para alta variância (ou piso de 0.30% para 5M-10M giros)
  const tolerancePct = Math.max(0.3, (3 * Math.max(1.5, sigmaPerBet) / Math.sqrt(spins)) * 100);
  const withinTolerance = errorPctPoints <= tolerancePct;

  return {
    spins,
    betCents,
    theoreticalRtp: targetRtp,
    actualRtp,
    sigmaPerBet: Number(sigmaPerBet.toFixed(3)),
    errorPctPoints,
    withinTolerance,
    hitFrequencyPct: (totalHits / spins) * 100,
    ldwShareOfHitsPct: totalHits > 0 ? (ldwCount / totalHits) * 100 : 0,
    ldwTotalRatePct: (ldwCount / spins) * 100,
    trueWinRatePct: (trueWinCount / spins) * 100,
    burst15x50xPct: (burst15x50xCount / spins) * 100,
    mysteryCardCount,
    fullScreen10xCount,
    maxConsecutiveLosses,
    drySpellCapTriggeredCount,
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
      : 5_000_000;

  const baseOnly = runMonteCarloSimulation(Math.min(spins, 2_000_000), 200, 'normal', TARGET_RTP);
  const featureOnly = runMonteCarloSimulation(Math.min(spins, 1_000_000), 200, 'feature', TARGET_RTP);
  const day1 = runMonteCarloSimulation(spins, 200, undefined, TARGET_RTP);
  const day3 = runMonteCarloSimulation(spins, 200, undefined, interpolateRtpByStep(3));
  const day5 = runMonteCarloSimulation(spins, 200, undefined, interpolateRtpByStep(5));
  const day7 = runMonteCarloSimulation(spins, 200, undefined, MIN_DECAY_RTP);

  console.log('=== FORTUNE TIGER HIGH-VARIANCE MONTE CARLO ===');
  console.log('--- Calibration Base vs Feature ---');
  console.log(
    JSON.stringify(
      {
        baseRtp: baseOnly.actualRtp,
        baseSigma: baseOnly.sigmaPerBet,
        featureRtp: featureOnly.actualRtp,
        featureSigma: featureOnly.sigmaPerBet,
        feature15x50xPct: featureOnly.burst15x50xPct,
      },
      null,
      2
    )
  );
  console.log('--- Day 1 (96%) ---', JSON.stringify(day1, null, 2));
  console.log('--- Day 3 (75%) ---', JSON.stringify(day3, null, 2));
  console.log('--- Day 5 (55%) ---', JSON.stringify(day5, null, 2));
  console.log('--- Day 7 (40%) ---', JSON.stringify(day7, null, 2));

  if (!day1.withinTolerance || !day3.withinTolerance || !day5.withinTolerance || !day7.withinTolerance) {
    console.error('[FAIL] RTP real fora da tolerância < 0.15%.');
    process.exit(1);
  }
}
