import test from 'node:test';
import assert from 'node:assert/strict';
import pixCreateHandler from '../netlify/functions/pix-create.ts';
import pixStatusHandler from '../netlify/functions/pix-status.ts';
import pixHealthHandler from '../netlify/functions/pix-health.ts';
import webhookHandler from '../netlify/functions/panterapay-webhook.ts';
import spinHandler from '../netlify/functions/fortune-tiger-spin.ts';

test('Netlify functions enforce HTTP methods and reject disallowed verbs with 405', async () => {
  const resCreate = await pixCreateHandler(new Request('https://site.netlify.app/api/pix/create', { method: 'GET' }));
  assert.equal(resCreate.status, 405);

  const resStatus = await pixStatusHandler(new Request('https://site.netlify.app/api/pix/status', { method: 'POST' }));
  assert.equal(resStatus.status, 405);

  const resHealthBad = await pixHealthHandler(new Request('https://site.netlify.app/api/pix/health', { method: 'POST' }));
  assert.equal(resHealthBad.status, 405);

  const resHealthOk = await pixHealthHandler(new Request('https://site.netlify.app/api/pix/health', { method: 'GET' }));
  assert.equal(resHealthOk.status, 200);
  const healthJson = (await resHealthOk.json()) as Record<string, unknown>;
  assert.equal(typeof healthJson.gatewayConfigured, 'boolean');
  assert.equal(healthJson.gateway, 'panterapay');

  const resWebhook = await webhookHandler(new Request('https://site.netlify.app/webhooks/panterapay', { method: 'GET' }));
  assert.equal(resWebhook.status, 405);

  const resSpin = await spinHandler(new Request('https://site.netlify.app/api/slots/fortune-tiger/spin', { method: 'GET' }));
  assert.equal(resSpin.status, 405);
});

test('Netlify pix-create forwards origin and returns structured JSON on malformed body or mocked Pantera Pay gateway', async () => {
  const prevKey = process.env.PANTERAPAY_API_KEY;
  const prevAppUrl = process.env.APP_URL;
  const prevUrl = process.env.URL;
  const prevPrimeUrl = process.env.DEPLOY_PRIME_URL;
  const originalFetch = globalThis.fetch;

  try {
    process.env.PANTERAPAY_API_KEY = 'sk_live_netlify_test';
    delete process.env.APP_URL;
    delete process.env.URL;
    delete process.env.DEPLOY_PRIME_URL;
    let seenWebhook: unknown;

    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      seenWebhook = parsed.webhook;
      return new Response(
        JSON.stringify({
          status: 'pending',
          id: 'pantera-netlify-tx-1',
          copyPaste: '00020126PANTERANETLIFY',
          qrCodeBase64: 'data:image/png;base64,iVBORw0KGgoAAA==',
        }),
        { status: 201 }
      );
    }) as typeof fetch;

    const req = new Request('https://vortex-prod.netlify.app/api/pix/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountCents: 11000 }),
    });
    const res = await pixCreateHandler(req);
    const json = (await res.json()) as Record<string, unknown>;

    assert.equal(res.status, 200);
    assert.equal(json.success, true);
    assert.equal(json.pixCode, '00020126PANTERANETLIFY');
    assert.ok(String(seenWebhook).startsWith('https://vortex-prod.netlify.app/webhooks/panterapay'));

    const badBodyReq = new Request('https://vortex-prod.netlify.app/api/pix/create', {
      method: 'POST',
      body: '{invalid-json',
    });
    const badRes = await pixCreateHandler(badBodyReq);
    assert.equal(badRes.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.PANTERAPAY_API_KEY;
    else process.env.PANTERAPAY_API_KEY = prevKey;
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
    if (prevUrl === undefined) delete process.env.URL;
    else process.env.URL = prevUrl;
    if (prevPrimeUrl === undefined) delete process.env.DEPLOY_PRIME_URL;
    else process.env.DEPLOY_PRIME_URL = prevPrimeUrl;
  }
});

test('Netlify webhook and fortune-tiger-spin functions validate inputs cleanly', async () => {
  const prevToken = process.env.PANTERAPAY_WEBHOOK_TOKEN;
  try {
    process.env.PANTERAPAY_WEBHOOK_TOKEN = 'netlify_wh_tok';
    const unauthReq = new Request('https://vortex-prod.netlify.app/webhooks/panterapay?token=wrong', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'payment.approved', id: 'ABC' }),
    });
    const unauthRes = await webhookHandler(unauthReq);
    assert.equal(unauthRes.status, 401);

    const okSpinReq = new Request('https://vortex-prod.netlify.app/api/slots/fortune-tiger/spin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ betCents: 200, availableBalanceCents: 5000 }),
    });
    const spinRes = await spinHandler(okSpinReq);
    const spinJson = (await spinRes.json()) as Record<string, unknown>;
    assert.equal(spinRes.status, 200);
    assert.equal(spinJson.success, true);
    assert.equal(spinJson.betCents, 200);
  } finally {
    if (prevToken === undefined) delete process.env.PANTERAPAY_WEBHOOK_TOKEN;
    else process.env.PANTERAPAY_WEBHOOK_TOKEN = prevToken;
  }
});
