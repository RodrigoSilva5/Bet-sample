import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWinTier,
  DRY_SPELL_HARD_CAP,
  executeFastSlotSpin,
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
  computeDaysElapsedFromTimestamps,
  resolveDynamicRtpPolicy,
  VOLATILITY_PROFILE,
} from '../server/rtpPolicy.ts';
import { TEST_ACCOUNT_USER_ID } from '../src/types/casino.ts';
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

test('Linear RTP decay policy scales 96% -> 75% -> 55% -> 40% across days and deposits', () => {
  assert.equal(TARGET_RTP, 0.96);
  assert.equal(POST_FIRST_DEPOSIT_RTP, 0.75);
  assert.equal(MIN_DECAY_RTP, 0.40);
  assert.equal(resolveTargetRtp(false), 0.96);
  assert.equal(resolveTargetRtp(true), 0.75);
  assert.equal(DRY_SPELL_HARD_CAP, 7);

  // QA test account remains locked at Stage 1 (96% RTP) regardless of 7-day completion
  const testPolicy = resolveDynamicRtpPolicy({
    userId: TEST_ACCOUNT_USER_ID,
    daysElapsed: 7,
    depositCount: 3,
    hasFirstDeposit: true,
  });
  assert.equal(testPolicy.targetRtp, 0.96);
  assert.equal(testPolicy.effectiveStage, 1);

  // Days decay: Dia 1 = 96%, Dia 3 = 75%, Dia 5 = 55%, Dia 7+ = 40%
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 1, depositCount: 0 }).targetRtp, 0.96);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 2, depositCount: 0 }).targetRtp, 0.855);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 3, depositCount: 0 }).targetRtp, 0.75);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 4, depositCount: 0 }).targetRtp, 0.65);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 5, depositCount: 0 }).targetRtp, 0.55);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 6, depositCount: 0 }).targetRtp, 0.475);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 7, depositCount: 0 }).targetRtp, 0.40);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 14, depositCount: 0 }).targetRtp, 0.40);

  // Deposits accelerate decay (+2 stages per confirmed deposit, floored at 40%)
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 1, depositCount: 1 }).targetRtp, 0.75);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 1, depositCount: 2 }).targetRtp, 0.55);
  assert.equal(resolveDynamicRtpPolicy({ daysElapsed: 1, depositCount: 3 }).targetRtp, 0.40);
  assert.equal(
    computeDaysElapsedFromTimestamps(1_000_000, 1, 1_000_000 + 2 * 86_400_000),
    3
  );

  assert.equal(SYMBOL_LINE_MULTIPLIERS.ORANGE, 0.4);
  assert.equal(SYMBOL_LINE_MULTIPLIERS.FIRECRACKER, 0.8);
  assert.equal(SYMBOL_LINE_MULTIPLIERS.WILD, 50.0);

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

