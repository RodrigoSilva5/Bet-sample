import crypto from 'node:crypto';
import {
  FLOOR_TARGET_RTP,
  INITIAL_TARGET_RTP,
  resolveDynamicRtpPolicy,
  type RtpDecayInput,
  VOLATILITY_PROFILE,
} from './rtpPolicy.ts';

// Baseline RTP constants (Dia 1 = 96%, piso Dia 7 / multi-depósito = 40%)
export const TARGET_RTP = INITIAL_TARGET_RTP;
export const POST_FIRST_DEPOSIT_RTP = 0.75;
export const MIN_DECAY_RTP = FLOOR_TARGET_RTP;

// Trava de 7 giros secos (boost após 5 derrotas, garantia máxima na 7ª derrota)
export const DRY_SPELL_BOOST_AFTER = 5;
export const DRY_SPELL_HARD_CAP = 7;

export type FortuneTigerSymbolId =
  | 'ORANGE'
  | 'FIRECRACKER'
  | 'ENVELOPE'
  | 'POUCH'
  | 'RUYI'
  | 'INGOT'
  | 'WILD'
  | 'MYSTERY_CARD'
  | 'BLANK';

export type Matrix3x3 = [
  [FortuneTigerSymbolId, FortuneTigerSymbolId, FortuneTigerSymbolId],
  [FortuneTigerSymbolId, FortuneTigerSymbolId, FortuneTigerSymbolId],
  [FortuneTigerSymbolId, FortuneTigerSymbolId, FortuneTigerSymbolId],
];

export type WinTier =
  | 'NONE'
  | 'LDW'
  | 'NORMAL'
  | 'BIG_WIN'
  | 'MEGA_WIN'
  | 'FULL_SCREEN';

export type WinTierLabel =
  | 'NONE'
  | 'LOW_WIN'
  | 'NORMAL'
  | 'BIG_WIN'
  | 'MEGA_WIN'
  | 'FULL_SCREEN';

export interface WinningLineResult {
  lineIndex: number; // 0..4
  line_id: number; // 1..5
  symbol: FortuneTigerSymbolId;
  multiplier: number; // Bet multiplier on this line (e.g. 0.4x, 0.8x, 1.5x..50x)
  winCents: number;
  amount: number; // BRL float
  cells: [number, number][]; // [col, row][]
}

export interface TigreDaSorteStep {
  matrix: Matrix3x3;
  lockedMask: boolean[][]; // [col][row]
  newlyLockedCells: [number, number][];
}

export interface MysteryRevealInfo {
  triggered: boolean;
  cells: [number, number][];
  revealedSymbol: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK'> | null;
  globalMultiplier: number; // 1 or 10
}

export interface FortuneTigerSpinResult {
  status: number;
  body: Record<string, unknown>;
}

/**
 * Tabela de multiplicadores por linha em relação ao valor apostado:
 * - Baixo pagamento: 0.4x a 0.8x (suprimidos na alta variância para concentrar em 15x-50x)
 * - Médios / Altos: 1.5x a 50x por linha
 * - Carta Misteriosa / Tela Cheia: 10x multiplicador global (Laranja 20x, Fogos 40x)
 */
export const SYMBOL_LINE_MULTIPLIERS: Record<
  Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK'>,
  number
> = {
  ORANGE: 0.4,
  FIRECRACKER: 0.8,
  ENVELOPE: 1.5,
  POUCH: 2.5,
  RUYI: 5.0,
  INGOT: 20.0,
  WILD: 50.0,
};

// 5 fixed paylines [rowForCol0, rowForCol1, rowForCol2]
export const PAYLINES: [number, number, number][] = [
  [1, 1, 1], // Line 1: Center horizontal
  [0, 0, 0], // Line 2: Top horizontal
  [2, 2, 2], // Line 3: Bottom horizontal
  [0, 1, 2], // Line 4: Diagonal top-left -> bottom-right
  [2, 1, 0], // Line 5: Diagonal bottom-left -> top-right
];

// Fita virtual de Alta Variância: símbolos distribuídos para gerar longas sequências sem prêmio
// intercaladas com picos de 15x a 50x (Lingote 20x, Tigre Wild 50x, Ruyi multi-linha, Carta 10x)
const BASE_REEL_WEIGHTS: { id: Exclude<FortuneTigerSymbolId, 'BLANK'>; weight: number }[] = [
  { id: 'ORANGE', weight: 270 },
  { id: 'FIRECRACKER', weight: 235 },
  { id: 'ENVELOPE', weight: 175 },
  { id: 'POUCH', weight: 140 },
  { id: 'RUYI', weight: 105 },
  { id: 'INGOT', weight: 35 },
  { id: 'WILD', weight: 18 },
  { id: 'MYSTERY_CARD', weight: 22 },
];
const BASE_TOTAL_WEIGHT = BASE_REEL_WEIGHTS.reduce((acc, item) => acc + item.weight, 0);

