import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleSheetsTrackingEvent,
  sanitizeSheetsPayload,
  validateSheetsWebhookUrl,
} from '../server/sheetsTracking.ts';
import trackingHandler from '../netlify/functions/tracking-event.ts';

test('validateSheetsWebhookUrl restricts to HTTPS Google Apps Script hosts only', () => {
  const valid = validateSheetsWebhookUrl(
    'https://script.google.com/macros/s/demo-deployment-id/exec'
  );
  assert.equal(valid.valid, true);

  assert.deepEqual(validateSheetsWebhookUrl('http://script.google.com/macros/s/demo/exec'), {
    valid: false,
    reason: 'HTTPS_REQUIRED',
  });
  assert.deepEqual(validateSheetsWebhookUrl('https://127.0.0.1/macros/s/demo/exec'), {
    valid: false,
    reason: 'HOST_NOT_ALLOWED',
  });
  assert.deepEqual(validateSheetsWebhookUrl('https://example.com/hook'), {
    valid: false,
    reason: 'HOST_NOT_ALLOWED',
  });
});

test('sanitizeSheetsPayload validates event types and normalizes register, bet, deposit, and withdraw events', () => {
  assert.equal(sanitizeSheetsPayload({ type: 'unknown' }), null);

  const reg = sanitizeSheetsPayload({
    type: 'register',
    userId: 'usr_123',
    name: 'João Silva',
    email: 'joao@example.com',
    cpf: '123.456.789-01',
    phone: '11999998888',
    bonusCents: 5000,
    utm: 'utm_source=meta',
  });
  assert.equal(reg?.type, 'register');
  assert.equal(reg?.bonusCents, 5000);
  assert.equal(reg?.utm, 'utm_source=meta');

  const bet = sanitizeSheetsPayload({
    type: 'bet',
    userId: 'usr_123',
    game: 'Fortune Tiger',
    betCents: 1000,
    winCents: 2500,
    multiplier: '2.5x',
    totalBetsCount: 4,
    totalWageredCents: 4000,
    realBalanceCents: 1500,
    bonusBalanceCents: 5000,
  });
  assert.equal(bet?.type, 'bet');
  assert.equal(bet?.betCents, 1000);
  assert.equal(bet?.winCents, 2500);
  assert.equal(bet?.totalBetsCount, 4);

  const dep = sanitizeSheetsPayload({
    type: 'deposit',
    amountCents: 5000,
    status: 'paid',
    txId: 'tx_abc',
    depositCount: 1,
  });
  assert.equal(dep?.status, 'paid');
  assert.equal(dep?.txId, 'tx_abc');

  const withdraw = sanitizeSheetsPayload({
    type: 'withdraw',
    pixKey: '123.456.789-01',
    amountCents: 10000,
    status: 'pending',
  });
  assert.equal(withdraw?.type, 'withdraw');
  assert.equal(withdraw?.amountCents, 10000);
  assert.equal(withdraw?.status, 'pending');
  assert.equal('rolloverTargetCents' in (withdraw || {}), false);
});

test('handleSheetsTrackingEvent skips cleanly when env vars are unset and forwards with secret when configured', async () => {
  const prevUrl = process.env.SHEETS_WEBHOOK_URL;
  const prevSecret = process.env.SHEETS_WEBHOOK_SECRET;

  try {
    delete process.env.SHEETS_WEBHOOK_URL;
    delete process.env.SHEETS_WEBHOOK_SECRET;

    const skipped = await handleSheetsTrackingEvent({ type: 'register', name: 'Teste' });
    assert.equal(skipped.status, 202);
    assert.equal(skipped.body.skipped, true);

    process.env.SHEETS_WEBHOOK_URL = 'https://script.google.com/macros/s/demo-deployment-id/exec';
    process.env.SHEETS_WEBHOOK_SECRET = 'demo-test-secret';

    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};
    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const res = await handleSheetsTrackingEvent(
      {
        type: 'withdraw',
        userId: 'usr_abc',
        name: 'Maria',
        email: 'maria@example.com',
        cpf: '111.222.333-44',
        pixKey: '111.222.333-44',
        amountCents: 5000,
        status: 'pending',
      },
      mockFetch
    );

    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(capturedUrl, 'https://script.google.com/macros/s/demo-deployment-id/exec');
    assert.equal(capturedBody.secret, 'demo-test-secret');
    assert.equal(capturedBody.type, 'withdraw');
    assert.equal(capturedBody.amountCents, 5000);
  } finally {
    if (prevUrl === undefined) delete process.env.SHEETS_WEBHOOK_URL;
    else process.env.SHEETS_WEBHOOK_URL = prevUrl;
    if (prevSecret === undefined) delete process.env.SHEETS_WEBHOOK_SECRET;
    else process.env.SHEETS_WEBHOOK_SECRET = prevSecret;
  }
});

test('Netlify tracking-event function rejects GET with 405 and validates JSON body', async () => {
  const getRes = await trackingHandler(new Request('https://example.com/api/tracking/event'));
  assert.equal(getRes.status, 405);

  const badJsonRes = await trackingHandler(
    new Request('https://example.com/api/tracking/event', {
      method: 'POST',
      body: '{invalid',
    })
  );
  assert.equal(badJsonRes.status, 400);
});
