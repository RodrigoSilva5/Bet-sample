import crypto from 'node:crypto';
import {
  AERO_MAX_MULTIPLIER,
  computeHighVarianceCrashPoint,
  FLOOR_DAY7_RTP,
  INITIAL_DAY1_RTP,
  resolveDynamicRtpState,
  RtpContextInput,
} from '../src/utils/rtpPolicy.ts';

// Linha de referência inicial (Dia 1 pré-depósito: 96%) e piso final (Dia 7 / 4+ depósitos: 40%)
export const AERO_TARGET_RTP = INITIAL_DAY1_RTP;
export const AERO_POST_FIRST_DEPOSIT_RTP = resolveDynamicRtpState({ hasFirstDeposit: true }).targetRtp;
export const AERO_MIN_DECAY_RTP = FLOOR_DAY7_RTP;
export { AERO_MAX_MULTIPLIER };

export function resolveAeroTargetRtp(input: boolean | RtpContextInput = false): number {
  if (typeof input === 'boolean') {
    return resolveDynamicRtpState({ hasFirstDeposit: input }).targetRtp;
  }
  return resolveDynamicRtpState(input).targetRtp;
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
 * Generates an Aero crash multiplier following the unified high-variance curve (σ ≈ 4.5w)
 * and linear dynamic RTP decay (96% Day 1 -> 75% Day 3 -> 55% Day 5 -> 40% Day 7/deposits).
 */
export function generateAeroCrashPoint(
  input: boolean | RtpContextInput = false,
  randOverride?: number
): number {
  const targetRtp = resolveAeroTargetRtp(input);
  const rand =
    typeof randOverride === 'number' && Number.isFinite(randOverride)
      ? Math.min(0.999999999, Math.max(0, randOverride))
      : cryptoRandomFloat();

  return computeHighVarianceCrashPoint(targetRtp, rand, AERO_MAX_MULTIPLIER);
}

export interface AeroRoundResponse {
  status: number;
  body: Record<string, unknown>;
}

export function handleAeroCrashRound(input: {
  userId?: unknown;
  hasFirstDeposit?: unknown;
  depositCount?: unknown;
  daysElapsed?: unknown;
  distinctDaysPlayed?: unknown;
}): AeroRoundResponse {
  const userId =
    typeof input.userId === 'string' && input.userId.trim().length > 0
      ? input.userId.trim().slice(0, 64)
      : 'usr_guest';

  const hasFirstDeposit = input.hasFirstDeposit === true || input.hasFirstDeposit === 'true';
  const rtpState = resolveDynamicRtpState({
    hasFirstDeposit,
    depositCount: Number.isFinite(Number(input.depositCount))
      ? Number(input.depositCount)
      : undefined,
    daysElapsed: Number.isFinite(Number(input.daysElapsed))
      ? Number(input.daysElapsed)
      : undefined,
    distinctDaysPlayed: Number.isFinite(Number(input.distinctDaysPlayed))
      ? Number(input.distinctDaysPlayed)
      : undefined,
  });

  const crashPoint = generateAeroCrashPoint({
    hasFirstDeposit: rtpState.postFirstDepositActive,
    depositCount: rtpState.depositCount,
    daysElapsed: rtpState.dayComponent,
    distinctDaysPlayed: rtpState.dayComponent,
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
      targetRtp: rtpState.targetRtp,
      rtpStep: rtpState.effectiveStep,
      daysCounted: rtpState.dayComponent,
      depositCount: rtpState.depositCount,
      postFirstDepositActive: rtpState.postFirstDepositActive,
      timestamp: Date.now(),
    },
  };
}