const MYSTERY_FULL10_POOL: {
  id: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK'>;
  weight: number;
}[] = [
  { id: 'ORANGE', weight: 65 }, // 0.4x * 5 * 10 = 20x
  { id: 'FIRECRACKER', weight: 35 }, // 0.8x * 5 * 10 = 40x
];
const MYSTERY_FULL10_TOTAL = MYSTERY_FULL10_POOL.reduce((acc, item) => acc + item.weight, 0);

const MYSTERY_SINGLE_POOL: {
  id: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK'>;
  weight: number;
}[] = [
  { id: 'ORANGE', weight: 28 },
  { id: 'FIRECRACKER', weight: 24 },
  { id: 'ENVELOPE', weight: 16 },
  { id: 'POUCH', weight: 12 },
  { id: 'RUYI', weight: 10 },
  { id: 'INGOT', weight: 7 },
  { id: 'WILD', weight: 3 },
];
const MYSTERY_SINGLE_TOTAL = MYSTERY_SINGLE_POOL.reduce((acc, item) => acc + item.weight, 0);

// Pool do recurso Tigre da Sorte calibrado para picos de 15x a 50x
const RESPIN_TARGET_POOL: {
  id: Exclude<FortuneTigerSymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'>;
  weight: number;
}[] = [
  { id: 'ORANGE', weight: 35 }, // Tela cheia 10x = 20x
  { id: 'FIRECRACKER', weight: 30 }, // Tela cheia 10x = 40x
  { id: 'RUYI', weight: 20 }, // 3-5 linhas = 15x-25x
  { id: 'INGOT', weight: 15 }, // 1-2 linhas = 20x-40x
];
const RESPIN_TARGET_WEIGHT = RESPIN_TARGET_POOL.reduce((acc, item) => acc + item.weight, 0);

// Sem supressão de prêmios baixos para maximizar tempo de sessão (~70% secos, 1 prêmio a cada ~3 giros)
const SMALL_WIN_SUPPRESS_PCT = 0;

// Constantes calibradas empiricamente para a matriz de alta variância moderada
const CALIBRATED_BASE_RTP = 0.3700;
const CALIBRATED_FEATURE_RTP = 15.0800;

export function resolveTargetRtp(input: boolean | RtpDecayInput = false): number {
  if (typeof input === 'boolean') {
    return resolveDynamicRtpPolicy({ hasFirstDeposit: input }).targetRtp;
  }
  return resolveDynamicRtpPolicy(input).targetRtp;
}

export function getFeatureTriggerProbability(targetRtp = TARGET_RTP): number {
  const clampedTarget = Math.max(CALIBRATED_BASE_RTP, Math.min(0.99, targetRtp));
  const raw =
    (clampedTarget - CALIBRATED_BASE_RTP) /
    Math.max(0.01, CALIBRATED_FEATURE_RTP - CALIBRATED_BASE_RTP);
  return Math.max(0, Math.min(0.45, raw));
}

const activeUserSpinLocks = new Set<string>();
const serverUserConsecutiveLosses = new Map<string, number>();

export type RandomIntFn = (minInclusive: number, maxExclusive: number) => number;

function defaultCryptoRandomInt(minInclusive: number, maxExclusive: number): number {
  return crypto.randomInt(minInclusive, maxExclusive);
}

function roundBrl(cents: number): number {
  return Math.round(cents) / 100;
}

function pickFromWeights<T extends string>(
  table: { id: T; weight: number }[],
  totalWeight: number,
  randInt: RandomIntFn
): T {
  let roll = randInt(0, totalWeight);
  for (let i = 0; i < table.length; i++) {
    const item = table[i];
    if (item.weight <= 0) continue;
    if (roll < item.weight) return item.id;
    roll -= item.weight;
  }
  return table[0].id;
}

function generateMatrixFromWeights(
  table: { id: Exclude<FortuneTigerSymbolId, 'BLANK'>; weight: number }[],
  totalWeight: number,
  randInt: RandomIntFn
): Matrix3x3 {
  return [
    [
      pickFromWeights(table, totalWeight, randInt),
      pickFromWeights(table, totalWeight, randInt),
      pickFromWeights(table, totalWeight, randInt),
    ],
    [
      pickFromWeights(table, totalWeight, randInt),
      pickFromWeights(table, totalWeight, randInt),
      pickFromWeights(table, totalWeight, randInt),
    ],
    [
      pickFromWeights(table, totalWeight, randInt),
      pickFromWeights(table, totalWeight, randInt),
      pickFromWeights(table, totalWeight, randInt),
    ],
  ];
}

