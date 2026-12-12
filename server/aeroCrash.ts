import crypto from 'node:crypto';
import {
  FLOOR_TARGET_RTP,
  INITIAL_TARGET_RTP,
  resolveDynamicRtpPolicy,
  type RtpDecayInput,
  VOLATILITY_PROFILE,
} from './rtpPolicy.ts';

export const AERO_TARGET_RTP = INITIAL_TARGET_RTP;
export const AERO_POST_FIRST_DEPOSIT_RTP = 0.75;
export const AERO_MIN_DECAY_RTP = FLOOR_TARGET_RTP;
export const AERO_MAX_MULTIPLIER = 150.0;

// Taxa de crash instantâneo em 1.00x reduzida para 1% (quase zero), preservando decaimento linear 96% -> 40% e cauda 15x-50x
const INSTANT_CRASH_PROB = 0.01;
const TAKEOFF_PIVOT = 1.5;

export function resolveAeroTargetRtp(input: boolean | RtpDecayInput = false): number {
  if (typeof input === 'boolean') {
    return resolveDynamicRtpPolicy({ hasFirstDeposit: input }).targetRtp;
  }
  return resolveDynamicRtpPolicy(input).targetRtp;
}

function cryptoRandomFloat(): number {
  // 53 bits of uniform cryptographic precision in [0, 1)
  const buf = crypto.randomBytes(7);
  const hi = buf.readUInt32BE(0);
  const lo = buf.readUInt16BE(4);
  const int53 = (hi & 0x001fffff) * 0x100000000 + lo * 0x10000 + buf[6];
  return (int53 % 0x20000000000000) / 0x20000000000000;
}

/**
 * Generates an Aero crash multiplier under linear RTP decay (96% -> 40%):
 * - Near-zero instant crashes at 1.00x: P(M = 1.00x) = 1.0% across all stages
 * - Takeoff band [1.02x, 1.49x]: fills gap up to survival S(1.50) = targetRtp / 1.50
 * - High-variance payout tail [1.50x, 150.00x]: S(x) = targetRtp / x (exact EV = targetRtp, 15x-50x+ spikes intact)
 */
export function generateAeroCrashPoint(
  input: boolean | RtpDecayInput = false,
  randOverride?: number
): number {
  const targetRtp = resolveAeroTargetRtp(input);
  const rand =
    typeof randOverride === 'number' && Number.isFinite(randOverride)
      ? Math.min(0.999999999, Math.max(0, randOverride))
      : cryptoRandomFloat();

  if (rand < INSTANT_CRASH_PROB) {
    return 1.0;
  }

  const survivalAtPivot = targetRtp / TAKEOFF_PIVOT;
  const earlyCutoff = 1 - survivalAtPivot;

  if (rand < earlyCutoff) {
    const span = Math.max(1e-6, earlyCutoff - INSTANT_CRASH_PROB);
    const u = Math.min(0.999999, Math.max(0, (rand - INSTANT_CRASH_PROB) / span));
    const earlyMult = 1.02 + Math.pow(u, 1.15) * 0.47;
    const flooredEarly = Math.floor((earlyMult + 1e-9) * 100) / 100;
    return Math.max(1.02, Math.min(1.49, flooredEarly));
  }

  const v = Math.max(1e-12, 1 - rand);
  const rawMult = targetRtp / v;
  const floored = Math.floor((rawMult + 1e-9) * 100) / 100;
  return Math.max(TAKEOFF_PIVOT, Math.min(AERO_MAX_MULTIPLIER, floored));
}

export interface AeroRoundResponse {
  status: number;
  body: Record<string, unknown>;
}

export function handleAeroCrashRound(input: {
  userId?: unknown;
  hasFirstDeposit?: unknown;
  daysElapsed?: unknown;
  depositCount?: unknown;
}): AeroRoundResponse {
  const userId =
    typeof input.userId === 'string' && input.userId.trim().length > 0
      ? input.userId.trim().slice(0, 64)
      : 'usr_guest';

  const rtpPolicy = resolveDynamicRtpPolicy({
    userId,
    hasFirstDeposit: input.hasFirstDeposit,
    daysElapsed: input.daysElapsed,
    depositCount: input.depositCount,
  });
  const crashPoint = generateAeroCrashPoint({
    userId,
    hasFirstDeposit: rtpPolicy.hasFirstDeposit,
    daysElapsed: rtpPolicy.daysElapsed,
    depositCount: rtpPolicy.depositCount,
  });

  const roundId = `aero_${crypto.randomBytes(6).toString('hex')}`;
  const serverSeed = crypto.randomBytes(16).toString('hex');
  const seedHash = crypto
    .createHash('sha256')
    .update(`${roundId}:${serverSeed}:${crashPoint.toFixed(2)}`)
    .digest('hex');

  return {
    status: 200,
    body: {
      success: true,
      roundId,
      userId,
      crashPoint,
      seedHash,
      targetRtp: rtpPolicy.targetRtp,
      decayStage: rtpPolicy.effectiveStage,
      daysElapsed: rtpPolicy.daysElapsed,
      depositCount: rtpPolicy.depositCount,
      volatilityProfile: VOLATILITY_PROFILE,
      postFirstDepositActive: rtpPolicy.hasFirstDeposit,
      timestamp: Date.now(),
    },
  };
}
