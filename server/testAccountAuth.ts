import crypto from 'node:crypto';
import { generateValidCpf } from './panteraPay.ts';
import { TEST_ACCOUNT_USER_ID, type UserAccount } from '../src/types/casino.ts';

export { TEST_ACCOUNT_USER_ID };
export const TEST_ACCOUNT_INITIAL_BALANCE_CENTS = 1_000_000; // R$ 10.000,00

interface TestAccountResult {
  status: number;
  body: Record<string, unknown>;
}

interface ClaimedTestAccountRecord {
  loginNormalized: string;
  salt: string;
  hashHex: string;
  claimedAt: number;
}

interface AttemptTracker {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const MAX_FAILED_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 60 * 1000;
const LOCKOUT_MS = 60 * 1000;

let claimedRecord: ClaimedTestAccountRecord | null = null;
const attemptTrackers = new Map<string, AttemptTracker>();

function getSigningSecret(): string {
  const fromEnv =
    process.env.TEST_ACCOUNT_SESSION_SECRET?.trim() || process.env.AUDIT_SESSION_SECRET?.trim();
  return fromEnv && fromEnv.length >= 16 ? fromEnv : EPHEMERAL_SIGNING_SECRET;
}

function stripEnvQuotes(raw: string | undefined): string {
  return (raw || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function getEnvCredentials(): { login: string; password: string } | null {
  const login = stripEnvQuotes(process.env.TEST_ACCOUNT_LOGIN).toLowerCase();
  const password = stripEnvQuotes(process.env.TEST_ACCOUNT_PASSWORD);
  if (!login || !password) return null;
  return { login, password };
}

function doesLoginMatch(candidate: string, expected: string): boolean {
  if (sha256Equal(candidate, expected)) return true;
  const candidateDigits = candidate.replace(/\D/g, '');
  const expectedDigits = expected.replace(/\D/g, '');
  return (
    candidateDigits.length === 11 &&
    expectedDigits.length === 11 &&
    sha256Equal(candidateDigits, expectedDigits)
  );
}

function sha256Equal(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyScryptPassword(plainPassword: string, record: ClaimedTestAccountRecord): boolean {
  const derived = crypto.scryptSync(plainPassword, record.salt, 64);
  const stored = Buffer.from(record.hashHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function issueBearerToken(loginNormalized: string, now = Date.now()): { token: string; expiresAt: number } {
  const expiresAt = now + TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      scope: 'qa_test_account',
      sub: TEST_ACCOUNT_USER_ID,
      loginHash: crypto.createHash('sha256').update(loginNormalized, 'utf8').digest('hex').slice(0, 16),
      iat: now,
      exp: expiresAt,
      jti: crypto.randomBytes(12).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyTestAccountBearerToken(authHeader?: string | null, now = Date.now()): boolean {
  if (!authHeader || typeof authHeader !== 'string') return false;
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) return false;
  const token = match[1];
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      scope?: string;
      sub?: string;
      exp?: number;
    };
    return (
      parsed.scope === 'qa_test_account' &&
      parsed.sub === TEST_ACCOUNT_USER_ID &&
      typeof parsed.exp === 'number' &&
      parsed.exp > now
    );
  } catch {
    return false;
  }
}

function checkRateLimit(clientKey: string, now = Date.now()): { blocked: boolean; retryAfterSec: number } {
  const entry = attemptTrackers.get(clientKey);
  if (!entry) return { blocked: false, retryAfterSec: 0 };
  if (entry.lockedUntil > now) {
    return {
      blocked: true,
      retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
    };
  }
  if (now - entry.windowStart > ATTEMPT_WINDOW_MS) {
    attemptTrackers.delete(clientKey);
    return { blocked: false, retryAfterSec: 0 };
  }
  return { blocked: false, retryAfterSec: 0 };
}

function recordFailedAttempt(clientKey: string, now = Date.now()): void {
  const current = attemptTrackers.get(clientKey);
  if (!current || now - current.windowStart > ATTEMPT_WINDOW_MS) {
    attemptTrackers.set(clientKey, { count: 1, windowStart: now, lockedUntil: 0 });
    return;
  }
  const nextCount = current.count + 1;
  attemptTrackers.set(clientKey, {
    count: nextCount,
    windowStart: current.windowStart,
    lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_MS : 0,
  });
}

function clearFailedAttempts(clientKey: string): void {
  attemptTrackers.delete(clientKey);
}

function buildTestAccountPayload(loginNormalized: string, now = Date.now()): UserAccount {
  const cpfDigits = generateValidCpf();
  const maskedCpf = `${cpfDigits.slice(0, 3)}.***.***-${cpfDigits.slice(9, 11)}`;
  const formattedCpf = `${cpfDigits.slice(0, 3)}.${cpfDigits.slice(3, 6)}.${cpfDigits.slice(6, 9)}-${cpfDigits.slice(9, 11)}`;
  const contactEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginNormalized)
    ? loginNormalized
    : `${loginNormalized.replace(/[^a-z0-9._-]/g, '') || 'qa'}@teste.local`;
  const phoneDigits = '11999990000';
  const avatarSvg = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="#14161b"/><circle cx="50" cy="50" r="44" fill="none" stroke="#fbbf24" stroke-width="5"/><polygon points="50,22 76,44 50,78 24,44" fill="#e11d48" opacity="0.35" stroke="#fbbf24" stroke-width="4" stroke-linejoin="round"/></svg>'
  )}`;

  const playedDates: string[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now - offset * 24 * 60 * 60 * 1000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    playedDates.push(`${y}-${m}-${day}`);
  }
  const today = playedDates[playedDates.length - 1];

  return {
    id: TEST_ACCOUNT_USER_ID,
    name: 'Conta Teste Produção',
    email: contactEmail,
    cpfDigits,
    cpfMasked: maskedCpf,
    phoneDigits,
    pixKey: formattedCpf,
    passwordHash: '__server_verified__',
    avatarUrl: avatarSvg,
    createdAt: now,
    playerState: {
      name: 'Conta Teste Produção',
      email: contactEmail,
      avatarUrl: avatarSvg,
      cpfMasked: maskedCpf,
      phoneDigits,
      pixKey: formattedCpf,
      realBalanceCents: TEST_ACCOUNT_INITIAL_BALANCE_CENTS,
      bonusBalanceCents: 0,
      soundEnabled: true,
      kycApproved: true,
      rolloverWageredCents: 0,
      rolloverTargetCents: 0,
      firstDepositClaimed: true,
      withdrawAttempted: false,
      isGuestDemo: false,
      warmupStreak: {
        currentDay: 7,
        lastCompletedDate: today,
        playedDates,
        claimedDays: [1, 2, 3, 4, 5, 6, 7],
        todayRoundsCount: 10,
        todayWageredCents: 5000,
        rolloverDiscountPct: 90,
        firstWinCelebrated: true,
      },
    },
    transactions: [
      {
        id: `qa_init_${today}`,
        timestamp: now,
        type: 'deposit',
        game: 'Saldo Inicial QA',
        amountCents: TEST_ACCOUNT_INITIAL_BALANCE_CENTS,
        balanceAfterCents: TEST_ACCOUNT_INITIAL_BALANCE_CENTS,
        status: 'completed',
      },
    ],
  };
}

export function handleTestAccountStatus(): TestAccountResult {
  const envCreds = getEnvCredentials();
  if (envCreds) {
    return {
      status: 200,
      body: { ok: true, configured: true, mode: 'env' },
    };
  }
  if (claimedRecord) {
    return {
      status: 200,
      body: { ok: true, configured: true, mode: 'claimed' },
    };
  }
  return {
    status: 200,
    body: { ok: true, configured: false, mode: 'setup_required' },
  };
}

export function handleTestAccountSetup(input: {
  login?: unknown;
  password?: unknown;
}): TestAccountResult {
  if (getEnvCredentials() || claimedRecord) {
    return {
      status: 409,
      body: {
        ok: false,
        errorCode: 'ALREADY_CONFIGURED',
        error: 'A conta de teste já está configurada neste ambiente.',
      },
    };
  }

  const loginNormalized = typeof input.login === 'string' ? input.login.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password.trim() : '';

  if (loginNormalized.length < 3 || loginNormalized.length > 120) {
    return {
      status: 400,
      body: {
        ok: false,
        errorCode: 'INVALID_LOGIN_FORMAT',
        error: 'Defina um login ou e-mail com 3 a 120 caracteres.',
      },
    };
  }

  if (password.length < 6 || password.length > 128) {
    return {
      status: 400,
      body: {
        ok: false,
        errorCode: 'INVALID_PASSWORD_FORMAT',
        error: 'Defina uma senha com 6 a 128 caracteres.',
      },
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(password, salt, 64).toString('hex');
  claimedRecord = {
    loginNormalized,
    salt,
    hashHex,
    claimedAt: Date.now(),
  };

  const { token, expiresAt } = issueBearerToken(loginNormalized);
  const account = buildTestAccountPayload(loginNormalized);

  return {
    status: 201,
    body: {
      ok: true,
      mode: 'claimed',
      token,
      expiresAt,
      account,
    },
  };
}

export function handleTestAccountLogin(input: {
  identifier?: unknown;
  password?: unknown;
  clientIp?: string;
}): TestAccountResult {
  const identifier = typeof input.identifier === 'string' ? input.identifier.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password.trim() : '';

  if (!identifier || !password) {
    return {
      status: 400,
      body: {
        ok: false,
        errorCode: 'MISSING_CREDENTIALS',
        error: 'Informe login e senha.',
      },
    };
  }

  const clientKey = `${input.clientIp || 'default'}:${identifier}`;
  const rate = checkRateLimit(clientKey);
  if (rate.blocked) {
    return {
      status: 429,
      body: {
        ok: false,
        errorCode: 'RATE_LIMITED',
        error: `Muitas tentativas inválidas. Aguarde ${rate.retryAfterSec}s.`,
      },
    };
  }

  const envCreds = getEnvCredentials();
  if (envCreds) {
    const loginMatches = doesLoginMatch(identifier, envCreds.login);
    const passwordMatches = sha256Equal(password, envCreds.password);
    if (!loginMatches || !passwordMatches) {
      recordFailedAttempt(clientKey);
      return {
        status: 401,
        body: {
          ok: false,
          errorCode: 'INVALID_CREDENTIALS',
          error: 'Login ou senha inválidos.',
        },
      };
    }

    clearFailedAttempts(clientKey);
    const { token, expiresAt } = issueBearerToken(envCreds.login);
    const account = buildTestAccountPayload(envCreds.login);
    return {
      status: 200,
      body: {
        ok: true,
        mode: 'env',
        token,
        expiresAt,
        account,
      },
    };
  }

  if (!claimedRecord) {
    return {
      status: 412,
      body: {
        ok: false,
        errorCode: 'SETUP_REQUIRED',
        error: 'Conta de teste ainda não configurada no servidor.',
      },
    };
  }

  const loginMatches = doesLoginMatch(identifier, claimedRecord.loginNormalized);
  const passwordMatches = verifyScryptPassword(password, claimedRecord);
  if (!loginMatches || !passwordMatches) {
    recordFailedAttempt(clientKey);
    return {
      status: 401,
      body: {
        ok: false,
        errorCode: 'INVALID_CREDENTIALS',
        error: 'Login ou senha inválidos.',
      },
    };
  }

  clearFailedAttempts(clientKey);
  const { token, expiresAt } = issueBearerToken(claimedRecord.loginNormalized);
  const account = buildTestAccountPayload(claimedRecord.loginNormalized);
  return {
    status: 200,
    body: {
      ok: true,
      mode: 'claimed',
      token,
      expiresAt,
      account,
    },
  };
}

export function handleTestAccountSessionCheck(authHeader?: string | null): TestAccountResult {
  if (!verifyTestAccountBearerToken(authHeader)) {
    return {
      status: 401,
      body: { ok: false, errorCode: 'UNAUTHORIZED', error: 'Sessão de teste inválida ou expirada.' },
    };
  }
  return {
    status: 200,
    body: { ok: true },
  };
}

export function __resetTestAccountAuthForTests(): void {
  claimedRecord = null;
  attemptTrackers.clear();
}