function cloneMatrix(m: Matrix3x3): Matrix3x3 {
  return [
    [m[0][0], m[0][1], m[0][2]],
    [m[1][0], m[1][1], m[1][2]],
    [m[2][0], m[2][1], m[2][2]],
  ];
}

function breakWinningLinesOnMiddleColumn(matrix: Matrix3x3): void {
  const candidates: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK' | 'WILD'>[] = [
    'ORANGE',
    'FIRECRACKER',
    'ENVELOPE',
    'POUCH',
    'RUYI',
    'INGOT',
  ];
  for (let r = 0; r < 3; r++) {
    const forbidden = new Set<FortuneTigerSymbolId>([
      matrix[0][0],
      matrix[0][1],
      matrix[0][2],
      matrix[2][0],
      matrix[2][1],
      matrix[2][2],
    ]);
    const safe = candidates.find((sym) => !forbidden.has(sym));
    if (safe) {
      matrix[1][r] = safe;
    } else {
      for (const sym of candidates) {
        if (sym !== matrix[0][r] && sym !== matrix[2][r]) {
          matrix[1][r] = sym;
          break;
        }
      }
    }
  }
}

const RESCUE_SYMBOLS: {
  id: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK' | 'WILD'>;
  weight: number;
}[] = [
  { id: 'ORANGE', weight: 60 },
  { id: 'FIRECRACKER', weight: 30 },
  { id: 'ENVELOPE', weight: 10 },
];
const RESCUE_TOTAL_WEIGHT = 100;

function applyDrySpellRescueWin(matrix: Matrix3x3, randInt: RandomIntFn): void {
  const winRow = randInt(0, 3);
  const sym = pickFromWeights(RESCUE_SYMBOLS, RESCUE_TOTAL_WEIGHT, randInt);
  const fillers: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK' | 'WILD'>[] = [
    'POUCH',
    'RUYI',
    'INGOT',
  ];
  for (let r = 0; r < 3; r++) {
    if (r === winRow) {
      matrix[0][r] = sym;
      matrix[1][r] = sym;
      matrix[2][r] = sym;
    } else {
      matrix[0][r] = fillers[0];
      matrix[1][r] = fillers[1];
      matrix[2][r] = fillers[2];
    }
  }
}

function resolveMysteryCards(
  initialMatrix: Matrix3x3,
  randInt: RandomIntFn
): {
  resolvedMatrix: Matrix3x3;
  mysteryReveal: MysteryRevealInfo;
} {
  let mysteryCells: [number, number][] | null = null;
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      if (initialMatrix[c][r] === 'MYSTERY_CARD') {
        if (!mysteryCells) mysteryCells = [];
        mysteryCells.push([c, r]);
      }
    }
  }

  if (!mysteryCells) {
    return {
      resolvedMatrix: initialMatrix,
      mysteryReveal: {
        triggered: false,
        cells: [],
        revealedSymbol: null,
        globalMultiplier: 1,
      },
    };
  }

  const triggers10x = mysteryCells.length >= 2 && randInt(0, 100) < 12;
  const revealedSymbol = triggers10x
    ? pickFromWeights(MYSTERY_FULL10_POOL, MYSTERY_FULL10_TOTAL, randInt)
    : pickFromWeights(MYSTERY_SINGLE_POOL, MYSTERY_SINGLE_TOTAL, randInt);
  const resolved = cloneMatrix(initialMatrix);

  if (triggers10x) {
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        resolved[c][r] = revealedSymbol;
      }
    }
  } else {
    for (let i = 0; i < mysteryCells.length; i++) {
      const [c, r] = mysteryCells[i];
      resolved[c][r] = revealedSymbol;
    }
  }

  return {
    resolvedMatrix: resolved,
    mysteryReveal: {
      triggered: true,
      cells: mysteryCells,
      revealedSymbol,
      globalMultiplier: triggers10x ? 10 : 1,
    },
  };
}

