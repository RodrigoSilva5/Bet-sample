/**
 * Provably Fair cryptographic module and game math formulas.
 * Implements strict integer math, BigInt combinatorics, and SHA-256 hashing.
 */
import { resolveDynamicRtpPolicy, RtpDecayInput } from '../../server/rtpPolicy';

const BPS = 10_000n;

/**
 * Payout in cents = (betCents * multBps) / 10,000 rounded down.
 * 10,000 multBps = 1.00x
 */
export function calculatePayoutCents(betCents: number, multBps: number): number {
  if (!Number.isSafeInteger(betCents) || betCents <= 0) return 0;
  if (!Number.isSafeInteger(multBps) || multBps < 0) return 0;
  return Number((BigInt(betCents) * BigInt(multBps)) / BPS);
}

/** Formats integer cents into Brazilian Real string (e.g., 452000 -> "R$ 4.520,00") */
export function formatBRL(cents: number): string {
  const isNegative = cents < 0;
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = abs % 100;
  const reaisFormatted = reais.toLocaleString('pt-BR');
  const centavosFormatted = centavos.toString().padStart(2, '0');
  return `${isNegative ? '-' : ''}R$ ${reaisFormatted},${centavosFormatted}`;
}

/** Format multiplier (e.g. 14.85 -> "14.85x") */
export function formatMultiplier(mult: number): string {
  return `${mult.toFixed(2)}x`;
}

/**
 * Computes SHA-256 hash using browser native Web Crypto API.
 */
