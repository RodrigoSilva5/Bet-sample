import crypto from 'node:crypto';

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

interface TransactionRecord {
  id: string;
  status: 'pending' | 'approved' | 'failed' | 'refunded' | 'disputed';
  amountCents: number;
  updatedAt: number;
}

export type PixErrorCode =
  | 'GATEWAY_NO_CREDENTIALS'
  | 'INVALID_AMOUNT'
  | 'INVALID_CUSTOMER_DATA'
  | 'GATEWAY_AUTH_INVALID'
  | 'GATEWAY_RATE_LIMITED'
  | 'GATEWAY_VALIDATION_ERROR'
  | 'GATEWAY_TIMEOUT'
  | 'GATEWAY_UNREACHABLE'
  | 'INVALID_GATEWAY_RESPONSE'
  | 'GATEWAY_REJECTED';

const PANTERA_PAY_API_BASE = 'https://panterapay-production.up.railway.app';
const MAX_STORE_ENTRIES = 2000;
const CREATE_PIX_TIMEOUT_MS = 13000;
const CREATE_PIX_RETRY_TIMEOUT_MS = 10000;
const CHECK_STATUS_TIMEOUT_MS = 8000;

const transactionStore = new Map<string, TransactionRecord>();
const processedWebhookKeys = new Set<string>();

function stripEnvQuotes(raw: string | undefined): string {
  return (raw || '').trim().replace(/^['"]+|['"]+$/g, '').trim();
}

function parsePositiveInt(raw: string | undefined, fallback: number, min = 50, max = 5000000): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return Math.round(parsed);
}

function parseOptionalSplitTax(raw: string | undefined): number | undefined {
  if (!raw || !raw.trim()) return undefined;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 99) return undefined;
  return Math.round(parsed);
}

function getEnvConfig() {
  const splitEmailRaw = stripEnvQuotes(process.env.PANTERAPAY_SPLIT_EMAIL).toLowerCase();
  const splitEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(splitEmailRaw) ? splitEmailRaw : '';
  const splitTax = splitEmail ? parseOptionalSplitTax(process.env.PANTERAPAY_SPLIT_TAX) : undefined;

  return {
    apiKey: stripEnvQuotes(process.env.PANTERAPAY_API_KEY),
    webhookToken: stripEnvQuotes(process.env.PANTERAPAY_WEBHOOK_TOKEN),
    upsellUrl: validateSafeHttpUrl(stripEnvQuotes(process.env.PANTERAPAY_UPSELL_URL)),
    appUrl:
      validateSafeHttpUrl(stripEnvQuotes(process.env.APP_URL)) ||
      validateSafeHttpUrl(stripEnvQuotes(process.env.URL)) ||
      validateSafeHttpUrl(stripEnvQuotes(process.env.DEPLOY_PRIME_URL)),
    defaultAmountCents: parsePositiveInt(process.env.PANTERAPAY_DEFAULT_AMOUNT_CENTS, 1000, 50, 5000000),
    splitEmail,
    splitTax,
  };
}

export function validateSafeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Generates a mathematically valid 11-digit CPF using the mod-11 check-digit algorithm.
 */
export function generateValidCpf(): string {
  const digits: number[] = [];
  for (let i = 0; i < 9; i++) {
    digits.push(crypto.randomInt(0, 10));
  }
  if (digits.every((d) => d === digits[0])) {
    digits[8] = (digits[8] + 1) % 10;
  }

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += digits[i] * (10 - i);
  }
  const rem1 = sum1 % 11;
  digits.push(rem1 < 2 ? 0 : 11 - rem1);

  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += digits[i] * (11 - i);
  }
  const rem2 = sum2 % 11;
  digits.push(rem2 < 2 ? 0 : 11 - rem2);

  return digits.join('');
}

function isValidCpf(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  let sum1 = 0;
  for (let i = 0; i < 9; i++) sum1 += Number(digits[i]) * (10 - i);
  const rem1 = sum1 % 11;
  if (Number(digits[9]) !== (rem1 < 2 ? 0 : 11 - rem1)) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i++) sum2 += Number(digits[i]) * (11 - i);
  const rem2 = sum2 % 11;
  return Number(digits[10]) === (rem2 < 2 ? 0 : 11 - rem2);
}