export function evaluatePaylinesFast(
  matrix: Matrix3x3,
  betCents: number
): { totalWinCents: number; isFullScreenWin: boolean; winCount: number } {
  let rawTotalWinCents = 0;
  let winCount = 0;

  for (let lineIndex = 0; lineIndex < 5; lineIndex++) {
    const line = PAYLINES[lineIndex];
    const s0 = matrix[0][line[0]];
    const s1 = matrix[1][line[1]];
    const s2 = matrix[2][line[2]];

    if (
      s0 === 'BLANK' ||
      s1 === 'BLANK' ||
      s2 === 'BLANK' ||
      s0 === 'MYSTERY_CARD' ||
      s1 === 'MYSTERY_CARD' ||
      s2 === 'MYSTERY_CARD'
    ) {
      continue;
    }

    let matched: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK'> | null = null;
    if (s0 !== 'WILD') matched = s0;
    else if (s1 !== 'WILD') matched = s1;
    else if (s2 !== 'WILD') matched = s2;
    else matched = 'WILD';

    if (
      (s0 === matched || s0 === 'WILD') &&
      (s1 === matched || s1 === 'WILD') &&
      (s2 === matched || s2 === 'WILD')
    ) {
      winCount++;
      rawTotalWinCents += Math.round(betCents * SYMBOL_LINE_MULTIPLIERS[matched]);
    }
  }

  let isFullScreenWin = false;
  if (winCount === 5) {
    let firstNonWild: FortuneTigerSymbolId | null = null;
    let validFull = true;
    for (let c = 0; c < 3 && validFull; c++) {
      for (let r = 0; r < 3; r++) {
        const sym = matrix[c][r];
        if (sym === 'BLANK' || sym === 'MYSTERY_CARD') {
          validFull = false;
          break;
        }
        if (sym !== 'WILD') {
          if (firstNonWild === null) firstNonWild = sym;
          else if (firstNonWild !== sym) {
            validFull = false;
            break;
          }
        }
      }
    }
    isFullScreenWin = validFull;
  }

  return {
    totalWinCents: isFullScreenWin ? rawTotalWinCents * 10 : rawTotalWinCents,
    isFullScreenWin,
    winCount,
  };
}

export function evaluatePaylines(
  matrix: Matrix3x3,
  betCents: number
): {
  winningLines: WinningLineResult[];
  baseMultiplier: number;
  isFullScreenWin: boolean;
  finalMultiplier: number;
  totalWinCents: number;
} {
  const winningLines: WinningLineResult[] = [];
  let baseMultiplier = 0;

  for (let lineIndex = 0; lineIndex < 5; lineIndex++) {
    const line = PAYLINES[lineIndex];
    const s0 = matrix[0][line[0]];
    const s1 = matrix[1][line[1]];
    const s2 = matrix[2][line[2]];

    if (
      s0 === 'BLANK' ||
      s1 === 'BLANK' ||
      s2 === 'BLANK' ||
      s0 === 'MYSTERY_CARD' ||
      s1 === 'MYSTERY_CARD' ||
      s2 === 'MYSTERY_CARD'
    ) {
      continue;
    }

    let matched: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK'> | null = null;
    if (s0 !== 'WILD') matched = s0;
    else if (s1 !== 'WILD') matched = s1;
    else if (s2 !== 'WILD') matched = s2;
    else matched = 'WILD';

    if (
      (s0 === matched || s0 === 'WILD') &&
      (s1 === matched || s1 === 'WILD') &&
      (s2 === matched || s2 === 'WILD')
    ) {
      const mult = SYMBOL_LINE_MULTIPLIERS[matched];
      baseMultiplier = Math.round((baseMultiplier + mult) * 100) / 100;
      const lineWinCents = Math.round(betCents * mult);
      winningLines.push({
        lineIndex,
        line_id: lineIndex + 1,
        symbol: matched,
        multiplier: mult,
        winCents: lineWinCents,
        amount: roundBrl(lineWinCents),
        cells: [
          [0, line[0]],
          [1, line[1]],
          [2, line[2]],
        ],
      });
    }
  }

  const fast = evaluatePaylinesFast(matrix, betCents);
  const finalMultiplier = fast.isFullScreenWin
    ? Math.round(baseMultiplier * 10 * 100) / 100
    : baseMultiplier;

  return {
    winningLines,
    baseMultiplier,
    isFullScreenWin: fast.isFullScreenWin,
    finalMultiplier,
    totalWinCents: fast.totalWinCents,
  };
}

