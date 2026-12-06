import {
  DRY_SPELL_HARD_CAP,
  executeFastSlotSpin,
  getFeatureTriggerProbability,
  POST_FIRST_DEPOSIT_RTP,
  TARGET_RTP,
} from '../server/fortuneTiger.ts';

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
  hitFrequencyPct: number;
  ldwShareOfHitsPct: number;
  ldwTotalRatePct: number;
  trueWinRatePct: number;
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
  let totalHits = 0;
  let ldwCount = 0;
  let trueWinCount = 0;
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
  const errorPctPoints = Math.abs(actualRtp - targetRtp) * 100;
  const withinTolerance = errorPctPoints < 0.05;

  return {
    spins,
    betCents,
    theoreticalRtp: targetRtp,
    actualRtp,
    errorPctPoints,
    withinTolerance,
    hitFrequencyPct: (totalHits / spins) * 100,
    ldwShareOfHitsPct: totalHits > 0 ? (ldwCount / totalHits) * 100 : 0,
    ldwTotalRatePct: (ldwCount / spins) * 100,
    trueWinRatePct: (trueWinCount / spins) * 100,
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
      : 10_000_000;

  const preDepositSummary = runMonteCarloSimulation(spins, 200, undefined, TARGET_RTP);
  const postDepositSummary = runMonteCarloSimulation(
    spins,
    200,
    undefined,
    POST_FIRST_DEPOSIT_RTP
  );

  console.log('=== FORTUNE TIGER MONTE CARLO VALIDATION ===');
  console.log('--- Pre-Deposit (TARGET_RTP) ---');
  console.log(JSON.stringify(preDepositSummary, null, 2));
  console.log('--- Post-First-Deposit (POST_FIRST_DEPOSIT_RTP) ---');
  console.log(JSON.stringify(postDepositSummary, null, 2));

  if (!preDepositSummary.withinTolerance || !postDepositSummary.withinTolerance) {
    console.error('[FAIL] RTP real fora da tolerância < 0.05%.');
    process.exit(1);
  }
}