function validateOptionalCustomer(rawCustomer: unknown): { ok: true } | { ok: false; invalidFields: string[] } {
  if (rawCustomer === undefined || rawCustomer === null) {
    return { ok: true };
  }
  if (typeof rawCustomer !== 'object' || Array.isArray(rawCustomer)) {
    return { ok: false, invalidFields: ['dados do titular'] };
  }

  const c = rawCustomer as Record<string, unknown>;
  const hasAnyField = ['name', 'email', 'document', 'phone'].some(
    (k) => typeof c[k] === 'string' && c[k].trim().length > 0
  );
  if (!hasAnyField) {
    return { ok: true };
  }

  const rawName = typeof c.name === 'string' ? c.name.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
  const rawEmail = typeof c.email === 'string' ? c.email.trim().toLowerCase().slice(0, 120) : '';
  const rawDoc = typeof c.document === 'string' ? c.document.replace(/\D/g, '') : '';
  const rawPhone = typeof c.phone === 'string' ? c.phone.replace(/\D/g, '') : '';

  const normalizedPhone =
    rawPhone.startsWith('55') && (rawPhone.length === 12 || rawPhone.length === 13)
      ? rawPhone.slice(2)
      : rawPhone;

  const invalidFields: string[] = [];
  if (rawName.length < 3) invalidFields.push('nome completo');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail)) invalidFields.push('e-mail');
  if (!isValidCpf(rawDoc)) invalidFields.push('CPF');
  if (
    normalizedPhone.length < 10 ||
    normalizedPhone.length > 11 ||
    /^(\d)\1+$/.test(normalizedPhone) ||
    Number(normalizedPhone.slice(0, 2)) < 11
  ) {
    invalidFields.push('telefone com DDD');
  }

  return invalidFields.length > 0 ? { ok: false, invalidFields } : { ok: true };
}

