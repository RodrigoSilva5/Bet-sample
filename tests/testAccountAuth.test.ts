import test from 'node:test';
import assert from 'node:assert/strict';
import {
  __resetTestAccountAuthForTests,
  handleTestAccountLogin,
  handleTestAccountSessionCheck,
  handleTestAccountSetup,
  handleTestAccountStatus,
  TEST_ACCOUNT_INITIAL_BALANCE_CENTS,
  TEST_ACCOUNT_USER_ID,
} from '../server/testAccountAuth.ts';
import netlifyTestAccountHandler from '../netlify/functions/test-account-login.ts';
import { isValidCPF } from '../src/services/authStorage.ts';
import type { UserAccount } from '../src/types/casino.ts';

test('testAccountAuth supports env-var credentials (no code exposure), R$ 10,000.00 balance, rate limiting, and one-time scrypt claim', () => {
  const prevLogin = process.env.TEST_ACCOUNT_LOGIN;
  const prevPwd = process.env.TEST_ACCOUNT_PASSWORD;

  try {
    delete process.env.TEST_ACCOUNT_LOGIN;
    delete process.env.TEST_ACCOUNT_PASSWORD;
    __resetTestAccountAuthForTests();

    const st0 = handleTestAccountStatus();
    assert.equal(st0.status, 200);
    assert.equal(st0.body.configured, false);
    assert.equal(st0.body.mode, 'setup_required');

    // Invalid short setup rejected
    const badSetup = handleTestAccountSetup({ login: 'ab', password: '123' });
    assert.equal(badSetup.status, 400);

    // Claimed one-time setup succeeds with R$ 10.000,00 (1_000_000 centavos)
    const okSetup = handleTestAccountSetup({
      login: 'qa.runner@example.com',
      password: 'TempClaimPassword#1',
    });
    assert.equal(okSetup.status, 201);
    assert.equal(okSetup.body.ok, true);
    assert.equal(okSetup.body.mode, 'claimed');
    assert.equal(typeof okSetup.body.token, 'string');
    const claimedAcc = okSetup.body.account as UserAccount;
    assert.equal(claimedAcc.id, TEST_ACCOUNT_USER_ID);
    assert.equal(claimedAcc.playerState.realBalanceCents, TEST_ACCOUNT_INITIAL_BALANCE_CENTS);
    assert.equal(claimedAcc.playerState.realBalanceCents, 1_000_000);
    assert.equal(isValidCPF(claimedAcc.cpfDigits), true);

    // Second setup attempt blocked
    const dupSetup = handleTestAccountSetup({
      login: 'attacker@example.com',
      password: 'OtherPassword#2',
    });
    assert.equal(dupSetup.status, 409);

    // Session check validates Bearer token
    const sessionOk = handleTestAccountSessionCheck(`Bearer ${String(okSetup.body.token)}`);
    assert.equal(sessionOk.status, 200);
    const sessionBad = handleTestAccountSessionCheck('Bearer bad.token');
    assert.equal(sessionBad.status, 401);

    // Rate limiting locks after 10 invalid attempts
    for (let i = 0; i < 10; i++) {
      const fail = handleTestAccountLogin({
        identifier: 'qa.runner@example.com',
        password: 'wrong-password',
        clientIp: '10.1.2.3',
      });
      assert.equal(fail.status, 401);
    }
    const locked = handleTestAccountLogin({
      identifier: 'qa.runner@example.com',
      password: 'TempClaimPassword#1',
      clientIp: '10.1.2.3',
    });
    assert.equal(locked.status, 429);

    // Env credentials take precedence over claimed record (including surrounding quotes & CPF formatting)
    process.env.TEST_ACCOUNT_LOGIN = '"prod.qa@example.com"';
    process.env.TEST_ACCOUNT_PASSWORD = '"ProdSecret#EnvPassword"';

    const stEnv = handleTestAccountStatus();
    assert.equal(stEnv.body.mode, 'env');
    assert.equal(JSON.stringify(stEnv.body).includes('prod.qa@example.com'), false);
    assert.equal(JSON.stringify(stEnv.body).includes('ProdSecret'), false);

    const envOk = handleTestAccountLogin({
      identifier: 'PROD.QA@example.com',
      password: 'ProdSecret#EnvPassword',
      clientIp: '10.9.9.9',
    });
    assert.equal(envOk.status, 200);
    assert.equal(envOk.body.mode, 'env');
    const envAcc = envOk.body.account as UserAccount;
    assert.equal(envAcc.playerState.realBalanceCents, 1_000_000);
    assert.equal(envAcc.passwordHash, '__server_verified__');
    assert.equal(envAcc.playerState.rolloverTargetCents, 0);
    assert.equal(envAcc.playerState.firstDepositClaimed, true);
    assert.equal(envAcc.playerState.warmupStreak?.playedDates.length, 7);
    assert.deepEqual(envAcc.playerState.warmupStreak?.claimedDays, [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(envAcc.playerState.warmupStreak?.currentDay, 7);

    // Formatted vs unformatted CPF env login also works seamlessly
    process.env.TEST_ACCOUNT_LOGIN = '12345678909';
    process.env.TEST_ACCOUNT_PASSWORD = 'CpfPassword#10k';
    const cpfOk = handleTestAccountLogin({
      identifier: '123.456.789-09',
      password: 'CpfPassword#10k',
      clientIp: '10.9.9.8',
    });
    assert.equal(cpfOk.status, 200);
    assert.equal((cpfOk.body.account as UserAccount).playerState.realBalanceCents, 1_000_000);
  } finally {
    if (prevLogin === undefined) delete process.env.TEST_ACCOUNT_LOGIN;
    else process.env.TEST_ACCOUNT_LOGIN = prevLogin;
    if (prevPwd === undefined) delete process.env.TEST_ACCOUNT_PASSWORD;
    else process.env.TEST_ACCOUNT_PASSWORD = prevPwd;
    __resetTestAccountAuthForTests();
  }
});

test('Netlify test-account-login function routes status, login, session, and rejects invalid methods', async () => {
  const prevLogin = process.env.TEST_ACCOUNT_LOGIN;
  const prevPwd = process.env.TEST_ACCOUNT_PASSWORD;

  try {
    process.env.TEST_ACCOUNT_LOGIN = 'netlify.qa@example.com';
    process.env.TEST_ACCOUNT_PASSWORD = 'NetlifySecretPassword99';

    const badVerb = await netlifyTestAccountHandler(
      new Request('https://site.netlify.app/api/auth/test-account/login', { method: 'DELETE' })
    );
    assert.equal(badVerb.status, 405);

    const statusRes = await netlifyTestAccountHandler(
      new Request('https://site.netlify.app/api/auth/test-account/status?action=status', {
        method: 'GET',
      })
    );
    assert.equal(statusRes.status, 200);
    const stBody = (await statusRes.json()) as Record<string, unknown>;
    assert.equal(stBody.configured, true);
    assert.equal(stBody.mode, 'env');

    const loginRes = await netlifyTestAccountHandler(
      new Request('https://site.netlify.app/api/auth/test-account/login?action=login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'netlify.qa@example.com',
          password: 'NetlifySecretPassword99',
        }),
      })
    );
    assert.equal(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as Record<string, unknown>;
    assert.equal(loginBody.ok, true);
    const acc = loginBody.account as UserAccount;
    assert.equal(acc.playerState.realBalanceCents, 1_000_000);

    const sessionRes = await netlifyTestAccountHandler(
      new Request('https://site.netlify.app/api/auth/test-account/session?action=session', {
        method: 'GET',
        headers: { Authorization: `Bearer ${String(loginBody.token)}` },
      })
    );
    assert.equal(sessionRes.status, 200);
  } finally {
    if (prevLogin === undefined) delete process.env.TEST_ACCOUNT_LOGIN;
    else process.env.TEST_ACCOUNT_LOGIN = prevLogin;
    if (prevPwd === undefined) delete process.env.TEST_ACCOUNT_PASSWORD;
    else process.env.TEST_ACCOUNT_PASSWORD = prevPwd;
    __resetTestAccountAuthForTests();
  }
});