function generateTigreDaSorteFeature(
  randInt: RandomIntFn,
  collectSteps = true
): {
  targetSymbol: Exclude<FortuneTigerSymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'>;
  steps: TigreDaSorteStep[];
  initialMatrix: Matrix3x3;
  finalMatrix: Matrix3x3;
} {
  const targetSymbol = pickFromWeights(RESPIN_TARGET_POOL, RESPIN_TARGET_WEIGHT, randInt);
  const maxCells = targetSymbol === 'INGOT' ? 6 : targetSymbol === 'RUYI' ? 8 : 9;
  const lockedMask: boolean[][] = [
    [false, false, false],
    [false, false, false],
    [false, false, false],
  ];

  const matrix: Matrix3x3 = [
    ['BLANK', 'BLANK', 'BLANK'],
    ['BLANK', 'BLANK', 'BLANK'],
    ['BLANK', 'BLANK', 'BLANK'],
  ];
  const initialLockedCells: [number, number][] = [];
  let lockedCount = 0;

  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      if (lockedCount >= maxCells) continue;
      if (randInt(0, 100) < 30) {
        matrix[c][r] = targetSymbol;
        lockedMask[c][r] = true;
        lockedCount++;
        if (collectSteps) initialLockedCells.push([c, r]);
      }
    }
  }

  while (lockedCount < 3) {
    const rc = randInt(0, 3);
    const rr = randInt(0, 3);
    if (!lockedMask[rc][rr]) {
      matrix[rc][rr] = targetSymbol;
      lockedMask[rc][rr] = true;
      lockedCount++;
      if (collectSteps) initialLockedCells.push([rc, rr]);
    }
  }

  const initialMatrix = collectSteps ? cloneMatrix(matrix) : matrix;
  const steps: TigreDaSorteStep[] = collectSteps
    ? [
        {
          matrix: cloneMatrix(matrix),
          lockedMask: lockedMask.map((col) => [...col]),
          newlyLockedCells: initialLockedCells,
        },
      ]
    : [];

  const stepLockProb =
    targetSymbol === 'ORANGE' || targetSymbol === 'FIRECRACKER'
      ? 52
      : targetSymbol === 'RUYI'
        ? 35
        : 22;

  for (let stepIdx = 0; stepIdx < 4; stepIdx++) {
    let addedCount = 0;
    const newlyLockedCells: [number, number][] = [];
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        if (lockedMask[c][r]) continue;
        if (lockedCount < maxCells && randInt(0, 100) < stepLockProb) {
          matrix[c][r] = targetSymbol;
          lockedMask[c][r] = true;
          lockedCount++;
          addedCount++;
          if (collectSteps) newlyLockedCells.push([c, r]);
        } else {
          matrix[c][r] = 'BLANK';
        }
      }
    }

    if (collectSteps) {
      steps.push({
        matrix: cloneMatrix(matrix),
        lockedMask: lockedMask.map((col) => [...col]),
        newlyLockedCells,
      });
    }

    if (lockedCount >= maxCells || addedCount === 0) {
      break;
    }
  }

  return {
    targetSymbol,
    steps,
    initialMatrix,
    finalMatrix: collectSteps ? cloneMatrix(matrix) : matrix,
  };
}

export function classifyWinTier(
  totalWinCents: number,
  betCents: number,
  isFullScreenWin: boolean
): {
  winTier: WinTier;
  tierLabel: WinTierLabel;
  isWinAnimation: boolean;
} {
  if (totalWinCents <= 0) {
    return { winTier: 'NONE', tierLabel: 'NONE', isWinAnimation: false };
  }
  if (totalWinCents < betCents) {
    return { winTier: 'LDW', tierLabel: 'LOW_WIN', isWinAnimation: true };
  }
  if (isFullScreenWin) {
    return { winTier: 'FULL_SCREEN', tierLabel: 'FULL_SCREEN', isWinAnimation: true };
  }
  const ratio = betCents > 0 ? totalWinCents / betCents : 0;
  if (ratio >= 25) {
    return { winTier: 'MEGA_WIN', tierLabel: 'MEGA_WIN', isWinAnimation: true };
  }
  if (ratio >= 6) {
    return { winTier: 'BIG_WIN', tierLabel: 'BIG_WIN', isWinAnimation: true };
  }
  return { winTier: 'NORMAL', tierLabel: 'NORMAL', isWinAnimation: true };
}

export interface FastSpinSummary {
  totalWinCents: number;
  isFullScreenWin: boolean;
  winTier: WinTier;
  mysteryTriggered: boolean;
  nextConsecutiveLosses: number;
}

