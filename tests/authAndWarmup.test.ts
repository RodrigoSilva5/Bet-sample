import test from 'node:test';
import assert from 'node:assert/strict';
import { generateValidCpf } from '../server/panteraPay.ts';
import {
  formatCPFInput,
  maskCPF,
  isValidCPF,
  normalizePhoneDigits,
  formatPhoneInput,
  isValidPhone,
  registerAccount,
  loginAccount,
  logoutAccount,
  getCurrentAccount,
  updateAccountPayerDetails,
  upsertServerTestAccount,
} from '../src/services/authStorage.ts';
import {
  WARMUP_7_DAYS,
  REQUIRED_DAYS_FOR_WITHDRAWAL,
  createInitialWarmupStreak,
  getDistinctDaysPlayed,
  getLocalDateKey,
  normalizeStreakForToday,
  recordBetInStreak,
  isRolloverComplete,
  isBonusWithdrawalUnlocked,
  claimCurrentMissionDay,
} from '../src/services/warmupService.ts';
import { PlayerState, TEST_ACCOUNT_USER_ID, UserAccount } from '../src/types/casino.ts';

function installMemoryLocalStorage(): () => void {
  const g = globalThis as Record<string, unknown>;
  const prev = g.localStorage;
  const store = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };
  return () => {
    if (prev === undefined) delete g.localStorage;
    else g.localStorage = prev;
  };
}

test('CPF and BR phone formatters and validators enforce strict formats', () => {
  const validCpf = generateValidCpf();
  assert.equal(isValidCPF(validCpf), true);
  assert.equal(isValidCPF(formatCPFInput(validCpf)), true);
  assert.equal(isValidCPF('11111111111'), false);
  assert.equal(isValidCPF('12345678900'), false);
  assert.equal(isValidCPF('123'), false);
  assert.match(maskCPF(validCpf), /^\d{3}\.\*\*\*\.\*\*\*-\d{2}$/);

  assert.equal(normalizePhoneDigits('+55 (11) 99999-8888'), '11999998888');
  assert.equal(formatPhoneInput('11999998888'), '(11) 99999-8888');
  assert.equal(formatPhoneInput('1133334444'), '(11) 3333-4444');
  assert.equal(isValidPhone('(11) 99999-8888'), true);
  assert.equal(isValidPhone('(11) 3333-4444'), true);
  assert.equal(isValidPhone('09999998888'), false); // invalid DDD < 11
  assert.equal(isValidPhone('11111111111'), false); // repeated digits
});

