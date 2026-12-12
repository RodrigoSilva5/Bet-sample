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

// Alta Variância Moderada: 30.88%..71.2% quedas instantâneas (1.00x) com voos frequentes e cauda 15x-50x
const HIGH_VARIANCE_SURVIVAL_ALPHA = 0.72;
const HIGH_VARIANCE_PIVOT = 15.0;
const HIGH_VARIANCE_BETA =
  Math.log(HIGH_VARIANCE_SURVIVAL_ALPHA * HIGH_VARIANCE_PIVOT) / Math.log(HIGH_VARIANCE_PIVOT);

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
 * Generates an Aero crash multiplier under High Variance + linear RTP decay (96% -> 40%):
 * - Frequent instant/early crashes: P(M = 1.00x) = 1 - 0.45 * targetRtp
 * - Mid regime [1.01x, 15.00x): S(x) = 0.45 * targetRtp * x^(-beta), keeping EV(x) < targetRtp
 * - High-variance 15x-50x+ regime [15.00x, 150.00x]: S(x) = targetRtp / x, EV(x) = targetRtp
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

  const survivalTop = HIGH_VARIANCE_SURVIVAL_ALPHA * targetRtp;
  const instantCrashThreshold = Math.round((1 - survivalTop) * 10000) / 10000;
  if (rand < instantCrashThreshold) {
    return 1.0;
  }

  const v = Math.max(1e-12, 1 - rand);
  const pivotSurvival = targetRtp / HIGH_VARIANCE_PIVOT;

  const rawMult =
    v > pivotSurvival
      ? Math.pow(survivalTop / v, 1 / HIGH_VARIANCE_BETA)
      : targetRtp / v;

  const floored = Math.floor((rawMult + 1e-9) * 100) / 100;
  return Math.max(1.01, Math.min(AERO_MAX_MULTIPLIER, floored));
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
