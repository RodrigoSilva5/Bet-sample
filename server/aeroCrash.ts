import crypto from 'node:crypto';

// Linha única de configuração do RTP antes do 1º depósito (92%)
export const AERO_TARGET_RTP = 0.92;

// Linha única de configuração do RTP depois da pessoa fazer o primeiro depósito (85%)
export const AERO_POST_FIRST_DEPOSIT_RTP = 0.85;

export const AERO_MAX_MULTIPLIER = 150.0;

export function resolveAeroTargetRtp(hasFirstDeposit: boolean): number {
  return hasFirstDeposit ? AERO_POST_FIRST_DEPOSIT_RTP : AERO_TARGET_RTP;
}

function cryptoRandomFloat(): number {
  // 53 bits of uniform cryptographic precision in [0, 1)
  const buf = crypto.randomBytes(7);
  const hi = buf.readUInt32BE(0);
  const lo = buf.readUInt16BE(4);
  const int53 = ((hi & 0x001fffff) * 0x100000000) + lo * 0x10000 + buf[6];
  return (int53 % 0x20000000000000) / 0x20000000000000;
}

/**
 * Generates an Aero crash multiplier following the exact pre/post-first-deposit RTP:
 * - Before 1st deposit: 92% RTP (8% instant 1.00x crash rate, survival P(M >= x) = 0.92 / x)
 * - After 1st deposit:  85% RTP (15% instant 1.00x crash rate, survival P(M >= x) = 0.85 / x)
 */
export function generateAeroCrashPoint(
  hasFirstDeposit: boolean,
  randOverride?: number
): number {
  const targetRtp = resolveAeroTargetRtp(hasFirstDeposit);
  const rand =
    typeof randOverride === 'number' && Number.isFinite(randOverride)
      ? Math.min(0.999999999, Math.max(0, randOverride))
      : cryptoRandomFloat();

  const instantCrashThreshold = Math.round((1 - targetRtp) * 10000) / 10000;
  if (rand < instantCrashThreshold) {
    return 1.0;
  }

  const rawMult = targetRtp / (1 - rand);
  const floored = Math.floor(rawMult * 100) / 100;
  return Math.max(1.01, Math.min(AERO_MAX_MULTIPLIER, floored));
}

export interface AeroRoundResponse {
  status: number;
  body: Record<string, unknown>;
}

export function handleAeroCrashRound(input: {
  userId?: unknown;
  hasFirstDeposit?: unknown;
}): AeroRoundResponse {
  const userId =
    typeof input.userId === 'string' && input.userId.trim().length > 0
      ? input.userId.trim().slice(0, 64)
      : 'usr_guest';

  const hasFirstDeposit = input.hasFirstDeposit === true || input.hasFirstDeposit === 'true';
  const targetRtp = resolveAeroTargetRtp(hasFirstDeposit);
  const crashPoint = generateAeroCrashPoint(hasFirstDeposit);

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
      targetRtp,
      postFirstDepositActive: hasFirstDeposit,
      timestamp: Date.now(),
    },
  };
}