export function executeFastSlotSpin(params: {
  betCents: number;
  consecutiveLosses: number;
  randInt: RandomIntFn;
  targetRtp?: number;
  forceMode?: 'normal' | 'feature';
}): FastSpinSummary {
  const { betCents, consecutiveLosses, randInt } = params;
  const triggerFeature =
    params.forceMode === 'feature'
      ? true
      : params.forceMode === 'normal'
        ? false
        : randInt(0, 10000) < Math.round(getFeatureTriggerProbability(params.targetRtp) * 10000);

  let matrix: Matrix3x3;
  let mysteryTriggered = false;

  if (triggerFeature) {
    matrix = generateTigreDaSorteFeature(randInt, false).finalMatrix;
  } else {
    matrix = generateMatrixFromWeights(BASE_REEL_WEIGHTS, BASE_TOTAL_WEIGHT, randInt);
    const mystery = resolveMysteryCards(matrix, randInt);
    matrix = mystery.resolvedMatrix;
    mysteryTriggered = mystery.mysteryReveal.triggered;
  }

  let evalFast = evaluatePaylinesFast(matrix, betCents);

  // Supressão moderada de prêmios <15x apenas antes do limiar de boost (5 derrotas)
  if (
    !triggerFeature &&
    consecutiveLosses < DRY_SPELL_BOOST_AFTER &&
    evalFast.totalWinCents > 0 &&
    evalFast.totalWinCents < betCents * 15
  ) {
    if (randInt(0, 100) < SMALL_WIN_SUPPRESS_PCT) {
      breakWinningLinesOnMiddleColumn(matrix);
      evalFast = evaluatePaylinesFast(matrix, betCents);
    }
  }

  if (
    params.targetRtp !== undefined &&
    params.targetRtp < CALIBRATED_BASE_RTP &&
    evalFast.totalWinCents > 0
  ) {
    const keepRatio = Math.max(0, Math.round((params.targetRtp / CALIBRATED_BASE_RTP) * 10000));
    if (randInt(0, 10000) >= keepRatio) {
      breakWinningLinesOnMiddleColumn(matrix);
      evalFast = evaluatePaylinesFast(matrix, betCents);
    }
  }

  // Trava máxima de 7 giros secos: garante prêmio leve de respiro para manter sessão ativa
  if (consecutiveLosses >= DRY_SPELL_HARD_CAP && evalFast.totalWinCents === 0) {
    applyDrySpellRescueWin(matrix, randInt);
    evalFast = evaluatePaylinesFast(matrix, betCents);
  }

  const { winTier } = classifyWinTier(
    evalFast.totalWinCents,
    betCents,
    evalFast.isFullScreenWin
  );

  return {
    totalWinCents: evalFast.totalWinCents,
    isFullScreenWin: evalFast.isFullScreenWin,
    winTier,
    mysteryTriggered,
    nextConsecutiveLosses: evalFast.totalWinCents === 0 ? consecutiveLosses + 1 : 0,
  };
}

export interface PureSpinCoreResult {
  initialMatrix: Matrix3x3;
  finalMatrix: Matrix3x3;
  tigreDaSorte: {
    triggered: boolean;
    targetSymbol: Exclude<FortuneTigerSymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> | null;
    steps: TigreDaSorteStep[];
  };
  mysteryReveal: MysteryRevealInfo;
  winningLines: WinningLineResult[];
  baseMultiplier: number;
  finalMultiplier: number;
  isFullScreenWin: boolean;
  totalWinCents: number;
  winTier: WinTier;
  tierLabel: WinTierLabel;
  isWinAnimation: boolean;
  drySpellBoostApplied: boolean;
  nextConsecutiveLosses: number;
}

