import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateValidCpf,
  validateSafeHttpUrl,
  handleCreatePix,
  handleCheckStatus,
  handlePixHealth,
  handleWebhook,
} from '../server/panteraPay.ts';
import { isValidCPF } from '../src/services/authStorage.ts';

const ENV_KEYS = [
  'PANTERAPAY_API_KEY',
  'PANTERAPAY_WEBHOOK_TOKEN',
  'PANTERAPAY_SPLIT_EMAIL',
  'PANTERAPAY_SPLIT_TAX',
  'PANTERAPAY_UPSELL_URL',
  'APP_URL',
  'URL',
  'DEPLOY_PRIME_URL',
] as const;

function snapshotEnv(): Record<string, string | undefined> {
  const snap: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    snap[key] = process.env[key];
  }
  return snap;
}

function restoreEnv(snap: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    if (snap[key] === undefined) delete process.env[key];
    else process.env[key] = snap[key];
  }
}

test('generateValidCpf and validateSafeHttpUrl enforce strict correctness and safe schemes', () => {
  for (let i = 0; i < 15; i++) {
    const cpf = generateValidCpf();
    assert.match(cpf, /^\d{11}$/);
    assert.equal(isValidCPF(cpf), true);
  }
  assert.equal(validateSafeHttpUrl('https://meusite.netlify.app/ok'), 'https://meusite.netlify.app/ok');
  assert.equal(validateSafeHttpUrl('javascript:alert(1)'), null);
  assert.equal(validateSafeHttpUrl('ftp://example.com'), null);
});

test('handleCreatePix returns 503 when PANTERAPAY_API_KEY is missing and validates amount/customer bounds', async () => {
  const envSnap = snapshotEnv();
  try {
    delete process.env.PANTERAPAY_API_KEY;
    const noKey = await handleCreatePix({ amountCents: 1490 });
    assert.equal(noKey.status, 503);
    assert.equal(noKey.body.errorCode, 'GATEWAY_NO_CREDENTIALS');
    assert.match(String(noKey.body.diagnosticId), /^PIX-[A-F0-9]{6}$/);

    process.env.PANTERAPAY_API_KEY = 'sk_live_dummy_test_key';
    const tooLow = await handleCreatePix({ amountCents: 49 });
    assert.equal(tooLow.status, 400);
    assert.equal(tooLow.body.errorCode, 'INVALID_AMOUNT');

    const tooHigh = await handleCreatePix({ amountCents: 5000001 });
    assert.equal(tooHigh.status, 400);
    assert.equal(tooHigh.body.errorCode, 'INVALID_AMOUNT');

    const badCustomer = await handleCreatePix({
      amountCents: 1490,
      customer: {
        name: 'Maria Oliveira',
        email: 'maria@example.com',
        phone: '11988887777',
        document: '11111111111',
      },
    });
    assert.equal(badCustomer.status, 400);
    assert.equal(badCustomer.body.errorCode, 'INVALID_CUSTOMER_DATA');
  } finally {
    restoreEnv(envSnap);
  }
});

