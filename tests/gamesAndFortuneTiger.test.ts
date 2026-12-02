import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFortuneTigerSpin, Matrix3x3 } from '../server/fortuneTiger.ts';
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
  SlotSymId,
} from '../src/utils/provablyFair.ts';

test('handleFortuneTigerSpin enforces bet bounds and sufficient balance', () => {
  const lowBet = handleFortuneTigerSpin({ betCents: 50, availableBalanceCents: 10000 });
  assert.equal(lowBet.status, 400);

  const highBet = handleFortuneTigerSpin({ betCents: 100001, availableBalanceCents: 500000 });
  assert.equal(highBet.status, 400);

  const poor = handleFortuneTigerSpin({ betCents: 500, availableBalanceCents: 400 });
  assert.equal(poor.status, 400);
  assert.equal(poor.body.errorCode, 'INSUFFICIENT_BALANCE');
});

test('handleFortuneTigerSpin returns valid 3x3 matrices and exact balance arithmetic across spins', () => {
  for (let i = 0; i < 150; i++) {
    const betCents = 200;
    const availableBalanceCents = 10000;
    const res = handleFortuneTigerSpin({ betCents, availableBalanceCents });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const finalMatrix = res.body.finalMatrix as Matrix3x3;
    assert.equal(finalMatrix.length, 3);
    for (const col of finalMatrix) {
      assert.equal(col.length, 3);
    }

    const totalWinCents = Number(res.body.totalWinCents);
    const netDeltaCents = Number(res.body.netDeltaCents);
    const newBalanceCents = Number(res.body.newBalanceCents);
    assert.equal(netDeltaCents, totalWinCents - betCents);
    assert.equal(newBalanceCents, Math.max(0, availableBalanceCents + netDeltaCents));
  }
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
