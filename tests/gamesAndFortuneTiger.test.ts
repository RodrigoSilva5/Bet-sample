import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWinTier,
  DRY_SPELL_HARD_CAP,
  handleFortuneTigerSpin,
  Matrix3x3,
  MIN_DECAY_RTP,
  POST_FIRST_DEPOSIT_RTP,
  resolveTargetRtp,
  SYMBOL_LINE_MULTIPLIERS,
  TARGET_RTP,
} from '../server/fortuneTiger.ts';
import {
  AERO_MIN_DECAY_RTP,
  AERO_POST_FIRST_DEPOSIT_RTP,
  AERO_TARGET_RTP,
  generateAeroCrashPoint,
  handleAeroCrashRound,
  resolveAeroTargetRtp,
} from '../server/aeroCrash.ts';
import {
  HIGH_VARIANCE_DRY_SPELL_CAP,
  interpolateRtpByStep,
  resolveDynamicRtpState,
} from '../src/utils/rtpPolicy.ts';
import {
  getGameRolloverContributionCents,
  getGameRolloverWeight,
} from '../src/services/warmupService.ts';
import {
  createInitialTelemetryState,
  getTelemetryKpis,
  recordRolloverCompleted,
  recordRolloverInitiated,
  recordSpinTelemetry,
} from '../src/services/telemetryService.ts';
import { SpinApiResponse } from '../src/game/types.ts';
import { BGM_THEME_URL } from '../src/game/config.ts';
import { SoundEngine } from '../src/game/SoundEngine.ts';
import {
  calculatePayoutCents,
  formatBRL,
  minesMultiplierBps,
  generateMinePositions,
  diceWinningCount,
  diceMultiplierBps,
  evaluateSlotGrid,
  PLINKO_PAYOUT_TABLES,
  playPlinkoBall,
  generateCrashPoint,
  SlotSymId,
} from '../src/utils/provablyFair.ts';

test('Fortune Tiger configures TARGET_RTP at 0.96, MIN_DECAY_RTP at 0.40, DRY_SPELL_HARD_CAP at 12, and classifies LDW correctly', () => {
  assert.equal(TARGET_RTP, 0.96);
  assert.equal(MIN_DECAY_RTP, 0.40);
  assert.equal(DRY_SPELL_HARD_CAP, 12);
  assert.equal(HIGH_VARIANCE_DRY_SPELL_CAP, 12);
  assert.equal(resolveTargetRtp(false), TARGET_RTP);
  assert.equal(resolveTargetRtp(true), POST_FIRST_DEPOSIT_RTP);
  assert.equal(interpolateRtpByStep(1), 0.96);
  assert.equal(interpolateRtpByStep(3), 0.75);
  assert.equal(interpolateRtpByStep(5), 0.55);
  assert.equal(interpolateRtpByStep(7), 0.40);
  assert.ok(resolveDynamicRtpState({ depositCount: 2, daysElapsed: 3 }).targetRtp < 0.55);
  assert.equal(resolveDynamicRtpState({ depositCount: 4, daysElapsed: 1 }).targetRtp, 0.40);
  assert.equal(SYMBOL_LINE_MULTIPLIERS.ORANGE, 0.4);
  assert.equal(SYMBOL_LINE_MULTIPLIERS.FIRECRACKER, 0.8);
  assert.equal(SYMBOL_LINE_MULTIPLIERS.WILD, 50.0);

  // LDW: 0 < win < bet -> win_tier: LDW, tier_label: LOW_WIN, is_win_animation: true
  const ldw = classifyWinTier(80, 200, false);
  assert.equal(ldw.winTier, 'LDW');
  assert.equal(ldw.tierLabel, 'LOW_WIN');
  assert.equal(ldw.isWinAnimation, true);

  const none = classifyWinTier(0, 200, false);
  assert.equal(none.winTier, 'NONE');
  assert.equal(none.isWinAnimation, false);

  const fullScreen = classifyWinTier(20000, 200, true);
  assert.equal(fullScreen.winTier, 'FULL_SCREEN');
  assert.equal(fullScreen.isWinAnimation, true);
});

test('handleFortuneTigerSpin enforces bet bounds and sufficient balance', () => {
  const lowBet = handleFortuneTigerSpin({ betCents: 50, availableBalanceCents: 10000 });
  assert.equal(lowBet.status, 400);

  const highBet = handleFortuneTigerSpin({ betCents: 100001, availableBalanceCents: 500000 });
  assert.equal(highBet.status, 400);

  const poor = handleFortuneTigerSpin({ betCents: 500, availableBalanceCents: 400 });
  assert.equal(poor.status, 400);
  assert.equal(poor.body.errorCode, 'INSUFFICIENT_BALANCE');
});