test('handleCreatePix calls Pantera Pay POST /transactions with Authorization header, parses 201 QR/copyPaste, and configures HTTPS webhook', async () => {
  const envSnap = snapshotEnv();
  const originalFetch = globalThis.fetch;
  const capturedCalls: { url: string; auth: string | null; body: Record<string, unknown> }[] = [];

  try {
    process.env.PANTERAPAY_API_KEY = '"sk_live_pantera_dummy_key"';
    process.env.PANTERAPAY_WEBHOOK_TOKEN = 'pantera_wh_secret';
    process.env.PANTERAPAY_SPLIT_EMAIL = 'parceiro@panterapay.finance';
    process.env.PANTERAPAY_SPLIT_TAX = '15';
    delete process.env.APP_URL;

    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      capturedCalls.push({
        url: String(url),
        auth: headers.Authorization || null,
        body: JSON.parse(String(init?.body || '{}')) as Record<string, unknown>,
      });

      return new Response(
        JSON.stringify({
          message: 'Transaction created successfully',
          status: 'pending',
          id: '9c1e7b2a-3f4d-4a8b-bc12-5e6f7a8b9c0d',
          amount: 11050,
          qrCodeBase64: 'data:image/png;base64,iVBORw0KGgoAAA==',
          copyPaste: '00020126580014br.gov.bcb.pix6304ABCD\r\n',
          expiresAt: '2026-12-03T15:30:00.000Z',
          fee: 44,
          storeId: 'usr_a1b2c3',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const resLocal = await handleCreatePix({
      amountCents: 11050,
      requestOrigin: 'http://localhost:3000',
    });

    assert.equal(resLocal.status, 200);
    assert.equal(resLocal.body.success, true);
    assert.equal(resLocal.body.transactionId, '9c1e7b2a-3f4d-4a8b-bc12-5e6f7a8b9c0d');
    assert.equal(resLocal.body.pixCode, '00020126580014br.gov.bcb.pix6304ABCD');
    assert.equal(resLocal.body.qrImage, 'data:image/png;base64,iVBORw0KGgoAAA==');
    assert.equal(resLocal.body.expiresAt, '2026-12-03T15:30:00.000Z');
    assert.equal(capturedCalls[0].url, 'https://panterapay-production.up.railway.app/transactions');
    assert.equal(capturedCalls[0].auth, 'sk_live_pantera_dummy_key');
    assert.equal(capturedCalls[0].body.amount, 11050);
    assert.equal(capturedCalls[0].body.webhook, undefined);
    assert.equal(capturedCalls[0].body.split_email, 'parceiro@panterapay.finance');
    assert.equal(capturedCalls[0].body.split_tax, 15);

    const resHttps = await handleCreatePix({
      amountCents: 50000,
      requestOrigin: 'https://vortex-site.netlify.app',
    });
    assert.equal(resHttps.status, 200);
    assert.equal(
      capturedCalls[1].body.webhook,
      'https://vortex-site.netlify.app/webhooks/panterapay?token=pantera_wh_secret'
    );
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(envSnap);
  }
});

test('handleCreatePix classifies 401/403, 400 validation errors, timeouts, and exposes safe handlePixHealth', async () => {
  const envSnap = snapshotEnv();
  const originalFetch = globalThis.fetch;

  try {
    process.env.PANTERAPAY_API_KEY = 'sk_live_pantera_dummy_key';
    process.env.PANTERAPAY_WEBHOOK_TOKEN = 'wh_tok';

    const health = handlePixHealth();
    assert.equal(health.status, 200);
    assert.equal(health.body.gateway, 'panterapay');
    assert.equal(health.body.gatewayConfigured, true);
    assert.equal(health.body.webhookConfigured, true);
    assert.equal(JSON.stringify(health.body).includes('sk_live_pantera_dummy_key'), false);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 })) as typeof fetch;

    const authErr = await handleCreatePix({ amountCents: 10000 });
    assert.equal(authErr.status, 401);
    assert.equal(authErr.body.errorCode, 'GATEWAY_AUTH_INVALID');
    assert.match(String(authErr.body.diagnosticId), /^PIX-[A-F0-9]{6}$/);

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ message: 'Validation failed', errors: { amount: ['mínimo 50'] } }),
        { status: 400 }
      )) as typeof fetch;

    const valErr = await handleCreatePix({ amountCents: 10000 });
    assert.equal(valErr.status, 400);
    assert.equal(valErr.body.errorCode, 'GATEWAY_VALIDATION_ERROR');
    assert.match(String(valErr.body.error), /amount: mínimo 50/);

    let timeoutAttempts = 0;
    globalThis.fetch = (async () => {
      timeoutAttempts++;
      if (timeoutAttempts === 1) {
        const err = new Error('Timed out');
        err.name = 'TimeoutError';
        throw err;
      }
      return new Response(
        JSON.stringify({
          id: 'tx-retry-ok',
          status: 'pending',
          copyPaste: '00020126580014br.gov.bcb.pix6304RETRY',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const recovered = await handleCreatePix({ amountCents: 2000 });
    assert.equal(recovered.status, 200);
    assert.equal(recovered.body.transactionId, 'tx-retry-ok');
    assert.equal(timeoutAttempts, 2);

    globalThis.fetch = (async () => {
      const cause = Object.assign(new Error('Connect Timeout Error'), {
        code: 'UND_ERR_CONNECT_TIMEOUT',
      });
      throw new TypeError('fetch failed', { cause });
    }) as typeof fetch;

    const timeoutErr = await handleCreatePix({ amountCents: 10000 });
    assert.equal(timeoutErr.status, 504);
    assert.equal(timeoutErr.body.errorCode, 'GATEWAY_TIMEOUT');
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(envSnap);
  }
});

test('handleCheckStatus polls GET /transactions/:id?nocache=1 and handleWebhook handles Pantera Pay events securely', async () => {
  const envSnap = snapshotEnv();
  const originalFetch = globalThis.fetch;

  try {
    process.env.PANTERAPAY_API_KEY = 'sk_live_pantera_dummy_key';
    process.env.PANTERAPAY_WEBHOOK_TOKEN = 'pantera_secret_wh';
    process.env.PANTERAPAY_UPSELL_URL = 'https://example.com/vip';

    let polledUrl = '';
    globalThis.fetch = (async (url: unknown) => {
      polledUrl = String(url);
      return new Response(
        JSON.stringify({
          id: 'tx-pantera-paid-1',
          status: 'PAID',
          type: 'DEPOSIT',
          amount: 1490,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const paidCheck = await handleCheckStatus({ id: 'tx-pantera-paid-1' });
    assert.equal(
      polledUrl,
      'https://panterapay-production.up.railway.app/transactions/tx-pantera-paid-1?nocache=1'
    );
    assert.equal(paidCheck.status, 200);
    assert.equal(paidCheck.body.status, 'paid');
    assert.equal(paidCheck.body.redirect_url, 'https://example.com/vip');

    // Unauthorized webhook rejected
    const unauth = await handleWebhook({
      token: 'wrong_token',
      payload: { event: 'payment.approved', id: 'tx-wh-1' },
    });
    assert.equal(unauth.status, 401);

    // Pantera Pay payment.approved event
    const okWh = await handleWebhook({
      token: 'pantera_secret_wh',
      payload: { event: 'payment.approved', data: { id: 'tx-wh-approved-2', amount: 5000 } },
    });
    assert.equal(okWh.status, 200);
    assert.equal(okWh.body.received, true);

    const dupWh = await handleWebhook({
      token: 'pantera_secret_wh',
      payload: { event: 'payment.approved', data: { id: 'tx-wh-approved-2', amount: 5000 } },
    });
    assert.equal(dupWh.body.duplicate, true);

    const cachedPaid = await handleCheckStatus({ id: 'tx-wh-approved-2' });
    assert.equal(cachedPaid.body.status, 'paid');

    // Pantera Pay pix.infraction (MED) blocks late payment.approved out-of-order
    await handleWebhook({
      token: 'pantera_secret_wh',
      payload: { event: 'pix.infraction', data: { id: 'tx-wh-med-3', amount: 2000 } },
    });
    const outOfOrder = await handleWebhook({
      token: 'pantera_secret_wh',
      payload: { event: 'payment.approved', data: { id: 'tx-wh-med-3', amount: 2000 } },
    });
    assert.equal(outOfOrder.body.ignoredOutOfOrder, true);

    const medStatus = await handleCheckStatus({ id: 'tx-wh-med-3' });
    assert.equal(medStatus.body.status, 'disputed');
  } finally {
    globalThis.fetch = originalFetch;
    restoreEnv(envSnap);
  }
});
