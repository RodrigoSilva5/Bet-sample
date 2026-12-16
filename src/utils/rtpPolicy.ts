export const HIGH_VARIANCE_TARGET_SIGMA = 4.5;
export const HIGH_VARIANCE_DRY_SPELL_CAP = 12;

export const RTP_DECAY_SCHEDULE: readonly { step: number; rtp: number }[] = [
  { step: 1, rtp: 0.96 },
  { step: 2, rtp: 0.855 },
  { step: 3, rtp: 0.75 },
  { step: 4, rtp: 0.65 },
  { step: 5, rtp: 0.55 },
  { step: 6, rtp: 0.475 },
  { step: 7, rtp: 0.40 },
];

export const INITIAL_DAY1_RTP = 0.96;
export const FLOOR_DAY7_RTP = 0.40;
export const DEPOSIT_STEP_PENALTY = 1.5;

export interface RtpContextInput {
  hasFirstDeposit?: boolean;
  depositCount?: number;
  daysElapsed?: number;
  distinctDaysPlayed?: number;
}

export interface ResolvedRtpState {
  effectiveStep: number;
  targetRtp: number;
  targetRtpPct: number;
  dayComponent: number;
  depositCount: number;
  postFirstDepositActive: boolean;
}

/**
 * Piecewise-linear RTP decay curve:
 * Step 1: 96.0% -> Step 2: 85.5% -> Step 3: 75.0% -> Step 4: 65.0% -> Step 5: 55.0% -> Step 6: 47.5% -> Step 7+: 40.0%
 */
export function interpolateRtpByStep(step: number): number {
  const clamped = Math.max(1, Math.min(7, Number.isFinite(step) ? step : 1));
  if (clamped <= 3) {
    return Number((0.96 - ((clamped - 1) / 2) * (0.96 - 0.75)).toFixed(4));
  }
  if (clamped <= 5) {
    return Number((0.75 - ((clamped - 3) / 2) * (0.75 - 0.55)).toFixed(4));
  }
  return Number((0.55 - ((clamped - 5) / 2) * (0.55 - 0.40)).toFixed(4));
}

/**
 * Resolves the active dynamic RTP combining calendar/active days and PIX deposit count.
 * - Pre-deposit Day 1 starts at 96.0% to maximize engagement & conversion.
 * - Each PIX deposit advances the decay curve by +1.5 steps toward the 40.0% floor.
 * - Calendar/distinct days from Day 1 to Day 7 also decay linearly down to 40.0%.
 */
export function resolveDynamicRtpState(input: RtpContextInput = {}): ResolvedRtpState {
  const hasFirstDeposit = Boolean(input.hasFirstDeposit);
  const rawDepositCount = Number.isFinite(Number(input.depositCount))
    ? Math.max(0, Math.floor(Number(input.depositCount)))
    : hasFirstDeposit
      ? 1
      : 0;
  const effectiveDepositCount =
    rawDepositCount > 0 ? rawDepositCount : hasFirstDeposit ? 1 : 0;

  const daysElapsed = Number.isFinite(Number(input.daysElapsed))
    ? Math.max(1, Math.floor(Number(input.daysElapsed)))
    : 1;
  const distinctDaysPlayed = Number.isFinite(Number(input.distinctDaysPlayed))
    ? Math.max(1, Math.floor(Number(input.distinctDaysPlayed)))
    : 1;

  const dayComponent = Math.min(7, Math.max(1, daysElapsed, distinctDaysPlayed));
  const rawStep = dayComponent + effectiveDepositCount * DEPOSIT_STEP_PENALTY;
  const effectiveStep = Math.max(1, Math.min(7, Math.round(rawStep * 100) / 100));
  const targetRtp = interpolateRtpByStep(effectiveStep);

  return {
    effectiveStep,
    targetRtp,
    targetRtpPct: Math.round(targetRtp * 10000) / 100,
    dayComponent,
    depositCount: effectiveDepositCount,
    postFirstDepositActive: effectiveDepositCount > 0 || hasFirstDeposit,
  };
}

export function computeDaysElapsedFromTimestamps(
  accountCreatedAt?: number,
  now = Date.now()
): number {
  if (!accountCreatedAt || !Number.isFinite(accountCreatedAt) || accountCreatedAt <= 0) {
    return 1;
  }
  const diffMs = Math.max(0, now - accountCreatedAt);
  return Math.max(1, Math.floor(diffMs / 86_400_000) + 1);
}

export const AERO_MAX_MULTIPLIER = 150.0;
const AERO_MID_PIVOT_MULTIPLIER = 15.0;
const AERO_EARLY_SURVIVAL_SCALE = 0.8;
const AERO_MID_DECAY_ALPHA =
  Math.log(AERO_EARLY_SURVIVAL_SCALE * AERO_MID_PIVOT_MULTIPLIER) /
  Math.log(AERO_MID_PIVOT_MULTIPLIER);

/**
 * Computes a high-variance Aviator crash multiplier for a dynamic target RTP in [0.40, 0.96]:
 * - Higher instant-bust / early-bust rate to prevent safe 1.2x-3x farming
 * - Full targetRtp expected return concentrated on 15x-50x+ spikes (sigma ~ 4.5w around ~22x)
 */
export function computeHighVarianceCrashPoint(
  targetRtp: number,
  rand: number,
  maxMultiplier = AERO_MAX_MULTIPLIER
): number {
  const safeRtp = Math.max(FLOOR_DAY7_RTP, Math.min(INITIAL_DAY1_RTP, targetRtp));
  const clampedRand = Math.min(0.999999999, Math.max(0, rand));
  const r = 1 - clampedRand;

  const s1 = AERO_EARLY_SURVIVAL_SCALE * safeRtp;
  if (r >= s1) {
    return 1.0;
  }

  const s15 = safeRtp / AERO_MID_PIVOT_MULTIPLIER;
  let rawMult: number;
  if (r > s15) {
    rawMult = Math.pow(s1 / r, 1 / AERO_MID_DECAY_ALPHA);
  } else {
    rawMult = safeRtp / r;
  }

  const floored = Math.floor(rawMult * 100) / 100;
  return Math.max(1.01, Math.min(maxMultiplier, floored));
}