test('registerAccount, loginAccount, and updateAccountPayerDetails manage accounts cleanly', () => {
  const cleanupStorage = installMemoryLocalStorage();
  try {
    const cpf = generateValidCpf();
    const badReg = registerAccount({
      name: 'Ab',
      email: 'bad-email',
      cpf,
      phone: '11999998888',
      password: '123',
    });
    assert.equal(badReg.ok, false);

    const reg = registerAccount({
      name: 'Lucas Ferreira',
      email: 'lucas.ferreira@example.com',
      cpf,
      phone: '(11) 97142-6083',
      password: 'senhaSegura123',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    assert.equal(reg.account.phoneDigits, '11971426083');
    assert.equal(reg.account.cpfDigits, cpf);
    assert.equal(getCurrentAccount()?.id, reg.account.id);

    const dup = registerAccount({
      name: 'Outro Nome',
      email: 'lucas.ferreira@example.com',
      cpf,
      phone: '11971426083',
      password: 'senhaSegura123',
    });
    assert.equal(dup.ok, false);

    logoutAccount();
    assert.equal(getCurrentAccount(), null);

    const wrongLogin = loginAccount({
      identifier: 'lucas.ferreira@example.com',
      password: 'errada',
    });
    assert.equal(wrongLogin.ok, false);

    const okLogin = loginAccount({
      identifier: 'lucas.ferreira@example.com',
      password: 'senhaSegura123',
    });
    assert.equal(okLogin.ok, true);

    const updatedCpf = generateValidCpf();
    const updated = updateAccountPayerDetails(reg.account.id, {
      name: 'Lucas F. Atualizado',
      email: 'lucas.novo@example.com',
      cpfDigits: updatedCpf,
      phoneDigits: '21999887766',
    });
    assert.ok(updated);
    assert.equal(updated.name, 'Lucas F. Atualizado');
    assert.equal(updated.email, 'lucas.novo@example.com');
    assert.equal(updated.cpfDigits, updatedCpf);
    assert.equal(updated.phoneDigits, '21999887766');
  } finally {
    cleanupStorage();
  }
});

test('7-day streak progression, rollover discount, and bonus withdrawal unlock rules work deterministically', () => {
  const basePlayer: PlayerState = {
    name: 'Jogador Teste',
    avatarUrl: '',
    cpfMasked: '123.***.***-45',
    pixKey: '',
    realBalanceCents: 5000,
    bonusBalanceCents: 20000,
    soundEnabled: true,
    kycApproved: true,
    rolloverWageredCents: 0,
    rolloverTargetCents: 100000,
    firstDepositClaimed: true,
    withdrawAttempted: false,
    warmupStreak: createInitialWarmupStreak(),
  };

  assert.equal(WARMUP_7_DAYS.length, REQUIRED_DAYS_FOR_WITHDRAWAL);
  assert.equal(isBonusWithdrawalUnlocked(basePlayer, false), false);
  assert.equal(isBonusWithdrawalUnlocked(basePlayer, true), false);

  // Record a round today -> Day 1 mission goal (1 round) becomes claimable
  const streakAfterBet = recordBetInStreak(basePlayer.warmupStreak, 500);
  const claimedDay1 = claimCurrentMissionDay({
    ...basePlayer,
    warmupStreak: streakAfterBet,
  });
  assert.ok(claimedDay1);
  assert.equal(claimedDay1.mission.day, 1);
  assert.equal(claimedDay1.rolloverReducedCents, 10000); // 10% of 100000
  assert.equal(claimedDay1.updatedPlayer.rolloverTargetCents, 90000);
  assert.equal(claimedDay1.convertedToReal, false);

  // Cannot claim twice on same day
  assert.equal(claimCurrentMissionDay(claimedDay1.updatedPlayer), null);

  // Advancing from yesterday's claimed Day 1 moves streak to Day 2 and resets daily counters
  const advanced = normalizeStreakForToday({
    ...claimedDay1.updatedPlayer.warmupStreak!,
    lastCompletedDate: '2020-01-01',
    todayRoundsCount: 5,
    todayWageredCents: 2500,
  });
  assert.equal(advanced.currentDay, 2);
  assert.equal(advanced.todayRoundsCount, 0);
  assert.equal(advanced.todayWageredCents, 0);

  // Unlock requires authenticated + firstDepositClaimed + 7 distinct days + complete rollover
  const readyPlayer: PlayerState = {
    ...basePlayer,
    rolloverWageredCents: 100000,
    rolloverTargetCents: 100000,
    warmupStreak: {
      ...createInitialWarmupStreak(),
      playedDates: [
        '2026-11-24',
        '2026-11-25',
        '2026-11-26',
        '2026-11-27',
        '2026-11-28',
        '2026-11-29',
        getLocalDateKey(),
      ],
    },
  };
  assert.equal(isRolloverComplete(readyPlayer), true);
  assert.equal(isBonusWithdrawalUnlocked(readyPlayer, true), true);
});

test('Active session 7-day backfill applies exclusively to QA test account and leaves regular users untouched', () => {
  const cleanupStorage = installMemoryLocalStorage();
  try {
    const cpf = generateValidCpf();
    const reg = registerAccount({
      name: 'Usuario Comum',
      email: 'comum@example.com',
      cpf,
      phone: '(11) 98888-7777',
      password: 'Password123',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    const regularSession = getCurrentAccount();
    assert.ok(regularSession);
    assert.equal(getDistinctDaysPlayed(regularSession.playerState.warmupStreak), 0);
    assert.equal(isBonusWithdrawalUnlocked(regularSession.playerState, true), false);

    // Seed an older/incomplete QA test account session in localStorage
    const legacyQaAccount: UserAccount = {
      ...regularSession,
      id: TEST_ACCOUNT_USER_ID,
      name: 'Conta Teste Produção',
      email: 'qa@example.com',
      passwordHash: '__server_verified__',
      playerState: {
        ...regularSession.playerState,
        name: 'Conta Teste Produção',
        realBalanceCents: 850_000,
        bonusBalanceCents: 0,
        rolloverWageredCents: 1000,
        rolloverTargetCents: 25000,
        firstDepositClaimed: false,
        warmupStreak: createInitialWarmupStreak(),
      },
    };
    localStorage.setItem('vortex_accounts_v1', JSON.stringify([legacyQaAccount, regularSession]));
    localStorage.setItem('vortex_session_v1', JSON.stringify({ userId: TEST_ACCOUNT_USER_ID, loggedInAt: Date.now() }));

    const restoredQa = getCurrentAccount();
    assert.ok(restoredQa);
    assert.equal(restoredQa.id, TEST_ACCOUNT_USER_ID);
    assert.equal(getDistinctDaysPlayed(restoredQa.playerState.warmupStreak), 7);
    assert.deepEqual(restoredQa.playerState.warmupStreak?.claimedDays, [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(isRolloverComplete(restoredQa.playerState), true);
    assert.equal(isBonusWithdrawalUnlocked(restoredQa.playerState, true), true);

    // Upsert keeps balance and enforces 7 completed days
    const upsertedQa = upsertServerTestAccount({
      ...legacyQaAccount,
      playerState: {
        ...legacyQaAccount.playerState,
        realBalanceCents: 1_000_000,
      },
    });
    assert.equal(upsertedQa.playerState.realBalanceCents, 1_000_000);
    assert.equal(getDistinctDaysPlayed(upsertedQa.playerState.warmupStreak), 7);
  } finally {
    cleanupStorage();
  }
});
