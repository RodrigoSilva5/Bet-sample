import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBRLInputToCents,
  sanitizePixCode,
  buildSafeRedirectUrl,
  createPixDeposit,
  checkPixStatus,
} from '../src/services/panteraPay.ts';

test('parseBRLInputToCents converts integers, decimals, and thousand-formatted BRL values accurately', () => {
  assert.equal(parseBRLInputToCents('110'), 11000);
  assert.equal(parseBRLInputToCents('500'), 50000);
  assert.equal(parseBRLInputToCents('20'), 2000);
  assert.equal(parseBRLInputToCents('110,50'), 11050);
  assert.equal(parseBRLInputToCents('110,5'), 11050);
  assert.equal(parseBRLInputToCents('110.50'), 11050);
  assert.equal(parseBRLInputToCents('110,'), 11000);
  assert.equal(parseBRLInputToCents(',50'), 50);
  assert.equal(parseBRLInputToCents('1.100,00'), 110000);
  assert.equal(parseBRLInputToCents('1.100'), 110000);
  assert.equal(parseBRLInputToCents('1.250,75'), 125075);
  assert.equal(parseBRLInputToCents('1.000.000'), 100000000);
});

test('parseBRLInputToCents rejects empty, non-numeric, and unsafe oversized values cleanly', () => {
  assert.equal(parseBRLInputToCents(''), 0);
  assert.equal(parseBRLInputToCents('0,00'), 0);
  assert.equal(parseBRLInputToCents('abc'), 0);
  assert.equal(parseBRLInputToCents('R$ -50,00'), 5000);
  assert.equal(parseBRLInputToCents('9999999999'), 100000000);
});

test('sanitizePixCode strips newlines, tabs, and surrounding whitespace', () => {
  assert.equal(
    sanitizePixCode('  00020126\r\n5802BR\t6304ABCD \n'),
    '000201265802BR6304ABCD'
  );
  assert.equal(sanitizePixCode('   '), '');
});

test('buildSafeRedirectUrl validates http/https schemes and preserves UTM tracking without overwriting target params', () => {
  assert.equal(buildSafeRedirectUrl('javascript:alert(1)'), null);
  assert.equal(buildSafeRedirectUrl('data:text/html,hi'), null);
  assert.equal(buildSafeRedirectUrl('not-a-url'), null);

  const g = globalThis as Record<string, unknown>;
  const prevWindow = g.window;
  try {
    g.window = { location: { search: '?utm_source=meta&utm_campaign=launch&ref=old' } };
    const result = buildSafeRedirectUrl('https://example.com/upsell?ref=custom');
    assert.ok(result);
    const parsed = new URL(result);
    assert.equal(parsed.origin, 'https://example.com');
    assert.equal(parsed.searchParams.get('ref'), 'custom');
    assert.equal(parsed.searchParams.get('utm_source'), 'meta');
    assert.equal(parsed.searchParams.get('utm_campaign'), 'launch');
  } finally {
    if (prevWindow === undefined) delete g.window;
    else g.window = prevWindow;
  }
});

test('createPixDeposit discriminates proxy HTTP 403, Pantera Pay errors, and valid PIX responses with expiresAt', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response('<html><body>403 Forbidden</body></html>', {
        status: 403,
        headers: { 'Content-Type': 'text/html' },
      })) as typeof fetch;

    const proxyErr = await createPixDeposit(11000);
    assert.equal(proxyErr.success, false);
    if (!proxyErr.success) {
      assert.equal(proxyErr.errorCode, 'PROXY_HTTP_ERROR');
      assert.equal(proxyErr.statusCode, 403);
      assert.match(proxyErr.error, /proxy \(HTTP 403\)/i);
    }

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          success: false,
          errorCode: 'GATEWAY_AUTH_INVALID',
          diagnosticId: 'PIX-P99AA1',
          error: 'Falha na autenticação ou permissão da chave Pantera Pay.',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const authErr = await createPixDeposit(11000);
    assert.equal(authErr.success, false);
    if (!authErr.success) {
      assert.equal(authErr.errorCode, 'GATEWAY_AUTH_INVALID');
      assert.equal(authErr.diagnosticId, 'PIX-P99AA1');
    }

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          success: true,
          transactionId: '9c1e7b2a-3f4d-4a8b-bc12-5e6f7a8b9c0d',
          status: 'pending',
          amountCents: 1490,
          pixCode: '00020126580014br.gov.bcb.pix6304ABCD',
          qrImage: 'data:image/png;base64,iVBORw0KGgoAAA==',
          expiresAt: '2026-12-03T00:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const okRes = await createPixDeposit(1490);
    assert.equal(okRes.success, true);
    if (okRes.success) {
      assert.equal(okRes.transactionId, '9c1e7b2a-3f4d-4a8b-bc12-5e6f7a8b9c0d');
      assert.equal(okRes.pix.code, '00020126580014br.gov.bcb.pix6304ABCD');
      assert.equal(okRes.pix.image, 'data:image/png;base64,iVBORw0KGgoAAA==');
      assert.equal(okRes.pix.expiresAt, '2026-12-03T00:00:00.000Z');
    }

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: 'failed' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;

    const stFailed = await checkPixStatus('9c1e7b2a-3f4d-4a8b-bc12-5e6f7a8b9c0d');
    assert.equal(stFailed.isPaid, false);
    assert.equal(stFailed.isFailed, true);

    // HTTP 200 HTML from /api/pix/create automatically falls back to /.netlify/functions/pix-create
    const seenEndpoints: string[] = [];
    globalThis.fetch = (async (url: unknown) => {
      seenEndpoints.push(String(url));
      if (String(url) === '/api/pix/create') {
        return new Response('<!doctype html><html><body>SPA</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          transactionId: 'fallback-fn-tx',
          status: 'pending',
          amountCents: 2000,
          pixCode: '00020126FALLBACK6304ABCD',
          qrImage: 'data:image/png;base64,iVBORw0KGgoAAA==',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const fallbackOk = await createPixDeposit(2000);
    assert.deepEqual(seenEndpoints, ['/api/pix/create', '/.netlify/functions/pix-create']);
    assert.equal(fallbackOk.success, true);

    // If both endpoints return HTTP 200 HTML, report clear HTML proxy diagnostic
    globalThis.fetch = (async () =>
      new Response('<!doctype html><html><body>SPA</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      })) as typeof fetch;

    const htmlErr = await createPixDeposit(2000);
    assert.equal(htmlErr.success, false);
    if (!htmlErr.success) {
      assert.equal(htmlErr.errorCode, 'PROXY_HTTP_ERROR');
      assert.equal(htmlErr.statusCode, 200);
      assert.match(htmlErr.error, /HTML em vez da API PIX \(HTTP 200\)/i);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
