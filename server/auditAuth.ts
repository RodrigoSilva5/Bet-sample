import crypto from 'node:crypto';

interface AuditAuthResult {
  status: number;
  body: Record<string, unknown>;
}

interface ClaimedKeyRecord {
  salt: string;
  hashHex: string;
  claimedAt: number;
}

interface AttemptTracker {
  count: number;
  windowStart: number;
  lockedUntil: number;
}

// Ephemeral HMAC signing key if AUDIT_SESSION_SECRET is not set in env
const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 60 * 1000;
const LOCKOUT_MS = 2 * 60 * 1000;

let claimedKeyRecord: ClaimedKeyRecord | null = null;
const attemptTrackers = new Map<string, AttemptTracker>();

function getSigningSecret(): string {
  const fromEnv = process.env.AUDIT_SESSION_SECRET?.trim();
  return fromEnv && fromEnv.length >= 16 ? fromEnv : EPHEMERAL_SIGNING_SECRET;
}

function getEnvAccessKey(): string {
  return process.env.AUDIT_ACCESS_KEY?.trim() || '';
}

function sha256Equal(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyScryptKey(plainKey: string, record: ClaimedKeyRecord): boolean {
  const derived = crypto.scryptSync(plainKey, record.salt, 64);
  const stored = Buffer.from(record.hashHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function issueBearerToken(now = Date.now()): { token: string; expiresAt: number } {
  const expiresAt = now + TOKEN_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      scope: 'audit_kpi',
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

export function verifyBearerToken(authHeader?: string | null, now = Date.now()): boolean {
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
      exp?: number;
    };
    return parsed.scope === 'audit_kpi' && typeof parsed.exp === 'number' && parsed.exp > now;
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

export function handleAuditStatus(): AuditAuthResult {
  const envKey = getEnvAccessKey();
  if (envKey.length > 0) {
    return {
      status: 200,
      body: { ok: true, configured: true, mode: 'env' },
    };
  }
  if (claimedKeyRecord) {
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

export function handleAuditSetup(input: { accessKey?: unknown }): AuditAuthResult {
  if (getEnvAccessKey().length > 0 || claimedKeyRecord) {
    return {
      status: 409,
      body: {
        ok: false,
        errorCode: 'ALREADY_CONFIGURED',
        error: 'A chave de acesso já está configurada.',
      },
    };
  }

  const accessKey = typeof input.accessKey === 'string' ? input.accessKey.trim() : '';
  if (accessKey.length < 6 || accessKey.length > 128) {
    return {
      status: 400,
      body: {
        ok: false,
        errorCode: 'INVALID_KEY_FORMAT',
        error: 'Defina uma chave de acesso com 6 a 128 caracteres.',
      },
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(accessKey, salt, 64).toString('hex');
  claimedKeyRecord = {
    salt,
    hashHex,
    claimedAt: Date.now(),
  };

  const { token, expiresAt } = issueBearerToken();
  return {
    status: 201,
    body: {
      ok: true,
      mode: 'claimed',
      token,
      expiresAt,
    },
  };
}

export function handleAuditVerify(input: {
  accessKey?: unknown;
  clientIp?: string;
}): AuditAuthResult {
  const clientKey = input.clientIp || 'default';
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

  const candidate = typeof input.accessKey === 'string' ? input.accessKey.trim() : '';
  if (!candidate) {
    return {
      status: 400,
      body: {
        ok: false,
        errorCode: 'MISSING_KEY',
        error: 'Informe a chave de acesso.',
      },
    };
  }

  const envKey = getEnvAccessKey();
  if (envKey.length > 0) {
    if (!sha256Equal(candidate, envKey)) {
      recordFailedAttempt(clientKey);
      return {
        status: 401,
        body: {
          ok: false,
          errorCode: 'INVALID_ACCESS_KEY',
          error: 'Chave de acesso inválida.',
        },
      };
    }
    clearFailedAttempts(clientKey);
    const { token, expiresAt } = issueBearerToken();
    return {
      status: 200,
      body: { ok: true, mode: 'env', token, expiresAt },
    };
  }

  if (!claimedKeyRecord) {
    return {
      status: 412,
      body: {
        ok: false,
        errorCode: 'SETUP_REQUIRED',
        error: 'Nenhuma chave de acesso configurada ainda.',
      },
    };
  }

  if (!verifyScryptKey(candidate, claimedKeyRecord)) {
    recordFailedAttempt(clientKey);
    return {
      status: 401,
      body: {
        ok: false,
        errorCode: 'INVALID_ACCESS_KEY',
        error: 'Chave de acesso inválida.',
      },
    };
  }

  clearFailedAttempts(clientKey);
  const { token, expiresAt } = issueBearerToken();
  return {
    status: 200,
    body: { ok: true, mode: 'claimed', token, expiresAt },
  };
}

export function handleAuditSessionCheck(authHeader?: string | null): AuditAuthResult {
  if (!verifyBearerToken(authHeader)) {
    return {
      status: 401,
      body: { ok: false, errorCode: 'UNAUTHORIZED', error: 'Sessão de auditoria inválida ou expirada.' },
    };
  }
  return {
    status: 200,
    body: { ok: true },
  };
}

// Test helper only
export function __resetAuditAuthForTests(): void {
  claimedKeyRecord = null;
  attemptTrackers.clear();
}