test('Fortune Tiger enforces 7-spin dry cap, delivers moderate-high variance (15x-50x spikes), and keeps QA at 96%', () => {
  // Confirm 7-spin Dry Spell Cap guarantees a breathing win when consecutiveLosses === 7
  for (let i = 0; i < 15; i++) {
    const capped = handleFortuneTigerSpin({
      betCents: 200,
      availableBalanceCents: 10000,
      userId: 'usr_capped_7',
      consecutiveLosses: 7,
    });
    assert.equal(capped.status, 200);
    assert.ok(Number(capped.body.totalWinCents) > 0, 'Expected guaranteed win at 7-spin dry cap');
  }

  // QA test account remains locked at 96% Stage 1 even when 7 days + deposits are passed
  const qaSpin = handleFortuneTigerSpin({
    betCents: 200,
    availableBalanceCents: 10000,
    userId: TEST_ACCOUNT_USER_ID,
    hasFirstDeposit: true,
    daysElapsed: 7,
    depositCount: 2,
  });
  assert.equal(qaSpin.status, 200);
  const qaAudit = qaSpin.body.audit as { target_rtp: number; decay_stage: number };
  assert.equal(qaAudit.target_rtp, 0.96);
  assert.equal(qaAudit.decay_stage, 1);

  // Verify moderate-high variance distribution (65%-75% zeros, max 7 dry streak, 15x-50x spikes, stdDev >= 3.5)
  let seed = 0x13579bdf;
  const randInt = (min: number, max: number) => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return min + ((seed >>> 0) % (max - min));
  };
  let zeroSpins = 0;
  let spike15To50 = 0;
  let multSum = 0;
  let multSqSum = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  const sampleN = 20_000;
  for (let i = 0; i < sampleN; i++) {
    const s = executeFastSlotSpin({
      betCents: 100,
      consecutiveLosses: consecutive,
      randInt,
      targetRtp: 0.96,
    });
    const mult = s.totalWinCents / 100;
    multSum += mult;
    multSqSum += mult * mult;
    if (mult === 0) zeroSpins++;
    else if (mult >= 15 && mult <= 50) spike15To50++;
    consecutive = s.nextConsecutiveLosses;
    if (consecutive > maxConsecutive) maxConsecutive = consecutive;
  }
  const mean = multSum / sampleN;
  const stdDev = Math.sqrt(Math.max(0, multSqSum / sampleN - mean * mean));
  assert.ok(maxConsecutive <= 7, `Expected maxConsecutive <= 7, got ${maxConsecutive}`);
  assert.ok(
    zeroSpins / sampleN >= 0.65 && zeroSpins / sampleN <= 0.76,
    `Expected 65%-76% zero-win spins, got ${zeroSpins / sampleN}`
  );
  assert.ok(spike15To50 >= 250, `Expected sporadic 15x-50x hits, got ${spike15To50}`);
  assert.ok(stdDev >= 3.5, `Expected high stdDev >= 3.5, got ${stdDev}`);

  // Verify full API response & decay stage metadata across spins
  for (let i = 0; i < 40; i++) {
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
      daysElapsed: 1,
      depositCount: 0,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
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

    const audit = res.body.audit as {
      round_id: string;
      seed_hash: string;
      target_rtp: number;
      decay_stage: number;
      volatility_profile: string;
      post_first_deposit_active: boolean;
    };
    assert.equal(audit.round_id, res.body.round_id);
    assert.equal(audit.target_rtp, 0.96);
    assert.equal(audit.decay_stage, 1);
    assert.equal(audit.volatility_profile, VOLATILITY_PROFILE);
    assert.equal(audit.post_first_deposit_active, false);
    assert.ok(audit.seed_hash.length === 64);
  }

  const day5DepositSpin = handleFortuneTigerSpin({
    betCents: 200,
    availableBalanceCents: 10000,
    userId: 'usr_deposited',
    hasFirstDeposit: true,
    daysElapsed: 3,
    depositCount: 1,
  });
  assert.equal(day5DepositSpin.status, 200);
  const postAudit = day5DepositSpin.body.audit as {
    target_rtp: number;
    decay_stage: number;
    post_first_deposit_active: boolean;
  };
  assert.equal(postAudit.decay_stage, 5);
  assert.equal(postAudit.target_rtp, 0.55);
  assert.equal(postAudit.post_first_deposit_active, true);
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

test('TelemetryService aggregates GGR, standard deviation, 15x-50x spikes, and immutable audit logs', () => {
  let state = createInitialTelemetryState(1_000_000);
  state = recordRolloverInitiated(state);

  const spin1: SpinApiResponse = {
    ...(handleFortuneTigerSpin({
      betCents: 200,
      availableBalanceCents: 5000,
    }).body as unknown as SpinApiResponse),
    betCents: 200,
    totalWinCents: 4000, // 20x spike
    netDeltaCents: 3800,
    payout: {
      total_win: 40,
      net_result: 38,
      win_tier: 'MEGA_WIN',
      tier_label: 'MEGA_WIN',
      is_win_animation: true,
      winning_lines: [],
      mystery_reveal: { triggered: false, cells: [], revealedSymbol: null, globalMultiplier: 1 },
    },
  };
  const spin2: SpinApiResponse = {
    ...(handleFortuneTigerSpin({
      betCents: 200,
      availableBalanceCents: 5000,
    }).body as unknown as SpinApiResponse),
    betCents: 200,
    totalWinCents: 0,
    netDeltaCents: -200,
    payout: {
      total_win: 0,
      net_result: -2,
      win_tier: 'NONE',
      tier_label: 'NONE',
      is_win_animation: false,
      winning_lines: [],
      mystery_reveal: { triggered: false, cells: [], revealedSymbol: null, globalMultiplier: 1 },
    },
  };

  state = recordSpinTelemetry(state, spin1, 1_060_000);
  state = recordSpinTelemetry(state, spin2, 1_065_000);
  state = recordRolloverCompleted(state);

  const kpis = getTelemetryKpis(state, 1_065_000);
  assert.equal(kpis.totalSpins, 2);
  assert.equal(kpis.totalWageredCents, 400);
  assert.equal(kpis.totalWonCents, 4000);
  assert.equal(kpis.highMultiplierCount, 1);
  assert.equal(kpis.highMultiplierRatePct, 50);
  assert.equal(kpis.zeroWinRatePct, 50);
  assert.equal(kpis.spinStdDev, 10);
  assert.equal(kpis.rolloverCompletionRatePct, 100);
  assert.equal(state.auditLogs.length, 2);
  assert.equal(state.auditLogs[0].round_id, spin2.round_id);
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

test('Aero Crash mirrors High Variance + linear RTP decay (96% -> 75% -> 55% -> 40%)', () => {
  assert.equal(AERO_TARGET_RTP, TARGET_RTP);
  assert.equal(AERO_POST_FIRST_DEPOSIT_RTP, POST_FIRST_DEPOSIT_RTP);
  assert.equal(AERO_MIN_DECAY_RTP, 0.40);
  assert.equal(resolveAeroTargetRtp(false), 0.96);
  assert.equal(resolveAeroTargetRtp(true), 0.75);
  assert.equal(resolveAeroTargetRtp({ daysElapsed: 5, depositCount: 0 }), 0.55);
  assert.equal(resolveAeroTargetRtp({ daysElapsed: 7, depositCount: 0 }), 0.40);

  // Near-zero 1.00x crash rate (1% across all stages)
  assert.equal(generateAeroCrashPoint(false, 0.005), 1.0);
  assert.ok(generateAeroCrashPoint(false, 0.02) >= 1.02);
  assert.equal(generateAeroCrashPoint(true, 0.005), 1.0);
  assert.ok(generateAeroCrashPoint(true, 0.02) >= 1.02);
  assert.equal(generateAeroCrashPoint({ daysElapsed: 7, depositCount: 0 }, 0.005), 1.0);
  assert.ok(generateAeroCrashPoint({ daysElapsed: 7, depositCount: 0 }, 0.02) >= 1.02);

  // Statistical verification: 1.00x stays around 1% (<= 2%) over 5,000 rounds even at Stage 7
  let instantCountStage1 = 0;
  let instantCountStage7 = 0;
  for (let i = 0; i < 5000; i++) {
    if (generateAeroCrashPoint(false) === 1.0) instantCountStage1++;
    if (generateAeroCrashPoint({ daysElapsed: 7, depositCount: 0 }) === 1.0) instantCountStage7++;
  }
  assert.ok(instantCountStage1 <= 100, `Expected <= 2% 1.00x at Stage 1, got ${instantCountStage1}/5000`);
  assert.ok(instantCountStage7 <= 100, `Expected <= 2% 1.00x at Stage 7, got ${instantCountStage7}/5000`);

  // High-tail survival hits 15x-50x zone cleanly (e.g., 1 - 0.96/25 = 0.9616 -> 25.00x)
  assert.equal(generateAeroCrashPoint(false, 1 - 0.96 / 25), 25.0);
  assert.equal(generateAeroCrashPoint({ daysElapsed: 7, depositCount: 0 }, 1 - 0.4 / 20), 20.0);

  // QA test account remains locked at 96% Stage 1
  const qaAeroRound = handleAeroCrashRound({
    userId: TEST_ACCOUNT_USER_ID,
    hasFirstDeposit: true,
    daysElapsed: 7,
    depositCount: 2,
  });
  assert.equal(qaAeroRound.status, 200);
  assert.equal(qaAeroRound.body.targetRtp, 0.96);
  assert.equal(qaAeroRound.body.decayStage, 1);

  const preRound = handleAeroCrashRound({ userId: 'usr_pre', hasFirstDeposit: false });
  assert.equal(preRound.status, 200);
  assert.equal(preRound.body.success, true);
  assert.equal(preRound.body.targetRtp, 0.96);
  assert.equal(preRound.body.decayStage, 1);
  assert.equal(preRound.body.volatilityProfile, VOLATILITY_PROFILE);
  assert.equal(preRound.body.postFirstDepositActive, false);
  assert.ok(typeof preRound.body.seedHash === 'string' && preRound.body.seedHash.length === 64);

  const postRound = handleAeroCrashRound({
    userId: 'usr_post',
    hasFirstDeposit: true,
    daysElapsed: 3,
    depositCount: 2,
  });
  assert.equal(postRound.status, 200);
  assert.equal(postRound.body.success, true);
  assert.equal(postRound.body.targetRtp, 0.40);
  assert.equal(postRound.body.decayStage, 7);
  assert.equal(postRound.body.postFirstDepositActive, true);
  assert.ok(typeof postRound.body.crashPoint === 'number' && postRound.body.crashPoint >= 1.0);

  // Fallback client generator stays bounded [1.00, 150.00]
  for (let i = 0; i < 40; i++) {
    const cPre = generateCrashPoint(false);
    const cPost = generateCrashPoint({ daysElapsed: 7, depositCount: 2 });
    assert.ok(cPre >= 1.0 && cPre <= 150.0);
    assert.ok(cPost >= 1.0 && cPost <= 150.0);
  }
});