export function executePureSlotSpin(params: {
  betCents: number;
  consecutiveLosses: number;
  randInt?: RandomIntFn;
  targetRtp?: number;
}): PureSpinCoreResult {
  const randInt = params.randInt || defaultCryptoRandomInt;
  const featureProbScaled = Math.round(getFeatureTriggerProbability(params.targetRtp) * 10000);
  const triggerFeature = randInt(0, 10000) < featureProbScaled;

  let initialMatrix = generateMatrixFromWeights(BASE_REEL_WEIGHTS, BASE_TOTAL_WEIGHT, randInt);
  let finalMatrix = cloneMatrix(initialMatrix);

  let tigreDaSorte: PureSpinCoreResult['tigreDaSorte'] = {
    triggered: false,
    targetSymbol: null,
    steps: [],
  };
  let mysteryReveal: MysteryRevealInfo = {
    triggered: false,
    cells: [],
    revealedSymbol: null,
    globalMultiplier: 1,
  };

  if (triggerFeature) {
    const feature = generateTigreDaSorteFeature(randInt, true);
    finalMatrix = feature.finalMatrix;
    tigreDaSorte = {
      triggered: true,
      targetSymbol: feature.targetSymbol,
      steps: feature.steps,
    };
    initialMatrix = feature.initialMatrix;
  } else {
    const mystery = resolveMysteryCards(initialMatrix, randInt);
    finalMatrix = mystery.resolvedMatrix;
    mysteryReveal = mystery.mysteryReveal;
  }

  let evalResult = evaluatePaylines(finalMatrix, params.betCents);

  // Supressão moderada de prêmios <15x apenas antes do limiar de boost (5 derrotas)
  if (
    !triggerFeature &&
    params.consecutiveLosses < DRY_SPELL_BOOST_AFTER &&
    evalResult.totalWinCents > 0 &&
    evalResult.totalWinCents < params.betCents * 15
  ) {
    if (randInt(0, 100) < SMALL_WIN_SUPPRESS_PCT) {
      breakWinningLinesOnMiddleColumn(finalMatrix);
      if (!mysteryReveal.triggered) {
        initialMatrix = cloneMatrix(finalMatrix);
      }
      evalResult = evaluatePaylines(finalMatrix, params.betCents);
    }
  }

  if (
    params.targetRtp !== undefined &&
    params.targetRtp < CALIBRATED_BASE_RTP &&
    evalResult.totalWinCents > 0 &&
    !triggerFeature
  ) {
    const keepRatio = Math.max(0, Math.round((params.targetRtp / CALIBRATED_BASE_RTP) * 10000));
    if (randInt(0, 10000) >= keepRatio) {
      breakWinningLinesOnMiddleColumn(finalMatrix);
      if (!mysteryReveal.triggered) {
        initialMatrix = cloneMatrix(finalMatrix);
      }
      evalResult = evaluatePaylines(finalMatrix, params.betCents);
    }
  }

  let drySpellBoostApplied = false;
  if (params.consecutiveLosses >= DRY_SPELL_HARD_CAP && evalResult.totalWinCents === 0) {
    applyDrySpellRescueWin(finalMatrix, randInt);
    if (tigreDaSorte.triggered) {
      tigreDaSorte = { triggered: false, targetSymbol: null, steps: [] };
      initialMatrix = cloneMatrix(finalMatrix);
    } else if (!mysteryReveal.triggered) {
      initialMatrix = cloneMatrix(finalMatrix);
    }
    evalResult = evaluatePaylines(finalMatrix, params.betCents);
    drySpellBoostApplied = evalResult.totalWinCents > 0;
  }

  const { winTier, tierLabel, isWinAnimation } = classifyWinTier(
    evalResult.totalWinCents,
    params.betCents,
    evalResult.isFullScreenWin
  );

  const nextConsecutiveLosses =
    evalResult.totalWinCents === 0 ? params.consecutiveLosses + 1 : 0;

  return {
    initialMatrix,
    finalMatrix,
    tigreDaSorte,
    mysteryReveal,
    winningLines: evalResult.winningLines,
    baseMultiplier: evalResult.baseMultiplier,
    finalMultiplier: evalResult.finalMultiplier,
    isFullScreenWin: evalResult.isFullScreenWin,
    totalWinCents: evalResult.totalWinCents,
    winTier,
    tierLabel,
    isWinAnimation,
    drySpellBoostApplied,
    nextConsecutiveLosses,
  };
}

