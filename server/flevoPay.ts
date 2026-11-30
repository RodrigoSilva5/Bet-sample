import crypto from 'node:crypto';

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

interface TransactionRecord {
  externalId: string;
  transactionId?: string;
  status: 'pending' | 'approved' | 'refunded' | 'disputed';
  amountCents: number;
  updatedAt: number;
}

const FLEVOPAY_API_BASE = 'https://pagamento-processador.org.ua/api/v1';
const MAX_STORE_ENTRIES = 2000;

const transactionStore = new Map<string, TransactionRecord>();
const processedWebhookKeys = new Set<string>();

const SAMPLE_FIRST_NAMES = [
  'Carlos',
  'Mariana',
  'Rafael',
  'Juliana',
  'Lucas',
  'Beatriz',
  'Gabriel',
  'Camila',
  'Bruno',
  'Larissa',
];

const SAMPLE_LAST_NAMES = [
  'Silva',
  'Santos',
  'Oliveira',
  'Souza',
  'Pereira',
  'Costa',
  'Rodrigues',
  'Almeida',
  'Nascimento',
  'Lima',
];

function getEnvConfig() {
  return {
    apiKey: (process.env.FLEVOPAY_API_KEY || '').trim(),
    productHash: (process.env.FLEVOPAY_PRODUCT_HASH || '').trim(),
    webhookToken: (process.env.FLEVOPAY_WEBHOOK_TOKEN || '').trim(),
    appUrl: validateSafeHttpUrl(process.env.APP_URL || ''),
    upsellUrl: validateSafeHttpUrl(process.env.FLEVOPAY_UPSELL_URL || ''),
    defaultAmountCents: parsePositiveInt(process.env.FLEVOPAY_DEFAULT_AMOUNT_CENTS, 1000),
    defaultDescription:
      (process.env.FLEVOPAY_DESCRIPTION || '').trim() ||
      'LiveMetrics Pro - Compra de créditos digitais para uso na plataforma de análise de dados do mercado financeiro',
  };
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 200 || parsed > 5000000) {
    return fallback;
  }
  return Math.round(parsed);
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

  // Prevent trivial repeated sequences like 111111111
  if (digits.every((d) => d === digits[0])) {
    digits[8] = (digits[8] + 1) % 10;
  }

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += digits[i] * (10 - i);
  }
  const rem1 = sum1 % 11;
  const check1 = rem1 < 2 ? 0 : 11 - rem1;
  digits.push(check1);

  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += digits[i] * (11 - i);
  }
  const rem2 = sum2 % 11;
  const check2 = rem2 < 2 ? 0 : 11 - rem2;
  digits.push(check2);

  return digits.join('');
}

function generateRandomCustomer() {
  const first = SAMPLE_FIRST_NAMES[crypto.randomInt(0, SAMPLE_FIRST_NAMES.length)];
  const last = SAMPLE_LAST_NAMES[crypto.randomInt(0, SAMPLE_LAST_NAMES.length)];
  const suffix = crypto.randomBytes(3).toString('hex');
  const phoneRest = String(crypto.randomInt(10000000, 99999999));

  return {
    name: `${first} ${last}`,
    email: `cliente_${Date.now()}_${suffix}@email.com`,
    document: generateValidCpf(),
    phone: `119${phoneRest}`,
  };
}

