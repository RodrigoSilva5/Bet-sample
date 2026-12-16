import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildXmasTelemetryResponse,
  computeMegawaysCount,
  evaluateMegawaysWays,
  executeXmasSpin,
  generateInitialColumns,
  getSpinCostCents,
} from '../src/games/xmas-guardians/mathEngine.ts';
import { MegawaysColumns } from '../src/games/xmas-guardians/types.ts';
import {
  getGameRolloverContributionCents,
  getGameRolloverWeight,
} from '../src/services/warmupService.ts';
import { HIGH_VARIANCE_DRY_SPELL_CAP } from '../src/utils/rtpPolicy.ts';

test('Xmas Guardians Megaways contributes 100% (1.0) toward bonus wagering goal', () => {
  assert.equal(getGameRolloverWeight('Xmas Guardians Megaways'), 1.0);
  assert.equal(getGameRolloverWeight('xmas-guardians'), 1.0);
  assert.equal(getGameRolloverContributionCents('Xmas Guardians Megaways', 1000), 1000);
});

test('Megaways grid generation respects 6 reels x 2..7 rows and computes ways accurately', () => {
  for (let i = 0; i < 20; i++) {
    const cols = generateInitialColumns({
      isFreeSpins: false,
      isSuperFreeSpins: false,
      specialBetMode: 'normal',
      rng: Math.random,
    });
    assert.equal(cols.length, 6);
    for (const col of cols) {
      assert.ok(col.length >= 2 && col.length <= 7);
    }
    const ways = computeMegawaysCount(cols);
    assert.ok(ways >= 64 && ways <= 117_649);
  }

  const maxCols = generateInitialColumns({
    isFreeSpins: false,
    isSuperFreeSpins: false,
    specialBetMode: 'normal',
    rng: Math.random,
    forceLengths: [7, 7, 7, 7, 7, 7],
  });
  assert.equal(computeMegawaysCount(maxCols), 117_649);
});

test('evaluateMegawaysWays calculates left-to-right ways with WILD multipliers', () => {
  const columns: MegawaysColumns = [
    [
      { uid: 'c0_0', symbol: 'SANTA', rowSpan: 1 },
      { uid: 'c0_1', symbol: 'STAR', rowSpan: 1 },
    ],
    [
      { uid: 'c1_0', symbol: 'SANTA', rowSpan: 1 },
      { uid: 'c1_1', symbol: 'WILD', rowSpan: 1, wildMult: 2 },
    ],
    [
      { uid: 'c2_0', symbol: 'SANTA', rowSpan: 1 },
      { uid: 'c2_1', symbol: 'BAUBLE', rowSpan: 1 },
    ],
    [{ uid: 'c3_0', symbol: 'CRACKER', rowSpan: 1 }],
    [{ uid: 'c4_0', symbol: 'CRACKER', rowSpan: 1 }],
    [{ uid: 'c5_0', symbol: 'CRACKER', rowSpan: 1 }],
  ];

  // SANTA on reel 1 (1), reel 2 (2: SANTA + WILD 2x), reel 3 (1) -> 2 ways * 2x wildMult * 1.0 * 200 cents = 800 cents
  const res = evaluateMegawaysWays(columns, 200);
  assert.equal(res.breakdowns.length, 1);
  assert.equal(res.breakdowns[0].symbol, 'SANTA');
  assert.equal(res.breakdowns[0].length, 3);
  assert.equal(res.breakdowns[0].ways, 2);
  assert.equal(res.breakdowns[0].wildMultProduct, 2);
  assert.equal(res.baseWinCents, 800);
});

test('getSpinCostCents computes normal, Ante Bet 1 (3x), Ante Bet 2 (7x), and Buy Bonus (120x/400x)', () => {
  assert.equal(getSpinCostCents(200, 'normal', null), 200);
  assert.equal(getSpinCostCents(200, 'ante1', null), 600);
  assert.equal(getSpinCostCents(200, 'ante2', null), 1400);
  assert.equal(getSpinCostCents(200, 'normal', 'free_spins'), 24_000);
  assert.equal(getSpinCostCents(200, 'normal', 'super_free_spins'), 80_000);
});

test('executeXmasSpin enforces 96%->40% RTP decay, 12-spin dry-spell cap, and Buy Feature modes', () => {
  const initialRtpOutcome = executeXmasSpin({
    baseBetCents: 200,
    specialBetMode: 'normal',
    rtpContext: { hasFirstDeposit: false, depositCount: 0, daysElapsed: 0 },
  });
  assert.equal(initialRtpOutcome.targetRtp, 0.96);

  const decayedRtpOutcome = executeXmasSpin({
    baseBetCents: 200,
    specialBetMode: 'normal',
    rtpContext: { hasFirstDeposit: true, depositCount: 4, daysElapsed: 10 },
  });
  assert.equal(decayedRtpOutcome.targetRtp, 0.40);

  // At dry-spell threshold (11 prior losses -> 12th spin), guaranteed win triggers cleanly
  const drySpellOutcome = executeXmasSpin({
    baseBetCents: 200,
    specialBetMode: 'normal',
    consecutiveLosses: HIGH_VARIANCE_DRY_SPELL_CAP - 1,
    rtpContext: { hasFirstDeposit: true, depositCount: 1, daysElapsed: 1 },
  });
  assert.ok(drySpellOutcome.totalWinCents > 0);
  assert.ok(drySpellOutcome.cascades[0].winningUids.length > 0);

  const buyFree = executeXmasSpin({
    baseBetCents: 200,
    specialBetMode: 'normal',
    purchaseKind: 'free_spins',
  });
  assert.equal(buyFree.totalCostCents, 24_000);
  assert.equal(buyFree.freeSpinsTrigger.triggered, true);
  assert.equal(buyFree.freeSpinsTrigger.isSuper, false);
  assert.equal(buyFree.freeSpinsTrigger.spinsAwarded, 10);
  assert.equal(buyFree.startingBonusMultiplier, 1);

  const buySuper = executeXmasSpin({
    baseBetCents: 200,
    specialBetMode: 'normal',
    purchaseKind: 'super_free_spins',
  });
  assert.equal(buySuper.totalCostCents, 80_000);
  assert.equal(buySuper.freeSpinsTrigger.triggered, true);
  assert.equal(buySuper.freeSpinsTrigger.isSuper, true);
  assert.equal(buySuper.freeSpinsTrigger.spinsAwarded, 12);
  assert.equal(buySuper.startingBonusMultiplier, 5);

  const telemetry = buildXmasTelemetryResponse(buySuper, 'user_test', 100_000);
  assert.equal(telemetry.success, true);
  assert.equal(telemetry.betCents, 80_000);
  assert.equal(telemetry.audit?.target_rtp, 0.96);
});