test('handleFortuneTigerSpin guarantees Dry Spell Cap, Section 4 payload, and exact balance arithmetic', () => {
  let ldwSeen = false;
  let mysterySeen = false;

  // Test explicit Dry Spell Hard Cap (>= 5 consecutive losses guarantees a hit on next spin)
  for (let i = 0; i < 40; i++) {
    const capped = handleFortuneTigerSpin({
      betCents: 200,
      availableBalanceCents: 10000,
      userId: 'usr_dry_cap',
      consecutiveLosses: DRY_SPELL_HARD_CAP,
      rolloverTargetCents: 20000,
      rolloverCurrentCents: 6200,
      withdrawableBalanceCents: 5000,
      lockedBalanceCents: 1000,
    });
    assert.equal(capped.status, 200);
    assert.ok(Number(capped.body.totalWinCents) > 0);
  }

  for (let i = 0; i < 300; i++) {
    const betCents = 200;
    const availableBalanceCents = 10000;
    const res = handleFortuneTigerSpin({
      betCents,
      availableBalanceCents,
      userId: 'usr_102938',
      consecutiveLosses: 0,
      sessionNetCents: -400,
      spinVelocity: 18,
      rolloverTargetCents: 20000,
      rolloverCurrentCents: 6400,
      withdrawableBalanceCents: 4880,
      lockedBalanceCents: 2000,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    // Section 4 data contract verification
    assert.ok(typeof res.body.round_id === 'string' && res.body.round_id.startsWith('rnd_'));
    assert.equal(res.body.user_id, 'usr_102938');
    assert.equal(res.body.bet_amount, 2);

    const finalMatrix = res.body.finalMatrix as Matrix3x3;
    assert.equal(finalMatrix.length, 3);
    for (const col of finalMatrix) {
      assert.equal(col.length, 3);
      assert.ok(!col.includes('MYSTERY_CARD'));
    }

    const totalWinCents = Number(res.body.totalWinCents);
    const netDeltaCents = Number(res.body.netDeltaCents);
    const newBalanceCents = Number(res.body.newBalanceCents);
    assert.equal(netDeltaCents, totalWinCents - betCents);
    assert.equal(newBalanceCents, Math.max(0, availableBalanceCents + netDeltaCents));

    const payout = res.body.payout as {
      total_win: number;
      net_result: number;
      win_tier: string;
      tier_label: string;
      is_win_animation: boolean;
    };
    assert.ok(payout);
    if (payout.win_tier === 'LDW') {
      ldwSeen = true;
      assert.equal(payout.tier_label, 'LOW_WIN');
      assert.equal(payout.is_win_animation, true);
      assert.ok(totalWinCents > 0 && totalWinCents < betCents);
    }

    const mystery = res.body.mysteryReveal as { triggered: boolean };
    if (mystery?.triggered) {
      mysterySeen = true;
    }

    const audit = res.body.audit as {
      round_id: string;
      seed_hash: string;
      target_rtp: number;
      post_first_deposit_active: boolean;
    };
    assert.equal(audit.round_id, res.body.round_id);
    assert.equal(audit.target_rtp, TARGET_RTP);
    assert.equal(audit.post_first_deposit_active, false);
    assert.ok(audit.seed_hash.length === 64);
  }

  const postDepositSpin = handleFortuneTigerSpin({
    betCents: 200,
    availableBalanceCents: 10000,
    userId: 'usr_deposited',
    hasFirstDeposit: true,
    depositCount: 1,
    daysElapsed: 1,
  });
  assert.equal(postDepositSpin.status, 200);
  const postAudit = postDepositSpin.body.audit as {
    target_rtp: number;
    rtp_step: number;
    deposit_count: number;
    post_first_deposit_active: boolean;
  };
  assert.equal(postAudit.target_rtp, POST_FIRST_DEPOSIT_RTP);
  assert.equal(postAudit.rtp_step, 2.5);
  assert.equal(postAudit.deposit_count, 1);
  assert.equal(postAudit.post_first_deposit_active, true);

  const day7Spin = handleFortuneTigerSpin({
    betCents: 200,
    availableBalanceCents: 10000,
    userId: 'usr_day7',
    hasFirstDeposit: true,
    depositCount: 2,
    daysElapsed: 7,
  });
  assert.equal(day7Spin.status, 200);
  const day7Audit = day7Spin.body.audit as { target_rtp: number };
  assert.equal(day7Audit.target_rtp, MIN_DECAY_RTP);

  assert.ok(ldwSeen, 'Expected at least one LDW round within 300 spins');
  assert.ok(mysterySeen, 'Expected at least one Mystery Card reveal within 300 spins');
});

test('Rollover contribution weight is 100% for Fortune Tiger and Aviator, and 0% for other games', () => {
  for (const eligibleGame of ['Fortune Tiger', 'fortune-tiger', 'Aviator', 'aviator', 'Crash Live', 'crash']) {
    assert.equal(getGameRolloverWeight(eligibleGame), 1.0);
    assert.equal(getGameRolloverContributionCents(eligibleGame, 1000), 1000);
  }

  for (const game of ['Mines Cyber', 'Quantum Dice', 'Plinko Cyber']) {
    assert.equal(getGameRolloverWeight(game), 0);
    assert.equal(getGameRolloverContributionCents(game, 1000), 0);
  }
});

test('TelemetryService aggregates GGR, LDW counts, rollover completion rate, and immutable audit logs', () => {
  let state = createInitialTelemetryState(1_000_000);
  state = recordRolloverInitiated(state);

  const ldwSpin = handleFortuneTigerSpin({
    betCents: 200,
    availableBalanceCents: 5000,
    consecutiveLosses: DRY_SPELL_HARD_CAP,
  }).body as unknown as SpinApiResponse;

  state = recordSpinTelemetry(state, ldwSpin, 1_060_000);
  state = recordRolloverCompleted(state);

  const kpis = getTelemetryKpis(state, 1_060_000);
  assert.equal(kpis.totalSpins, 1);
  assert.equal(kpis.totalWageredCents, 200);
  assert.equal(kpis.ggrCents, 200 - ldwSpin.totalWinCents);
  assert.ok(Number.isFinite(kpis.observedSigmaPerBet) && kpis.observedSigmaPerBet >= 0);
  assert.equal(kpis.rolloverCompletionRatePct, 100);
  assert.equal(state.auditLogs.length, 1);
  assert.equal(state.auditLogs[0].round_id, ldwSpin.round_id);
});

test('provablyFair payout math, Mines, Dice, 3x3 Slot, and Plinko tables behave deterministically', () => {
  assert.equal(calculatePayoutCents(1000, 15000), 1500);
  assert.equal(calculatePayoutCents(100, 0), 0);
  assert.equal(calculatePayoutCents(-100, 10000), 0);

  assert.equal(formatBRL(0), 'R$ 0,00');
  assert.equal(formatBRL(11050), 'R$ 110,50');
  assert.equal(formatBRL(-2500), '-R$ 25,00');

  // Mines 1 mine, 1 safe tile -> 99% * (25/24) = 10312 bps (1.0312x)
  assert.equal(minesMultiplierBps(1, 1, 100), 10312);
  const mines = generateMinePositions(5);
  assert.equal(mines.length, 5);
  assert.equal(new Set(mines).size, 5);
  assert.ok(mines.every((m) => m >= 0 && m < 25));

  // Dice under 5000 (50.00%) -> 99% / 0.5 = 1.98x = 19800 bps
  assert.equal(diceWinningCount('under', 5000), 5000);
  assert.equal(diceWinningCount('over', 4999), 5000);
  assert.equal(diceMultiplierBps('under', 5000, 100), 19800);

  // 3x3 Slot Wild expansion on middle reel pays matching outer columns
  const grid: SlotSymId[][] = [
    ['H1', 'L1', 'L2'],
    ['W', 'W', 'W'],
    ['H1', 'L3', 'L2'],
  ];
  const wins = evaluateSlotGrid(grid);
  assert.equal(wins.length, 2); // Top row H1 + Bottom row L2
  assert.equal(wins[0].symbolId, 'H1');
  assert.equal(wins[1].symbolId, 'L2');

  // Plinko table bounds & ball path length
  for (const rows of [8, 12, 16] as const) {
    assert.equal(PLINKO_PAYOUT_TABLES[rows].low.length, rows + 1);
    const ball = playPlinkoBall(rows, 'medium', 1000);
    assert.equal(ball.path.length, rows);
    assert.ok(ball.slotIndex >= 0 && ball.slotIndex <= rows);
    assert.equal(ball.payoutCents, Math.floor(1000 * ball.multiplier));
  }
});

test('SoundEngine configures BGM theme track, clamps BGM/SFX volumes, toggles mute, and executes all SFX channels safely', () => {
  assert.equal(
    BGM_THEME_URL,
    '/assets/aistudio/Fortune_Tiger_-_Music_Theme__iKdmse8E1mg__634444b5.mp3'
  );

  const engine = new SoundEngine(true);
  assert.equal(engine.isMuted(), false);

  engine.setBgmVolume(1.5, false);
  assert.equal(engine.getBgmVolume(), 1);
  engine.setBgmVolume(-0.4, false);
  assert.equal(engine.getBgmVolume(), 0);

  engine.setSfxVolume(0.75, false);
  assert.equal(engine.getSfxVolume(), 0.75);

  assert.equal(engine.toggleMute(), true);
  assert.equal(engine.isMuted(), true);
  assert.equal(engine.toggleMute(), false);
  assert.equal(engine.isMuted(), false);

  // Verify every SFX channel can be triggered cleanly without DOM/AudioContext errors
  engine.playClick();
  engine.playToggle(true);
  engine.playSpinStart();
  engine.startSpinLoop(false);
  engine.stopSpinLoop();
  engine.playReelStop(0);
  engine.playReelStop(1);
  engine.playReelStop(2);
  engine.playSuspensePulse(2);
  engine.playFeatureTrigger();
  engine.playRespinStart();
  engine.playStickyLock(3);
  engine.playWildOrbImpact(1);
  engine.playMysteryReveal(true);
  engine.playRollupTick(0.5);
  engine.playTierUp(1);
  engine.playWinFanfare('BIG_WIN');
  engine.playWinFanfare('FULL_SCREEN');
  engine.destroy();
});

test('Aero Crash mirrors unified 96% -> 40% linear RTP decay and high-variance crash curve', () => {
  assert.equal(AERO_TARGET_RTP, TARGET_RTP);
  assert.equal(AERO_POST_FIRST_DEPOSIT_RTP, POST_FIRST_DEPOSIT_RTP);
  assert.equal(AERO_MIN_DECAY_RTP, MIN_DECAY_RTP);
  assert.equal(resolveAeroTargetRtp(false), 0.96);
  assert.equal(resolveAeroTargetRtp(true), POST_FIRST_DEPOSIT_RTP);
  assert.equal(resolveAeroTargetRtp({ daysElapsed: 3, depositCount: 0 }), 0.75);
  assert.equal(resolveAeroTargetRtp({ daysElapsed: 5, depositCount: 0 }), 0.55);
  assert.equal(resolveAeroTargetRtp({ daysElapsed: 7, depositCount: 0 }), 0.40);

  // Instant 1.00x threshold matches 1 - 0.80 * targetRtp (23.2% at 96%, 68.0% at 40%)
  assert.equal(generateAeroCrashPoint(false, 0.23), 1.0);
  assert.ok(generateAeroCrashPoint(false, 0.24) >= 1.01);
  assert.equal(generateAeroCrashPoint({ daysElapsed: 7 }, 0.67), 1.0);
  assert.ok(generateAeroCrashPoint({ daysElapsed: 7 }, 0.69) >= 1.01);

  // Same random float yields lower multiplier after deposits/days advance
  const day1Mult = generateAeroCrashPoint({ daysElapsed: 1, depositCount: 0 }, 0.92);
  const day3Mult = generateAeroCrashPoint({ daysElapsed: 3, depositCount: 0 }, 0.92);
  const day7Mult = generateAeroCrashPoint({ daysElapsed: 7, depositCount: 0 }, 0.92);
  assert.ok(day1Mult > day3Mult && day3Mult > day7Mult);

  // High-variance 15x-50x tail preserves full targetRtp EV
  assert.equal(generateAeroCrashPoint(false, 1 - 0.96 / 25), 25.0);

  const preRound = handleAeroCrashRound({ userId: 'usr_pre', hasFirstDeposit: false });
  assert.equal(preRound.status, 200);
  assert.equal(preRound.body.success, true);
  assert.equal(preRound.body.targetRtp, 0.96);
  assert.equal(preRound.body.rtpStep, 1);
  assert.equal(preRound.body.postFirstDepositActive, false);
  assert.ok(typeof preRound.body.seedHash === 'string' && preRound.body.seedHash.length === 64);

  const postRound = handleAeroCrashRound({
    userId: 'usr_post',
    hasFirstDeposit: true,
    depositCount: 1,
    daysElapsed: 3,
  });
  assert.equal(postRound.status, 200);
  assert.equal(postRound.body.success, true);
  assert.equal(postRound.body.targetRtp, 0.60);
  assert.equal(postRound.body.rtpStep, 4.5);
  assert.equal(postRound.body.postFirstDepositActive, true);
  assert.ok(typeof postRound.body.crashPoint === 'number' && postRound.body.crashPoint >= 1.0);

  // Fallback client generator stays bounded [1.00, 150.00]
  for (let i = 0; i < 40; i++) {
    const cPre = generateCrashPoint(false);
    const cPost = generateCrashPoint({ hasFirstDeposit: true, depositCount: 2, daysElapsed: 5 });
    assert.ok(cPre >= 1.0 && cPre <= 150.0);
    assert.ok(cPost >= 1.0 && cPost <= 150.0);
  }
});