function saveTransactionRecord(record: TransactionRecord): void {
  if (transactionStore.size >= MAX_STORE_ENTRIES) {
    const oldestKey = transactionStore.keys().next().value;
    if (oldestKey) {
      transactionStore.delete(oldestKey);
    }
  }
  transactionStore.set(record.externalId, record);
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

function normalizeGatewayStatus(raw: unknown): 'pending' | 'approved' | 'refunded' | 'disputed' {
  const value = String(raw || 'pending').trim().toLowerCase();
  if (value === 'paid' || value === 'approved' || value === 'completed' || value === 'confirmed') {
    return 'approved';
  }
  if (value === 'refunded') {
    return 'refunded';
  }
  if (value === 'disputed' || value === 'chargeback') {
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

export async function handleCreatePix(input: {
  amountCents?: unknown;
  description?: unknown;
}): Promise<HandlerResult> {
  const config = getEnvConfig();

  if (!config.apiKey) {
    return {
      status: 503,
      body: {
        success: false,
        errorCode: 'GATEWAY_NO_CREDENTIALS',
        error:
          'Gateway FlevoPay não configurado. Defina FLEVOPAY_API_KEY nas variáveis de ambiente do servidor.',
      },
    };
  }

  let amountCents = config.defaultAmountCents;
  if (input.amountCents !== undefined && input.amountCents !== null) {
    const parsed = Number(input.amountCents);
    if (!Number.isFinite(parsed) || parsed < 200 || parsed > 5000000) {
      return {
        status: 400,
        body: {
          success: false,
          errorCode: 'INVALID_AMOUNT',
          error: 'O valor do depósito PIX deve ser entre R$ 2,00 e R$ 50.000,00.',
        },
      };
    }
    amountCents = Math.round(parsed);
  }

  const requestedDescription =
    typeof input.description === 'string' ? input.description.trim().slice(0, 120) : '';
  const description = requestedDescription || config.defaultDescription;

  const customer = generateRandomCustomer();
  const reference = `VTX-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const postbackUrl =
    config.appUrl && config.webhookToken
      ? `${config.appUrl.replace(/\/+$/, '')}/webhooks/FlevoPay?token=${encodeURIComponent(config.webhookToken)}`
      : undefined;

  const payload: Record<string, unknown> = {
    amount: amountCents,
    description,
    reference,
    source: 'api_externa',
    customer,
  };

  if (postbackUrl) {
    payload.postback_url = postbackUrl;
  }

  try {
    const response = await fetch(`${FLEVOPAY_API_BASE}/transaction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': config.apiKey,
      },
      body: JSON.stringify(payload),
    });

    const rawData = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const innerData =
      rawData.data && typeof rawData.data === 'object'
        ? (rawData.data as Record<string, unknown>)
        : rawData;
    const pixBlock =
      innerData.pix && typeof innerData.pix === 'object'
        ? (innerData.pix as Record<string, unknown>)
        : rawData.pix && typeof rawData.pix === 'object'
          ? (rawData.pix as Record<string, unknown>)
          : {};

    if (!response.ok) {
      const errorMsg =
        pickString(rawData, ['message', 'error']) ||
        pickString(innerData, ['message', 'error']) ||
        `Erro HTTP ${response.status} ao gerar PIX na FlevoPay.`;

      return {
        status: response.status >= 400 && response.status < 500 ? response.status : 502,
        body: {
          success: false,
          errorCode: 'GATEWAY_REJECTED',
          error: errorMsg,
        },
      };
    }

    const externalId =
      pickString(innerData, ['hash', 'external_id', 'transaction_hash', 'transaction_id', 'id', 'reference']) ||
      pickString(rawData, ['hash', 'external_id', 'transaction_hash', 'transaction_id', 'id', 'reference']) ||
      reference;

    const pixCode =
      pickString(pixBlock, ['pix_qr_code', 'qr_code', 'qrcode', 'brcode', 'brCode', 'code', 'emv', 'copy_paste', 'payload']) ||
      pickString(innerData, ['pix_qr_code', 'pix_code', 'qr_code', 'qrcode', 'brcode', 'brCode', 'code', 'emv', 'payload']) ||
      pickString(rawData, ['pix_qr_code', 'pix_code', 'qr_code', 'qrcode', 'brcode', 'brCode', 'code', 'emv', 'payload']);

    const rawQrImage =
      pickString(pixBlock, ['qr_code_url', 'image', 'qr_image', 'qrcode_url']) ||
      pickString(innerData, ['qr_code_url', 'qr_image', 'image', 'qrcode_url']);

    const safeQrImage =
      rawQrImage && (validateSafeHttpUrl(rawQrImage) || rawQrImage.startsWith('data:image/'))
        ? rawQrImage
        : undefined;

    if (!externalId || !pixCode) {
      console.error('FlevoPay transaction response missing pixCode:', Object.keys(rawData), Object.keys(innerData));
      return {
        status: 502,
        body: {
          success: false,
          errorCode: 'INVALID_GATEWAY_RESPONSE',
          error: 'Resposta inesperada da FlevoPay ao gerar a cobrança PIX.',
        },
      };
    }

    saveTransactionRecord({
      externalId,
      transactionId: pickString(innerData, ['transaction_id', 'id']) || undefined,
      status: 'pending',
      amountCents,
      updatedAt: Date.now(),
    });

    return {
      status: 200,
      body: {
        success: true,
        transactionId: externalId,
        externalId,
        status: 'pending',
        amountCents,
        pixCode: pixCode.replace(/[\r\n\t]+/g, '').trim(),
        ...(safeQrImage ? { qrImage: safeQrImage } : {}),
      },
    };
  } catch {
    return {
      status: 502,
      body: {
        success: false,
        errorCode: 'GATEWAY_UNREACHABLE',
        error: 'Falha de conexão com a API FlevoPay. Tente novamente em instantes.',
      },
    };
  }
}

