import { TEST_ACCOUNT_USER_ID } from '../src/types/casino.ts';

export const VOLATILITY_PROFILE = 'HIGH_VARIANCE' as const;

export const INITIAL_TARGET_RTP = 0.96;
export const FLOOR_TARGET_RTP = 0.40;

/**
 * Linear piecewise decay curve across stages 1..7:
 * - Stage 1 (Day 1, pre-deposit): 96.0%
 * - Stage 2: 85.5%
 * - Stage 3 (Day 3 or 1st deposit on Day 1): 75.0%
 * - Stage 4: 65.0%
 * - Stage 5 (Day 5 or 2nd deposit on Day 1): 55.0%
 * - Stage 6: 47.5%
 * - Stage 7+ (Day 7+ or 3rd+ deposit): 40.0% floor
 */
export const RTP_DECAY_STAGES = [
  0.96,
  0.855,
  0.75,
  0.65,
  0.55,
  0.475,
  0.40,
] as const;

export interface RtpDecayInput {
  userId?: unknown;
  isTestAccount?: unknown;
  daysElapsed?: unknown;
  depositCount?: unknown;
  hasFirstDeposit?: unknown;
}

export interface RtpPolicyResolution {
  targetRtp: number;
  effectiveStage: number; // 1..7
  daysElapsed: number;
  depositCount: number;
  hasFirstDeposit: boolean;
  volatilityProfile: typeof VOLATILITY_PROFILE;
}

export function getRtpForStage(stage: number): number {
  const clamped = Math.max(1, Math.min(7, Math.floor(stage)));
  return RTP_DECAY_STAGES[clamped - 1];
}

export function resolveDynamicRtpPolicy(input: RtpDecayInput = {}): RtpPolicyResolution {
  const isQaTestAccount =
    input.isTestAccount === true ||
    (typeof input.userId === 'string' && input.userId.trim() === TEST_ACCOUNT_USER_ID);

  if (isQaTestAccount) {
    return {
      targetRtp: INITIAL_TARGET_RTP,
      effectiveStage: 1,
      daysElapsed: 1,
      depositCount: 0,
      hasFirstDeposit: false,
      volatilityProfile: VOLATILITY_PROFILE,
    };
  }

  const rawDays = Number(input.daysElapsed);
  const daysElapsed =
    Number.isFinite(rawDays) && rawDays >= 1 ? Math.min(365, Math.floor(rawDays)) : 1;

  const rawDeposits = Number(input.depositCount);
  const parsedDeposits =
    Number.isFinite(rawDeposits) && rawDeposits >= 0 ? Math.min(99, Math.floor(rawDeposits)) : 0;

  const hasFirstDeposit =
    input.hasFirstDeposit === true ||
    input.hasFirstDeposit === 'true' ||
    parsedDeposits > 0;

  const depositCount = hasFirstDeposit ? Math.max(1, parsedDeposits) : 0;

  // Each deposit adds +2 decay stages so Day 1 1st deposit jumps 96% -> 75%,
  // 2nd deposit -> 55%, 3rd+ deposit -> 40% floor; days also advance linearly.
  const effectiveStage = Math.min(7, Math.max(1, daysElapsed + depositCount * 2));
  const targetRtp = getRtpForStage(effectiveStage);

  return {
    targetRtp,
    effectiveStage,
    daysElapsed,
    depositCount,
    hasFirstDeposit,
    volatilityProfile: VOLATILITY_PROFILE,
  };
}

export function computeDaysElapsedFromTimestamps(
  startedAtMs?: number,
  playedDatesCount = 0,
  nowMs = Date.now()
): number {
  const calendarDays =
    typeof startedAtMs === 'number' && Number.isFinite(startedAtMs) && startedAtMs > 0
      ? Math.floor(Math.max(0, nowMs - startedAtMs) / 86_400_000) + 1
      : 1;
  const activeDays = Math.max(1, Math.floor(playedDatesCount || 0));
  return Math.max(1, calendarDays, activeDays);
}