export function handleFortuneTigerSpin(input: {
  betCents?: unknown;
  availableBalanceCents?: unknown;
  withdrawableBalanceCents?: unknown;
  lockedBalanceCents?: unknown;
  userId?: unknown;
  consecutiveLosses?: unknown;
  sessionNetCents?: unknown;
  spinVelocity?: unknown;
  rolloverTargetCents?: unknown;
  rolloverCurrentCents?: unknown;
  hasFirstDeposit?: unknown;
  daysElapsed?: unknown;
  depositCount?: unknown;
}): FortuneTigerSpinResult {
  const parsedBet = Number(input.betCents);
  const parsedAvailable = Number(input.availableBalanceCents);
  const userId =
    typeof input.userId === 'string' && input.userId.trim().length > 0
      ? input.userId.trim().slice(0, 64)
      : 'usr_guest';

  if (!Number.isSafeInteger(parsedBet) || parsedBet < 100 || parsedBet > 100000) {
    return {
      status: 400,
      body: {
        success: false,
        error: 'Valor de aposta inválido. Escolha entre R$ 1,00 e R$ 1.000,00.',
      },
    };
  }

  if (!Number.isSafeInteger(parsedAvailable) || parsedAvailable < parsedBet) {
    return {
      status: 400,
      body: {
        success: false,
        errorCode: 'INSUFFICIENT_BALANCE',
        error: 'Saldo insuficiente para realizar este giro.',
      },
    };
  }

  if (activeUserSpinLocks.has(userId)) {
    return {
      status: 429,
      body: {
        success: false,
        errorCode: 'SPIN_LOCKED',
        error: 'Giro anterior ainda em processamento para esta carteira.',
      },
    };
  }

  activeUserSpinLocks.add(userId);
  try {
    const incomingConsecutive = Number(input.consecutiveLosses);
    const prevConsecutiveLosses =
      Number.isFinite(incomingConsecutive) && incomingConsecutive >= 0
        ? Math.floor(incomingConsecutive)
        : serverUserConsecutiveLosses.get(userId) || 0;

    const rtpPolicy = resolveDynamicRtpPolicy({
      userId,
      hasFirstDeposit: input.hasFirstDeposit,
      daysElapsed: input.daysElapsed,
      depositCount: input.depositCount,
    });
    const activeTargetRtp = rtpPolicy.targetRtp;

    const core = executePureSlotSpin({
      betCents: parsedBet,
      consecutiveLosses: prevConsecutiveLosses,
      targetRtp: activeTargetRtp,
    });

    serverUserConsecutiveLosses.set(userId, core.nextConsecutiveLosses);

    const netDeltaCents = core.totalWinCents - parsedBet;
    const newBalanceCents = Math.max(0, parsedAvailable + netDeltaCents);

    const withdrawable = Number.isFinite(Number(input.withdrawableBalanceCents))
      ? Math.max(0, Math.round(Number(input.withdrawableBalanceCents)))
      : 0;
    const locked = Number.isFinite(Number(input.lockedBalanceCents))
      ? Math.max(0, Math.round(Number(input.lockedBalanceCents)))
      : newBalanceCents;

    const rolloverTargetCents = Number.isFinite(Number(input.rolloverTargetCents))
      ? Math.max(0, Math.round(Number(input.rolloverTargetCents)))
      : 0;
    const prevRolloverCurrentCents = Number.isFinite(Number(input.rolloverCurrentCents))
      ? Math.max(0, Math.round(Number(input.rolloverCurrentCents)))
      : 0;
    const rolloverCurrentCents =
      rolloverTargetCents > 0 ? prevRolloverCurrentCents + parsedBet : prevRolloverCurrentCents;
    const rolloverCompleted =
      rolloverTargetCents === 0 || rolloverCurrentCents >= rolloverTargetCents;
    const rolloverProgressPct =
      rolloverTargetCents > 0
        ? Math.min(100, Math.round((rolloverCurrentCents / rolloverTargetCents) * 10000) / 100)
        : 100;

    const prevSessionNet = Number.isFinite(Number(input.sessionNetCents))
      ? Math.round(Number(input.sessionNetCents))
      : 0;
    const sessionNetCents = prevSessionNet + netDeltaCents;
    const spinVelocity = Number.isFinite(Number(input.spinVelocity))
      ? Math.max(0, Math.round(Number(input.spinVelocity) * 10) / 10)
      : 0;

    const roundId = `rnd_${crypto.randomBytes(6).toString('hex')}`;
    const serverSeed = crypto.randomBytes(16).toString('hex');
    const seedHash = crypto.createHash('sha256').update(`${roundId}:${serverSeed}`).digest('hex');
    const timestamp = Date.now();

    return {
      status: 200,
      body: {
        success: true,
        spinId: roundId,
        betCents: parsedBet,
        initialMatrix: core.initialMatrix,
        tigreDaSorte: core.tigreDaSorte,
        mysteryReveal: core.mysteryReveal,
        finalMatrix: core.finalMatrix,
        winningLines: core.winningLines,
        isFullScreenWin: core.isFullScreenWin,
        baseMultiplier: core.baseMultiplier,
        finalMultiplier: core.finalMultiplier,
        totalWinCents: core.totalWinCents,
        netDeltaCents,
        newBalanceCents,

        round_id: roundId,
        user_id: userId,
        bet_amount: roundBrl(parsedBet),
        matrix: core.finalMatrix,
        payout: {
          total_win: roundBrl(core.totalWinCents),
          net_result: roundBrl(netDeltaCents),
          win_tier: core.winTier,
          tier_label: core.tierLabel,
          is_win_animation: core.isWinAnimation,
          winning_lines: core.winningLines.map((w) => ({
            line_id: w.line_id,
            symbol: w.symbol,
            multiplier: w.multiplier,
            amount: w.amount,
          })),
          mystery_reveal: core.mysteryReveal,
        },
        wallet_state: {
          balance: roundBrl(newBalanceCents),
          withdrawable_balance: roundBrl(withdrawable),
          locked_balance: roundBrl(locked),
          rollover_target: roundBrl(rolloverTargetCents),
          rollover_current: roundBrl(rolloverCurrentCents),
          rollover_progress_pct: rolloverProgressPct,
          rollover_completed: rolloverCompleted,
        },
        telemetry: {
          consecutive_losses: core.nextConsecutiveLosses,
          session_net_result: roundBrl(sessionNetCents),
          spin_velocity: spinVelocity,
          dry_spell_boost_applied: core.drySpellBoostApplied,
        },
        audit: {
          round_id: roundId,
          seed_hash: seedHash,
          target_rtp: activeTargetRtp,
          decay_stage: rtpPolicy.effectiveStage,
          days_elapsed: rtpPolicy.daysElapsed,
          deposit_count: rtpPolicy.depositCount,
          volatility_profile: VOLATILITY_PROFILE,
          post_first_deposit_active: rtpPolicy.hasFirstDeposit,
          timestamp,
        },
      },
    };
  } finally {
    activeUserSpinLocks.delete(userId);
  }
}
