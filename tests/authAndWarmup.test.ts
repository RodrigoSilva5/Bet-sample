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
  getGuestTrialState,
  GUEST_PLAYER_STATE,
  updateAccountPayerDetails,
} from '../src/services/authStorage.ts';
import {
  BONUS_WAGERING_MULTIPLIER,
  GUEST_ENTRY_BONUS_CENTS,
  GUEST_FLASH_FIRST_BET_BONUS_CENTS,
  GUEST_ROUNDS_PROMPT_THRESHOLD,
  REGISTRATION_BONUS_CENTS,
  WARMUP_7_DAYS,
  REQUIRED_DAYS_FOR_WITHDRAWAL,
  createInitialWarmupStreak,
  getLocalDateKey,
  getRemainingWageringSummary,
  normalizeStreakForToday,
  processGuestBetConversion,
  recordBetInStreak,
  isRolloverComplete,
  isBonusWithdrawalUnlocked,
  claimCurrentMissionDay,
} from '../src/services/warmupService.ts';
import {
  SPECIAL_OFFER_DURATION_MS,
  formatCountdownMMSS,
  getOrInitSpecialOfferExpiresAt,
} from '../src/services/guestConversion.ts';
import { PlayerState } from '../src/types/casino.ts';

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

    // Verify guest special-link entry defaults (R$ 50,00 + 3x wagering target = R$ 150,00)
    assert.equal(GUEST_PLAYER_STATE.bonusBalanceCents, 5000);
    assert.equal(GUEST_PLAYER_STATE.rolloverTargetCents, 15000);
    assert.equal(BONUS_WAGERING_MULTIPLIER, 3);

    const guestInit = getGuestTrialState();
    assert.equal(guestInit.player.bonusBalanceCents, GUEST_ENTRY_BONUS_CENTS);
    assert.equal(guestInit.player.rolloverTargetCents, 15000);
    assert.equal(guestInit.transactions[0]?.type, 'bonus');
    assert.equal(guestInit.transactions[0]?.amountCents, 5000);

    const reg = registerAccount({
      name: 'Lucas Ferreira',
      email: 'lucas.ferreira@example.com',
      cpf,
      phone: '(11) 97142-6083',
      password: 'senhaSegura123',
      guestSeed: {
        playerState: guestInit.player,
        transactions: guestInit.transactions,
      },
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    assert.equal(reg.account.phoneDigits, '11971426083');
    assert.equal(reg.account.cpfDigits, cpf);
    assert.equal(getCurrentAccount()?.id, reg.account.id);
    // Guest R$ 50,00 + Registration +R$ 100,00 = R$ 150,00 total bonus, 3x target = R$ 450,00
    assert.equal(
      reg.account.playerState.bonusBalanceCents,
      GUEST_ENTRY_BONUS_CENTS + REGISTRATION_BONUS_CENTS
    );
    assert.equal(reg.account.playerState.rolloverTargetCents, 45000);
    assert.equal(reg.account.transactions[0]?.game, 'Bônus de Cadastro');
    assert.equal(reg.account.transactions[0]?.amountCents, REGISTRATION_BONUS_CENTS);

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

  // Plain-language wagering summary & 3x mission multiplier before 1st deposit
  const guestSummary = getRemainingWageringSummary(GUEST_PLAYER_STATE, 500);
  assert.equal(guestSummary.remainingCents, 15000);
  assert.equal(guestSummary.remainingPlays, 30);
  assert.equal(guestSummary.pct, 0);

  const nonDepositedAfterBet: PlayerState = {
    ...GUEST_PLAYER_STATE,
    warmupStreak: recordBetInStreak(GUEST_PLAYER_STATE.warmupStreak, 500),
  };
  const preDepositClaim = claimCurrentMissionDay(nonDepositedAfterBet);
  assert.ok(preDepositClaim);
  assert.equal(
    preDepositClaim.updatedPlayer.rolloverTargetCents,
    15000 + preDepositClaim.mission.bonusRewardCents * 3
  );
});

test('guest conversion awards 1st-bet flash bonus once, prompts on 3rd round once, and persists 15-min countdown', () => {
  const cleanupStorage = installMemoryLocalStorage();
  try {
    // 1. Countdown persistence & formatting
    const baseNow = 1_700_000_000_000;
    const expiry1 = getOrInitSpecialOfferExpiresAt(baseNow);
    assert.equal(expiry1, baseNow + SPECIAL_OFFER_DURATION_MS);
    assert.equal(formatCountdownMMSS(expiry1, baseNow), '15:00');
    assert.equal(formatCountdownMMSS(expiry1, baseNow + 65_000), '13:55');
    // Re-calling before expiry preserves original deadline
    assert.equal(getOrInitSpecialOfferExpiresAt(baseNow + 30_000), expiry1);

    // 2. Authenticated user skips guest conversion
    const authRes = processGuestBetConversion(GUEST_PLAYER_STATE, true);
    assert.equal(authRes.flashRewardedCents, 0);
    assert.equal(authRes.shouldPromptThreeRounds, false);

    // 3. Round 1 (guest): credits +R$ 10,00 flash bonus + 3x target (+3000)
    assert.equal(GUEST_FLASH_FIRST_BET_BONUS_CENTS, 1000);
    assert.equal(GUEST_ROUNDS_PROMPT_THRESHOLD, 3);

    const r1 = processGuestBetConversion(GUEST_PLAYER_STATE, false);
    assert.equal(r1.flashRewardedCents, 1000);
    assert.equal(r1.shouldPromptThreeRounds, false);
    assert.equal(r1.updatedPlayer.bonusBalanceCents, 5000 + 1000);
    assert.equal(r1.updatedPlayer.rolloverTargetCents, 15000 + 3000);
    assert.equal(r1.updatedPlayer.warmupStreak?.guestRoundsPlayed, 1);
    assert.equal(r1.updatedPlayer.warmupStreak?.flashFirstBetRewarded, true);

    // 4. Round 2 (guest): no double flash bonus, no 3-round prompt yet
    const r2 = processGuestBetConversion(r1.updatedPlayer, false);
    assert.equal(r2.flashRewardedCents, 0);
    assert.equal(r2.shouldPromptThreeRounds, false);
    assert.equal(r2.updatedPlayer.bonusBalanceCents, 6000);
    assert.equal(r2.updatedPlayer.warmupStreak?.guestRoundsPlayed, 2);

    // 5. Round 3 (guest): triggers 3-round prompt exactly once
    const r3 = processGuestBetConversion(r2.updatedPlayer, false);
    assert.equal(r3.flashRewardedCents, 0);
    assert.equal(r3.shouldPromptThreeRounds, true);
    assert.equal(r3.updatedPlayer.warmupStreak?.guestRoundsPlayed, 3);
    assert.equal(r3.updatedPlayer.warmupStreak?.threeRoundsPromptShown, true);

    // 6. Round 4 (guest): prompt flag already true, does not re-trigger
    const r4 = processGuestBetConversion(r3.updatedPlayer, false);
    assert.equal(r4.shouldPromptThreeRounds, false);
    assert.equal(r4.updatedPlayer.warmupStreak?.guestRoundsPlayed, 4);
  } finally {
    cleanupStorage();
  }
});