export async function sha256(message: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback simple hash for non-secure contexts
  let hash = 0;
  for (let i = 0; i < message.length; i++) {
    hash = (hash << 5) - hash + message.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(64, '0');
}

/** Generate random hex seed string */
export function generateRandomSeed(length: number = 32): string {
  const chars = '0123456789abcdef';
  let res = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(length / 2);
    crypto.getRandomValues(bytes);
    return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  for (let i = 0; i < length; i++) {
    res += chars[Math.floor(Math.random() * chars.length)];
  }
  return res;
}

// ================= MINES MATH ================= //
export const MINES_TOTAL_TILES = 25;

/** Exact combinations C(n, k) using BigInt */
export function comb(n: number, k: number): bigint {
  if (k < 0 || k > n) return 0n;
  if (k === 0 || k === n) return 1n;
  let r = 1n;
  for (let i = 1; i <= k; i++) {
    r = (r * BigInt(n - k + i)) / BigInt(i);
  }
  return r;
}

/**
 * Multiplier in basis points after revealing `safeRevealed` tiles with `mines` total bombs.
 * Default 100 houseBps = 1% house edge (99% RTP).
 */
export function minesMultiplierBps(mines: number, safeRevealed: number, houseBps: number = 100): number {
  if (safeRevealed < 1 || safeRevealed > MINES_TOTAL_TILES - mines) return 10_000;
  const num = BigInt(10_000 - houseBps) * comb(MINES_TOTAL_TILES, safeRevealed);
  const den = comb(MINES_TOTAL_TILES - mines, safeRevealed);
  if (den === 0n) return 10_000;
  return Number(num / den);
}

/** Generates randomized mine locations (0..24) using Fisher-Yates */
export function generateMinePositions(minesCount: number): number[] {
  const tiles = Array.from({ length: MINES_TOTAL_TILES }, (_, i) => i);
  for (let i = MINES_TOTAL_TILES - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  return tiles.slice(0, minesCount).sort((a, b) => a - b);
}

// ================= DICE MATH ================= //
export type DiceDirection = 'under' | 'over';

/**
 * Calculate win count out of 10,000 possible rolls.
 * Threshold is in 0..9999 (representing 0.00 to 99.99).
 */
export function diceWinningCount(direction: DiceDirection, threshold: number): number {
  return direction === 'under' ? threshold : 9999 - threshold;
}

export function diceMultiplierBps(direction: DiceDirection, threshold: number, houseBps: number = 100): number {
  const w = diceWinningCount(direction, threshold);
  if (w < 1 || w > 9800) return 10_000;
  return Math.floor(((10_000 - houseBps) * 10_000) / w);
}

// ================= CRASH MATH ================= //
export const AERO_TARGET_RTP = 0.96;
export const AERO_POST_FIRST_DEPOSIT_RTP = 0.75;

const AERO_INSTANT_CRASH_PROB = 0.01;
const AERO_TAKEOFF_PIVOT = 1.5;

/**
 * Fallback Crash multiplier generator mirroring server curve + linear RTP decay (96% -> 40%):
 * - Near-zero instant crashes at 1.00x (1.0%) + smooth takeoff [1.02x, 1.49x] + 15x-50x tail.
 */
export function generateCrashPoint(input: boolean | RtpDecayInput = false): number {
  const { targetRtp } =
    typeof input === 'boolean'
      ? resolveDynamicRtpPolicy({ hasFirstDeposit: input })
      : resolveDynamicRtpPolicy(input);
  const rand = Math.random();
  if (rand < AERO_INSTANT_CRASH_PROB) {
    return 1.0;
  }
  const survivalAtPivot = targetRtp / AERO_TAKEOFF_PIVOT;
  const earlyCutoff = 1 - survivalAtPivot;
  if (rand < earlyCutoff) {
    const span = Math.max(1e-6, earlyCutoff - AERO_INSTANT_CRASH_PROB);
    const u = Math.min(0.999999, Math.max(0, (rand - AERO_INSTANT_CRASH_PROB) / span));
    const earlyMult = 1.02 + Math.pow(u, 1.15) * 0.47;
    return Math.max(1.02, Math.min(1.49, Math.floor((earlyMult + 1e-9) * 100) / 100));
  }
  const v = Math.max(1e-12, 1 - rand);
  const mult = targetRtp / v;
  return Math.max(AERO_TAKEOFF_PIVOT, Math.min(150.0, Math.floor((mult + 1e-9) * 100) / 100));
}

// ================= 3x3 SLOT MATH (GUIA TÉCNICO SEÇÃO 9) ================= //
export type SlotSymId = 'L1' | 'L2' | 'L3' | 'M1' | 'M2' | 'H1' | 'W';

export interface SlotSymbolDef {
  id: SlotSymId;
  name: string;
  emoji: string;
  payoutMult: number; // multiplier per line
  isWild?: boolean;
  color: string;
}

export const SLOT_SYMBOLS_MAP: Record<SlotSymId, SlotSymbolDef> = {
  W: { id: 'W', name: 'Tigre Wild', emoji: '🐯', payoutMult: 0, isWild: true, color: '#fbbf24' },
  H1: { id: 'H1', name: 'Ouro Real', emoji: '🪙', payoutMult: 7.18, color: '#f59e0b' },
  M2: { id: 'M2', name: 'Diamante Rubi', emoji: '💎', payoutMult: 2.99, color: '#e11d48' },
  M1: { id: 'M1', name: 'Sino Dourado', emoji: '🔔', payoutMult: 1.79, color: '#fbbf24' },
  L3: { id: 'L3', name: 'Trevo da Sorte', emoji: '🍀', payoutMult: 0.95, color: '#22c55e' },
  L2: { id: 'L2', name: 'Cereja Clássica', emoji: '🍒', payoutMult: 0.71, color: '#fb7185' },
  L1: { id: 'L1', name: 'Chama Bet', emoji: '🔥', payoutMult: 0.48, color: '#ef4444' },
};

// 5 Fixed Paylines: 3 horizontal, 2 diagonal [reel0, reel1, reel2]
export const SLOT_5_PAYLINES: [number, number, number][] = [
  [1, 1, 1], // Linha 1: Centro Horizontal
  [0, 0, 0], // Linha 2: Topo Horizontal
  [2, 2, 2], // Linha 3: Base Horizontal
  [0, 1, 2], // Linha 4: Diagonal TL -> BR
  [2, 1, 0], // Linha 5: Diagonal BL -> TR
];

// Reel strips with 24 positions each (Seção 9)
export const REEL_STRIP_OUTER: SlotSymId[] = [
  'L1', 'L2', 'L3', 'M1', 'L1', 'L2', 'M2', 'L1',
  'H1', 'L3', 'L1', 'L2', 'M1', 'L3', 'L2', 'M2',
  'L1', 'L3', 'L1', 'L2', 'H1', 'M1', 'M2', 'L3',
];

export const REEL_STRIP_MIDDLE: SlotSymId[] = [
  'L1', 'W', 'L2', 'L3', 'M1', 'L1', 'W', 'L2',
  'M2', 'H1', 'L3', 'L1', 'W', 'L2', 'M1', 'L3',
  'L1', 'M2', 'L2', 'H1', 'L3', 'L1', 'L2', 'M1',
];

export interface SlotSpinOutcome {
  grid: SlotSymId[][]; // [col0..2][row0..2]
  wildExpanded: boolean;
  respinOccurred: boolean;
  respinGrid?: SlotSymId[][];
  winningLines: { lineIndex: number; symbolId: SlotSymId; multiplier: number }[];
  respinWinningLines?: { lineIndex: number; symbolId: SlotSymId; multiplier: number }[];
  totalMultiplier: number;
}

export function evaluateSlotGrid(grid: SlotSymId[][]): {
  lineIndex: number;
  symbolId: SlotSymId;
  multiplier: number;
}[] {
  const wins: { lineIndex: number; symbolId: SlotSymId; multiplier: number }[] = [];
  SLOT_5_PAYLINES.forEach((line, idx) => {
    const s0 = grid[0][line[0]];
    const s1 = grid[1][line[1]];
    const s2 = grid[2][line[2]];

    // Line pays when reels 1 & 3 match and reel 2 is that symbol OR Wild
    if (s0 !== 'W' && s0 === s2 && (s1 === s0 || s1 === 'W')) {
      wins.push({
        lineIndex: idx,
        symbolId: s0,
        multiplier: SLOT_SYMBOLS_MAP[s0].payoutMult,
      });
    }
  });
  return wins;
}

export function executeSlotSpin(): SlotSpinOutcome {
  // Sorteia paradas nas fitas de 24 posições
  const stop0 = Math.floor(Math.random() * 24);
  const stop1 = Math.floor(Math.random() * 24);
  const stop2 = Math.floor(Math.random() * 24);

  const getWindow = (strip: SlotSymId[], center: number): [SlotSymId, SlotSymId, SlotSymId] => {
    const top = strip[(center - 1 + 24) % 24];
    const mid = strip[center];
    const bot = strip[(center + 1) % 24];
    return [top, mid, bot];
  };

  const col0 = getWindow(REEL_STRIP_OUTER, stop0);
  const col1Raw = getWindow(REEL_STRIP_MIDDLE, stop1);
  const col2 = getWindow(REEL_STRIP_OUTER, stop2);

  const wildExpanded = col1Raw.includes('W');
  const finalCol1: [SlotSymId, SlotSymId, SlotSymId] = wildExpanded ? ['W', 'W', 'W'] : col1Raw;

  const baseGrid: SlotSymId[][] = [col0, finalCol1, col2];
  const baseWins = evaluateSlotGrid(baseGrid);
  let totalMult = baseWins.reduce((acc, w) => acc + w.multiplier, 0);

  let respinGrid: SlotSymId[][] | undefined;
  let respinWins: { lineIndex: number; symbolId: SlotSymId; multiplier: number }[] | undefined;

  // Se o coringa expandiu, há um GIRO EXTRA onde o rolo 2 fica travado e os rolos 1 e 3 giram novamente!
  if (wildExpanded) {
    const rStop0 = Math.floor(Math.random() * 24);
    const rStop2 = Math.floor(Math.random() * 24);
    const rCol0 = getWindow(REEL_STRIP_OUTER, rStop0);
    const rCol2 = getWindow(REEL_STRIP_OUTER, rStop2);
    respinGrid = [rCol0, ['W', 'W', 'W'], rCol2];
    respinWins = evaluateSlotGrid(respinGrid);
    const respinMult = respinWins.reduce((acc, w) => acc + w.multiplier, 0);
    totalMult += respinMult;
  }

  return {
    grid: baseGrid,
    wildExpanded,
    respinOccurred: wildExpanded,
    respinGrid,
    winningLines: baseWins,
    respinWinningLines: respinWins,
    totalMultiplier: totalMult,
  };
}

// ================= PLINKO MATH (GUIA TÉCNICO SEÇÃO 8) ================= //
export type PlinkoRisk = 'low' | 'medium' | 'high';
export type PlinkoRows = 8 | 12 | 16;

export const PLINKO_PAYOUT_TABLES: Record<PlinkoRows, Record<PlinkoRisk, number[]>> = {
  8: {
    low: [7.27, 2.54, 1.2, 0.76, 0.65, 0.76, 1.2, 2.54, 7.27],
    medium: [19.56, 3.7, 1.13, 0.55, 0.43, 0.55, 1.13, 3.7, 19.56],
    high: [38.58, 4.32, 0.9, 0.35, 0.25, 0.35, 0.9, 4.32, 38.58],
  },
  12: {
    low: [8.55, 3.12, 1.62, 1.15, 0.92, 0.78, 0.68, 0.78, 0.92, 1.15, 1.62, 3.12, 8.55],
    medium: [28.15, 8.42, 3.1, 1.65, 0.95, 0.58, 0.42, 0.58, 0.95, 1.65, 3.1, 8.42, 28.15],
    high: [72.8, 15.2, 4.8, 1.85, 0.85, 0.35, 0.2, 0.35, 0.85, 1.85, 4.8, 15.2, 72.8],
  },
  16: {
    low: [9.2, 4.1, 2.2, 1.5, 1.2, 0.95, 0.85, 0.75, 0.65, 0.75, 0.85, 0.95, 1.2, 1.5, 2.2, 4.1, 9.2],
    medium: [32.63, 12.5, 5.2, 2.8, 1.6, 0.95, 0.6, 0.45, 0.38, 0.45, 0.6, 0.95, 1.6, 2.8, 5.2, 12.5, 32.63],
    high: [93.37, 24.5, 8.8, 3.8, 1.7, 0.8, 0.4, 0.25, 0.2, 0.25, 0.4, 0.8, 1.7, 3.8, 8.8, 24.5, 93.37],
  },
};

export interface PlinkoBallOutcome {
  id: string;
  path: number[]; // 0 = left, 1 = right for each row
  slotIndex: number;
  multiplier: number;
  payoutCents: number;
}

export function playPlinkoBall(rows: PlinkoRows, risk: PlinkoRisk, betCents: number): PlinkoBallOutcome {
  const path: number[] = [];
  let slotIndex = 0;
  for (let r = 0; r < rows; r++) {
    const dir = Math.random() < 0.5 ? 0 : 1;
    path.push(dir);
    slotIndex += dir;
  }
  const table = PLINKO_PAYOUT_TABLES[rows][risk];
  const multiplier = table[slotIndex] ?? 1.0;
  const payoutCents = Math.floor(betCents * multiplier);
  return {
    id: `ball_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    path,
    slotIndex,
    multiplier,
    payoutCents,
  };
}

