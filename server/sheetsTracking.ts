export type SheetsEventType = 'register' | 'bet' | 'deposit' | 'withdraw';

export interface SheetsTrackingInput {
  type?: unknown;
  timestamp?: unknown;
  userId?: unknown;
  name?: unknown;
  email?: unknown;
  cpf?: unknown;
  phone?: unknown;
  pixKey?: unknown;
  bonusCents?: unknown;
  utm?: unknown;
  game?: unknown;
  betCents?: unknown;
  winCents?: unknown;
  multiplier?: unknown;
  totalBetsCount?: unknown;
  totalWageredCents?: unknown;
  realBalanceCents?: unknown;
  bonusBalanceCents?: unknown;
  amountCents?: unknown;
  status?: unknown;
  txId?: unknown;
  depositCount?: unknown;
}

export interface SheetsTrackingResult {
  status: number;
  body: Record<string, unknown>;
}

const VALID_TYPES = new Set<SheetsEventType>(['register', 'bet', 'deposit', 'withdraw']);
const ALLOWED_WEBHOOK_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);
const REQUEST_TIMEOUT_MS = 5000;

function stripEnvQuotes(raw: string | undefined): string {
  return (raw || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function cleanStr(val: unknown, maxLen = 160): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanInt(val: unknown, min = 0, max = 1_000_000_000): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function validateSheetsWebhookUrl(rawUrl: string): { valid: true; url: string } | { valid: false; reason: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: 'EMPTY_URL' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'HTTPS_REQUIRED' };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!ALLOWED_WEBHOOK_HOSTS.has(hostname)) {
      return { valid: false, reason: 'HOST_NOT_ALLOWED' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, reason: 'INVALID_URL' };
  }
}

export function sanitizeSheetsPayload(input: SheetsTrackingInput): Record<string, unknown> | null {
  const rawType = typeof input.type === 'string' ? input.type.trim() : '';
  if (!VALID_TYPES.has(rawType as SheetsEventType)) {
    return null;
  }
  const type = rawType as SheetsEventType;
  const timestamp = cleanInt(input.timestamp, 1_500_000_000_000, 4_102_444_800_000) || Date.now();
  const base = {
    type,
    timestamp,
    userId: cleanStr(input.userId, 64) || 'guest',
    name: cleanStr(input.name, 120),
    email: cleanStr(input.email, 160),
    cpf: cleanStr(input.cpf, 24),
    phone: cleanStr(input.phone, 32),
  };

  if (type === 'register') {
    return {
      ...base,
      pixKey: cleanStr(input.pixKey, 120),
      bonusCents: cleanInt(input.bonusCents),
      utm: cleanStr(input.utm, 240),
    };
  }

  if (type === 'bet') {
    return {
      ...base,
      game: cleanStr(input.game, 64) || 'Jogo',
      betCents: cleanInt(input.betCents),
      winCents: cleanInt(input.winCents),
      multiplier: cleanStr(input.multiplier, 24),
      totalBetsCount: Math.max(1, cleanInt(input.totalBetsCount, 1)),
      totalWageredCents: cleanInt(input.totalWageredCents),
      realBalanceCents: cleanInt(input.realBalanceCents),
      bonusBalanceCents: cleanInt(input.bonusBalanceCents),
    };
  }

  if (type === 'deposit') {
    const rawStatus = cleanStr(input.status, 32).toLowerCase();
    const status = rawStatus === 'paid' || rawStatus === 'failed' ? rawStatus : 'pending';
    return {
      ...base,
      amountCents: cleanInt(input.amountCents),
      status,
      txId: cleanStr(input.txId, 96),
      depositCount: Math.max(1, cleanInt(input.depositCount, 1)),
    };
  }

  const withdrawStatus = cleanStr(input.status, 32).toLowerCase() || 'pending';
  return {
    ...base,
    pixKey: cleanStr(input.pixKey, 120),
    amountCents: cleanInt(input.amountCents),
    status: withdrawStatus === 'completed' || withdrawStatus === 'pending' ? withdrawStatus : 'pending',
  };
}

export async function handleSheetsTrackingEvent(
  input: SheetsTrackingInput,
  fetchImpl: typeof fetch = fetch
): Promise<SheetsTrackingResult> {
  const sanitized = sanitizeSheetsPayload(input);
  if (!sanitized) {
    return {
      status: 400,
      body: { ok: false, errorCode: 'INVALID_EVENT_TYPE', error: 'Tipo de evento de rastreamento inválido.' },
    };
  }

  const rawUrl = stripEnvQuotes(process.env.SHEETS_WEBHOOK_URL);
  const secret = stripEnvQuotes(process.env.SHEETS_WEBHOOK_SECRET);

  if (!rawUrl || !secret) {
    return {
      status: 202,
      body: { ok: true, skipped: true },
    };
  }

  const urlCheck = validateSheetsWebhookUrl(rawUrl);
  if (!urlCheck.valid) {
    return {
      status: 500,
      body: { ok: false, errorCode: 'INVALID_WEBHOOK_CONFIG', error: 'Configuração de destino inválida.' },
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(urlCheck.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...sanitized, secret }),
      redirect: 'follow',
      signal: controller.signal,
    });

    if (!response.ok && response.status !== 302) {
      return {
        status: 502,
        body: { ok: false, errorCode: 'SHEETS_GATEWAY_ERROR', status: response.status },
      };
    }

    return {
      status: 200,
      body: { ok: true },
    };
  } catch {
    return {
      status: 502,
      body: { ok: false, errorCode: 'SHEETS_UNREACHABLE' },
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
