import test from 'node:test';
import assert from 'node:assert/strict';
import {
  __resetAuditAuthForTests,
  handleAuditSessionCheck,
  handleAuditSetup,
  handleAuditStatus,
  handleAuditVerify,
} from '../server/auditAuth.ts';
import auditAuthHandler from '../netlify/functions/audit-auth.ts';

test('auditAuth supports one-time setup, bearer session check, rate limiting, and env key override', () => {
  const prevKey = process.env.AUDIT_ACCESS_KEY;
  delete process.env.AUDIT_ACCESS_KEY;
  __resetAuditAuthForTests();

  try {
    // 1. Setup required initially when AUDIT_ACCESS_KEY is unset
    const st1 = handleAuditStatus();
    assert.equal(st1.status, 200);
    assert.equal(st1.body.configured, false);
    assert.equal(st1.body.mode, 'setup_required');

    // 2. Rejects short key on setup
    const shortSetup = handleAuditSetup({ accessKey: '123' });
    assert.equal(shortSetup.status, 400);

    // 3. First-run setup claims key and returns valid bearer token
    const setupOk = handleAuditSetup({ accessKey: 'chave-teste-99' });
    assert.equal(setupOk.status, 201);
    assert.equal(setupOk.body.ok, true);
    assert.equal(typeof setupOk.body.token, 'string');

    // 4. Subsequent setup is locked (409)
    const setupAgain = handleAuditSetup({ accessKey: 'outra-chave' });
    assert.equal(setupAgain.status, 409);

    // 5. Session check accepts issued token and rejects tampered token
    const validSess = handleAuditSessionCheck(`Bearer ${String(setupOk.body.token)}`);
    assert.equal(validSess.status, 200);
    assert.equal(handleAuditSessionCheck('Bearer invalid.token').status, 401);

    // 6. Verify succeeds with correct claimed key and rate-limits after 5 bad tries
    const verifyOk = handleAuditVerify({ accessKey: 'chave-teste-99', clientIp: '10.0.0.1' });
    assert.equal(verifyOk.status, 200);

    for (let i = 0; i < 5; i++) {
      const fail = handleAuditVerify({ accessKey: 'errada', clientIp: '10.0.0.2' });
      assert.equal(fail.status, 401);
    }
    const locked = handleAuditVerify({ accessKey: 'chave-teste-99', clientIp: '10.0.0.2' });
    assert.equal(locked.status, 429);

    // 7. Configured AUDIT_ACCESS_KEY env overrides claimed key
    process.env.AUDIT_ACCESS_KEY = 'env-prod-secret';
    assert.equal(handleAuditStatus().body.mode, 'env');
    assert.equal(
      handleAuditVerify({ accessKey: 'chave-teste-99', clientIp: '10.0.0.3' }).status,
      401
    );
    const envOk = handleAuditVerify({ accessKey: 'env-prod-secret', clientIp: '10.0.0.3' });
    assert.equal(envOk.status, 200);
  } finally {
    if (prevKey === undefined) delete process.env.AUDIT_ACCESS_KEY;
    else process.env.AUDIT_ACCESS_KEY = prevKey;
    __resetAuditAuthForTests();
  }
});

test('Netlify audit-auth function routes status, verify, session, and rejects invalid methods', async () => {
  const prevKey = process.env.AUDIT_ACCESS_KEY;
  process.env.AUDIT_ACCESS_KEY = 'netlify-secret-key';
  __resetAuditAuthForTests();

  try {
    const putRes = await auditAuthHandler(
      new Request('https://example.com/api/audit/status', { method: 'PUT' })
    );
    assert.equal(putRes.status, 405);

    const statusRes = await auditAuthHandler(
      new Request('https://example.com/api/audit/status?action=status', { method: 'GET' })
    );
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { configured: boolean; mode: string };
    assert.equal(statusJson.configured, true);
    assert.equal(statusJson.mode, 'env');

    const badVerify = await auditAuthHandler(
      new Request('https://example.com/api/audit/verify?action=verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: 'wrong' }),
      })
    );
    assert.equal(badVerify.status, 401);

    const okVerify = await auditAuthHandler(
      new Request('https://example.com/api/audit/verify?action=verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: 'netlify-secret-key' }),
      })
    );
    assert.equal(okVerify.status, 200);
    const okJson = (await okVerify.json()) as { ok: boolean; token: string };
    assert.equal(okJson.ok, true);

    const sessRes = await auditAuthHandler(
      new Request('https://example.com/api/audit/session?action=session', {
        method: 'GET',
        headers: { Authorization: `Bearer ${okJson.token}` },
      })
    );
    assert.equal(sessRes.status, 200);
  } finally {
    if (prevKey === undefined) delete process.env.AUDIT_ACCESS_KEY;
    else process.env.AUDIT_ACCESS_KEY = prevKey;
    __resetAuditAuthForTests();
  }
});