function makeDiagnosticId(): string {
  return `PIX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function saveTransactionRecord(record: TransactionRecord): void {
  if (transactionStore.size >= MAX_STORE_ENTRIES) {
    const oldestKey = transactionStore.keys().next().value;
    if (oldestKey) {
      transactionStore.delete(oldestKey);
    }
  }
  transactionStore.set(record.id, record);
}

function recordWebhookIdempotency(key: string): boolean {
  if (processedWebhookKeys.has(key)) {
    return false;
  }
  if (processedWebhookKeys.size >= MAX_STORE_ENTRIES * 2) {
    const oldest = processedWebhookKeys.values().next().value;
    if (oldest) {
      processedWebhookKeys.delete(oldest);
    }
  }
  processedWebhookKeys.add(key);
  return true;
}

function timingSafeTokenMatch(provided: string, expected: string): boolean {
  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function normalizeGatewayStatus(
  rawStatus: unknown,
  rawEvent?: unknown
): 'pending' | 'approved' | 'failed' | 'refunded' | 'disputed' {
  const eventStr = String(rawEvent || '').trim().toLowerCase();
  if (eventStr === 'payment.approved') return 'approved';
  if (eventStr === 'payment.failed') return 'failed';
  if (eventStr === 'pix.infraction') return 'disputed';

  const value = String(rawStatus || 'pending').trim().toLowerCase();
  if (value === 'paid' || value === 'approved' || value === 'completed' || value === 'confirmed') {
    return 'approved';
  }
  if (value === 'failed' || value === 'expired' || value === 'canceled' || value === 'cancelled') {
    return 'failed';
  }
  if (value === 'refunded') {
    return 'refunded';
  }
  if (value === 'disputed' || value === 'chargeback' || value === 'infraction' || value === 'med') {
    return 'disputed';
  }
  return 'pending';
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

function sanitizeQrImage(rawQr: string): string | undefined {
  const trimmed = rawQr.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (validateSafeHttpUrl(trimmed)) return trimmed;
  if (/^[A-Za-z0-9+/=]{64,}$/.test(trimmed)) {
    return `data:image/png;base64,${trimmed}`;
  }
  return undefined;
}

function extractValidationDetails(rawData: Record<string, unknown>): string {
  const errors = rawData.errors;
  if (Array.isArray(errors)) {
    return errors.map((e) => String(e)).filter(Boolean).join('; ');
  }
  if (!errors || typeof errors !== 'object') return '';
  const parts: string[] = [];
  for (const [field, val] of Object.entries(errors as Record<string, unknown>)) {
    if (Array.isArray(val) && val.length > 0) {
      parts.push(`${field}: ${String(val[0])}`);
    } else if (typeof val === 'string' && val.trim()) {
      parts.push(`${field}: ${val.trim()}`);
    }
  }
  return parts.join('; ');
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { name?: unknown; code?: unknown; message?: unknown; cause?: unknown };
  const name = typeof record.name === 'string' ? record.name : '';
  const code = typeof record.code === 'string' ? record.code : '';
  const msg = typeof record.message === 'string' ? record.message.toLowerCase() : '';
  if (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'UND_ERR_HEADERS_TIMEOUT' ||
    code === 'UND_ERR_BODY_TIMEOUT' ||
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  ) {
    return true;
  }
  return record.cause ? isTimeoutError(record.cause) : false;
}

export function handlePixHealth(): HandlerResult {
  const config = getEnvConfig();
  return {
    status: 200,
    body: {
      ok: Boolean(config.apiKey),
      gateway: 'panterapay',
      gatewayConfigured: Boolean(config.apiKey),
      webhookConfigured: Boolean(config.webhookToken),
      splitConfigured: Boolean(config.splitEmail),
      appUrlConfigured: Boolean(config.appUrl),
      runtime: process.env.NETLIFY ? 'netlify' : 'node',
    },
  };
}

export async function handleCreatePix(input: {
  amountCents?: unknown;
  description?: unknown;
  customer?: unknown;
  tracking?: unknown;
  requestOrigin?: string;
}): Promise<HandlerResult> {
  const diagnosticId = makeDiagnosticId();
  const startedAt = Date.now();
  const config = getEnvConfig();

  if (!config.apiKey) {
    console.error(
      '[PIX_DIAGNOSTIC]',
      JSON.stringify({
        gateway: 'panterapay',
        diagnosticId,
        errorCode: 'GATEWAY_NO_CREDENTIALS',
        runtime: process.env.NETLIFY ? 'netlify' : 'node',
      })
    );
    return {
      status: 503,
      body: {
        success: false,
        errorCode: 'GATEWAY_NO_CREDENTIALS' satisfies PixErrorCode,
        diagnosticId,
        error:
          'Pagamento PIX temporariamente indisponível: a chave PANTERAPAY_API_KEY não está configurada no servidor.',
      },
    };
  }

  let amountCents = config.defaultAmountCents;
  if (input.amountCents !== undefined && input.amountCents !== null) {
    const parsed = Number(input.amountCents);
    if (!Number.isFinite(parsed) || parsed < 50 || parsed > 5000000) {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'INVALID_AMOUNT' satisfies PixErrorCode,
          diagnosticId,
          error: 'O valor do depósito PIX deve ser entre R$ 0,50 e R$ 50.000,00.',
        },
      };
    }
    amountCents = Math.round(parsed);
  }

  const customerCheck = validateOptionalCustomer(input.customer);
  if (!customerCheck.ok) {
    console.error(
      '[PIX_DIAGNOSTIC]',
      JSON.stringify({
        gateway: 'panterapay',
        diagnosticId,
        errorCode: 'INVALID_CUSTOMER_DATA',
        invalidFields: customerCheck.invalidFields,
        amountCents,
      })
    );
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'INVALID_CUSTOMER_DATA' satisfies PixErrorCode,
        diagnosticId,
        error: `Dados do titular inválidos para emissão do PIX (${customerCheck.invalidFields.join(
          ', '
        )}). Revise os dados da conta e tente novamente.`,
      },
    };
  }

  const safeOrigin = input.requestOrigin ? validateSafeHttpUrl(input.requestOrigin) : null;
  const candidateBaseUrl = (config.appUrl || safeOrigin || '').replace(/\/+$/, '');
  const isLocalHostUrl = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(candidateBaseUrl);
  const resolvedBaseUrl = isLocalHostUrl ? '' : candidateBaseUrl;
  const webhookUrl = resolvedBaseUrl
    ? config.webhookToken
      ? `${resolvedBaseUrl}/webhooks/panterapay?token=${encodeURIComponent(config.webhookToken)}`
      : `${resolvedBaseUrl}/webhooks/panterapay`
    : undefined;

  let webhookHost: string | null = null;
  if (resolvedBaseUrl) {
    try {
      webhookHost = new URL(resolvedBaseUrl).host;
    } catch {
      webhookHost = null;
    }
  }

  const payload: Record<string, unknown> = {
    amount: amountCents,
    ...(webhookUrl ? { webhook: webhookUrl } : {}),
    ...(config.splitEmail ? { split_email: config.splitEmail } : {}),
    ...(config.splitEmail && config.splitTax !== undefined ? { split_tax: config.splitTax } : {}),
  };

  try {
    const requestInit = (timeoutMs: number): RequestInit => ({
      method: 'POST',
      headers: {
        Authorization: config.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    let response: Response;
    try {
      response = await fetch(`${PANTERA_PAY_API_BASE}/transactions`, requestInit(CREATE_PIX_TIMEOUT_MS));
    } catch (firstErr) {
      // Retry once if the upstream Railway/PSP service stalled or timed out on cold start
      if (isTimeoutError(firstErr) || firstErr instanceof TypeError) {
        response = await fetch(
          `${PANTERA_PAY_API_BASE}/transactions`,
          requestInit(CREATE_PIX_RETRY_TIMEOUT_MS)
        );
      } else {
        throw firstErr;
      }
    }

    const rawText = await response.text();
    let rawData: Record<string, unknown> = {};
    try {
      rawData = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      rawData = {};
    }

    const innerData =
      rawData.data && typeof rawData.data === 'object'
        ? (rawData.data as Record<string, unknown>)
        : rawData;

    if (!response.ok || rawData.success === false || rawData.status === 'error') {
      const validationHint = extractValidationDetails(rawData) || extractValidationDetails(innerData);
      const baseMsg =
        pickString(rawData, ['message', 'error']) ||
        pickString(innerData, ['message', 'error']) ||
        `Erro HTTP ${response.status} ao gerar cobrança PIX na Pantera Pay.`;

      let errorCode: PixErrorCode = 'GATEWAY_REJECTED';
      let responseStatus = response.status >= 400 && response.status < 500 ? response.status : 502;
      let clientMessage = baseMsg;

      if (response.status === 401 || response.status === 403) {
        errorCode = 'GATEWAY_AUTH_INVALID';
        clientMessage =
          'Falha na autenticação ou permissão da chave Pantera Pay (verifique PANTERAPAY_API_KEY e o escopo payments.create).';
      } else if (response.status === 429) {
        errorCode = 'GATEWAY_RATE_LIMITED';
        clientMessage = 'Muitas solicitações PIX em sequência. Aguarde alguns segundos e tente novamente.';
      } else if (validationHint || response.status === 400 || response.status === 422) {
        errorCode = 'GATEWAY_VALIDATION_ERROR';
        responseStatus = 400;
        clientMessage = validationHint
          ? `Não foi possível validar a cobrança PIX (${validationHint}).`
          : baseMsg;
      }

      console.error(
        '[PIX_DIAGNOSTIC]',
        JSON.stringify({
          gateway: 'panterapay',
          diagnosticId,
          errorCode,
          httpStatus: response.status,
          gatewayMessage: baseMsg,
          validationHint: validationHint || null,
          amountCents,
          durationMs: Date.now() - startedAt,
          env: {
            runtime: process.env.NETLIFY ? 'netlify' : 'node',
            hasApiKey: Boolean(config.apiKey),
            hasWebhookToken: Boolean(config.webhookToken),
            hasWebhookUrl: Boolean(webhookUrl),
            webhookHost,
          },
        })
      );

      return {
        status: responseStatus,
        body: {
          success: false,
          errorCode,
          diagnosticId,
          error: clientMessage,
        },
      };
    }

    const transactionId =
      pickString(innerData, ['id', 'transactionId', 'transaction_id']) ||
      pickString(rawData, ['id', 'transactionId', 'transaction_id']);

    const pixCode =
      pickString(innerData, ['copyPaste', 'copy_paste', 'pixCode', 'pix_code', 'brcode', 'qrCode', 'emv']) ||
      pickString(rawData, ['copyPaste', 'copy_paste', 'pixCode', 'pix_code', 'brcode', 'qrCode', 'emv']);

    const rawQrImage =
      pickString(innerData, ['qrCodeBase64', 'qr_code_base64', 'qrImage', 'qr_image', 'qrCodeUrl']) ||
      pickString(rawData, ['qrCodeBase64', 'qr_code_base64', 'qrImage', 'qr_image', 'qrCodeUrl']);

    const safeQrImage = sanitizeQrImage(rawQrImage);
    const expiresAt = pickString(innerData, ['expiresAt', 'expires_at']) || pickString(rawData, ['expiresAt', 'expires_at']);
    const feeCents = Number.isFinite(Number(innerData.fee ?? rawData.fee))
      ? Math.round(Number(innerData.fee ?? rawData.fee))
      : undefined;

    if (!transactionId || !pixCode) {
      console.error(
        '[PIX_DIAGNOSTIC]',
        JSON.stringify({
          gateway: 'panterapay',
          diagnosticId,
          errorCode: 'INVALID_GATEWAY_RESPONSE',
          amountCents,
          keys: Object.keys(innerData),
          durationMs: Date.now() - startedAt,
        })
      );
      return {
        status: 502,
        body: {
          success: false,
          errorCode: 'INVALID_GATEWAY_RESPONSE' satisfies PixErrorCode,
          diagnosticId,
          error: 'A Pantera Pay retornou uma resposta incompleta ao gerar o QR Code PIX. Tente novamente.',
        },
      };
    }

    saveTransactionRecord({
      id: transactionId,
      status: 'pending',
      amountCents,
      updatedAt: Date.now(),
    });

    return {
      status: 200,
      body: {
        success: true,
        transactionId,
        externalId: transactionId,
        status: 'pending',
        amountCents,
        pixCode: pixCode.replace(/[\r\n\t]+/g, '').trim(),
        ...(safeQrImage ? { qrImage: safeQrImage } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        ...(feeCents !== undefined ? { feeCents } : {}),
      },
    };
  } catch (err) {
    const isTimeout = isTimeoutError(err);
    const errorCode: PixErrorCode = isTimeout ? 'GATEWAY_TIMEOUT' : 'GATEWAY_UNREACHABLE';

    console.warn(
      '[PIX_DIAGNOSTIC]',
      JSON.stringify({
        gateway: 'panterapay',
        diagnosticId,
        errorCode,
        amountCents,
        durationMs: Date.now() - startedAt,
        timedOut: isTimeout,
      })
    );

    return {
      status: isTimeout ? 504 : 502,
      body: {
        success: false,
        errorCode,
        diagnosticId,
        error: isTimeout
          ? 'A Pantera Pay demorou para responder. Aguarde alguns segundos e tente gerar o PIX novamente.'
          : 'Não foi possível conectar à Pantera Pay no momento. Tente novamente em instantes.',
      },
    };
  }
}

export async function handleCheckStatus(input: { id?: string; hash?: string }): Promise<HandlerResult> {
  const txId = (input.id || input.hash || '').trim();
  if (!txId || !/^[a-zA-Z0-9._-]{1,128}$/.test(txId)) {
    return {
      status: 400,
      body: { status: 'error', error: 'Parâmetro id inválido.' },
    };
  }

  const config = getEnvConfig();
  const cached = transactionStore.get(txId);

  if (cached?.status === 'approved') {
    return {
      status: 200,
      body: {
        status: 'paid',
        ...(config.upsellUrl ? { redirect_url: config.upsellUrl } : {}),
      },
    };
  }

  if (cached && (cached.status === 'failed' || cached.status === 'refunded' || cached.status === 'disputed')) {
    return {
      status: 200,
      body: { status: cached.status },
    };
  }

  if (!config.apiKey) {
    return {
      status: 503,
      body: { status: 'error', error: 'PANTERAPAY_API_KEY não configurada no servidor.' },
    };
  }

  try {
    const response = await fetch(
      `${PANTERA_PAY_API_BASE}/transactions/${encodeURIComponent(txId)}?nocache=1`,
      {
        method: 'GET',
        headers: {
          Authorization: config.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(CHECK_STATUS_TIMEOUT_MS),
      }
    );

    const rawData = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const innerData =
      rawData.data && typeof rawData.data === 'object'
        ? (rawData.data as Record<string, unknown>)
        : rawData;

    const normalized = normalizeGatewayStatus(
      innerData.status ?? rawData.status,
      innerData.event ?? rawData.event
    );

    if (normalized === 'approved') {
      saveTransactionRecord({
        id: txId,
        status: 'approved',
        amountCents: cached?.amountCents || Number(innerData.amount) || 0,
        updatedAt: Date.now(),
      });

      return {
        status: 200,
        body: {
          status: 'paid',
          ...(config.upsellUrl ? { redirect_url: config.upsellUrl } : {}),
        },
      };
    }

    if (normalized === 'failed' || normalized === 'refunded' || normalized === 'disputed') {
      saveTransactionRecord({
        id: txId,
        status: normalized,
        amountCents: cached?.amountCents || Number(innerData.amount) || 0,
        updatedAt: Date.now(),
      });
      return { status: 200, body: { status: normalized } };
    }

    return {
      status: 200,
      body: { status: 'pending' },
    };
  } catch {
    return {
      status: 200,
      body: { status: 'pending' },
    };
  }
}

export async function handleWebhook(input: {
  token?: string;
  payload: unknown;
}): Promise<HandlerResult> {
  const config = getEnvConfig();
  const providedToken = (input.token || '').trim();

  if (!config.webhookToken || !providedToken || !timingSafeTokenMatch(providedToken, config.webhookToken)) {
    return {
      status: 401,
      body: { received: false, error: 'Token de webhook inválido ou não configurado.' },
    };
  }

  if (!input.payload || typeof input.payload !== 'object' || Array.isArray(input.payload)) {
    return {
      status: 400,
      body: { received: false, error: 'Payload JSON inválido.' },
    };
  }

  const body = input.payload as Record<string, unknown>;
  const eventName = typeof body.event === 'string' ? body.event.trim().toLowerCase() : '';
  const nestedData =
    body.data && typeof body.data === 'object'
      ? (body.data as Record<string, unknown>)
      : body.transaction && typeof body.transaction === 'object'
        ? (body.transaction as Record<string, unknown>)
        : body;

  // Transfer/withdrawal events (transfer-approved, transfer-failed)
  if (eventName.startsWith('transfer-') || eventName.startsWith('transfer.')) {
    const transferId = pickString(nestedData, ['id', 'transferId', 'withdrawalId']) || 'unknown';
    recordWebhookIdempotency(`transfer:${transferId}:${eventName}`);
    return { status: 200, body: { received: true } };
  }

  const txId =
    pickString(nestedData, ['id', 'transactionId', 'transaction_id']) ||
    pickString(body, ['id', 'transactionId', 'transaction_id', 'external_id']);

  if (!txId) {
    return { status: 200, body: { received: true } };
  }

  const normalizedStatus = normalizeGatewayStatus(nestedData.status ?? body.status, eventName);
  const eventKey = `tx:${txId}:${normalizedStatus}`;

  if (!recordWebhookIdempotency(eventKey)) {
    return { status: 200, body: { received: true, duplicate: true } };
  }

  const existing = transactionStore.get(txId);

  // Out-of-order guard: never re-approve a refunded or disputed transaction
  if (
    existing &&
    (existing.status === 'refunded' || existing.status === 'disputed') &&
    normalizedStatus === 'approved'
  ) {
    return { status: 200, body: { received: true, ignoredOutOfOrder: true } };
  }

  const rawAmount = nestedData.amount ?? body.amount;
  const amountCents = Number.isFinite(Number(rawAmount))
    ? Math.round(Number(rawAmount))
    : existing?.amountCents || 0;

  saveTransactionRecord({
    id: txId,
    status: normalizedStatus,
    amountCents,
    updatedAt: Date.now(),
  });

  return { status: 200, body: { received: true } };
}