export async function handleCheckStatus(input: { hash?: string }): Promise<HandlerResult> {
  const hash = (input.hash || '').trim();
  if (!hash || !/^[a-zA-Z0-9._-]{1,128}$/.test(hash)) {
    return {
      status: 400,
      body: { status: 'error', error: 'Parâmetro hash inválido.' },
    };
  }

  const config = getEnvConfig();
  const cached = transactionStore.get(hash);

  if (cached?.status === 'approved') {
    return {
      status: 200,
      body: {
        status: 'paid',
        ...(config.upsellUrl ? { redirect_url: config.upsellUrl } : {}),
      },
    };
  }

  if (cached && (cached.status === 'refunded' || cached.status === 'disputed')) {
    return {
      status: 200,
      body: { status: cached.status },
    };
  }

  if (!config.apiKey) {
    return {
      status: 503,
      body: { status: 'error', error: 'FLEVOPAY_API_KEY não configurada no servidor.' },
    };
  }

  try {
    const response = await fetch(
      `${FLEVOPAY_API_BASE}/check_status.php?hash=${encodeURIComponent(hash)}`,
      {
        method: 'GET',
        headers: {
          'X-API-Key': config.apiKey,
        },
      }
    );

    const rawData = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const innerData =
      rawData.data && typeof rawData.data === 'object'
        ? (rawData.data as Record<string, unknown>)
        : rawData;

    const normalized = normalizeGatewayStatus(
      innerData.status ?? rawData.status ?? innerData.payment_status ?? rawData.payment_status
    );

    if (normalized === 'approved') {
      saveTransactionRecord({
        externalId: hash,
        transactionId: cached?.transactionId,
        status: 'approved',
        amountCents: cached?.amountCents || 0,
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

    if (normalized === 'refunded' || normalized === 'disputed') {
      saveTransactionRecord({
        externalId: hash,
        transactionId: cached?.transactionId,
        status: normalized,
        amountCents: cached?.amountCents || 0,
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

  if (!input.payload || typeof input.payload !== 'object') {
    return {
      status: 400,
      body: { received: false, error: 'Payload JSON inválido.' },
    };
  }

  const body = input.payload as Record<string, unknown>;

  // Payout events (payout_approved, payout_failed, payout_processing)
  if (typeof body.event === 'string' && body.event.startsWith('payout_')) {
    const payoutData =
      body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : {};
    const payoutId = pickString(payoutData, ['payout_id', 'id']) || 'unknown';
    const idempKey = `payout:${payoutId}:${body.event}`;
    recordWebhookIdempotency(idempKey);
    return { status: 200, body: { received: true } };
  }

  // Transaction events (approved, refunded, disputed/chargeback)
  const externalId = pickString(body, ['external_id', 'hash']);
  const transactionId = pickString(body, ['transaction_id', 'id']);
  const keyId = externalId || transactionId;

  if (!keyId) {
    return { status: 200, body: { received: true } };
  }

  const normalizedStatus = normalizeGatewayStatus(body.status);
  const eventKey = `tx:${keyId}:${normalizedStatus}`;

  if (!recordWebhookIdempotency(eventKey)) {
    return { status: 200, body: { received: true, duplicate: true } };
  }

  const existing =
    (externalId ? transactionStore.get(externalId) : undefined) ||
    (transactionId ? transactionStore.get(transactionId) : undefined);

  // Out-of-order guard: never re-approve a refunded or disputed transaction
  if (
    existing &&
    (existing.status === 'refunded' || existing.status === 'disputed') &&
    normalizedStatus === 'approved'
  ) {
    return { status: 200, body: { received: true, ignoredOutOfOrder: true } };
  }

  const amountCents = Number.isFinite(Number(body.amount))
    ? Math.round(Number(body.amount))
    : existing?.amountCents || 0;

  if (externalId) {
    saveTransactionRecord({
      externalId,
      transactionId: transactionId || existing?.transactionId,
      status: normalizedStatus,
      amountCents,
      updatedAt: Date.now(),
    });
  }

  if (transactionId && transactionId !== externalId) {
    saveTransactionRecord({
      externalId: transactionId,
      transactionId,
      status: normalizedStatus,
      amountCents,
      updatedAt: Date.now(),
    });
  }

  return { status: 200, body: { received: true } };
}
