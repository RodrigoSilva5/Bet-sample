import crypto from 'node:crypto';

// Linha única de configuração do RTP antes do 1º depósito (92%)
export const TARGET_RTP = 0.92;

// Linha única de configuração do RTP depois da pessoa fazer o primeiro depósito (85%)
export const POST_FIRST_DEPOSIT_RTP = 0.85;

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
 * - Baixo pagamento (ORANGE / FIRECRACKER): 0.4x a 0.8x -> 1 ou 2 linhas gera LDW (prêmio < aposta)
 * - Médios / Altos: 1.5x a 50x por linha
 * - Carta Misteriosa / Tela Cheia: até 10x multiplicador global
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

// Fita virtual padrão: frequência alta em símbolos baixos (LDW) e baixíssima na Carta Misteriosa
const BASE_REEL_WEIGHTS: { id: Exclude<FortuneTigerSymbolId, 'BLANK'>; weight: number }[] = [
  { id: 'ORANGE', weight: 400 },
  { id: 'FIRECRACKER', weight: 255 },
  { id: 'ENVELOPE', weight: 165 },
  { id: 'POUCH', weight: 100 },
  { id: 'RUYI', weight: 45 },
  { id: 'INGOT', weight: 15 },
  { id: 'WILD', weight: 12 },
  { id: 'MYSTERY_CARD', weight: 8 },
];
const BASE_TOTAL_WEIGHT = BASE_REEL_WEIGHTS.reduce((acc, item) => acc + item.weight, 0);

// Fita de retenção acionada após 4+ perdas consecutivas (Dry Spell Cap)
const DRY_SPELL_REEL_WEIGHTS: { id: Exclude<FortuneTigerSymbolId, 'BLANK'>; weight: number }[] = [
  { id: 'ORANGE', weight: 580 },
  { id: 'FIRECRACKER', weight: 240 },
  { id: 'ENVELOPE', weight: 90 },
  { id: 'POUCH', weight: 50 },
  { id: 'RUYI', weight: 22 },
  { id: 'INGOT', weight: 10 },
  { id: 'WILD', weight: 8 },
  { id: 'MYSTERY_CARD', weight: 0 },
];
const DRY_SPELL_TOTAL_WEIGHT = DRY_SPELL_REEL_WEIGHTS.reduce((acc, item) => acc + item.weight, 0);

const MYSTERY_REVEAL_POOL: {
  id: Exclude<FortuneTigerSymbolId, 'MYSTERY_CARD' | 'BLANK'>;
  weight: number;
}[] = [
  { id: 'ORANGE', weight: 32 },
  { id: 'FIRECRACKER', weight: 26 },
  { id: 'ENVELOPE', weight: 18 },
  { id: 'POUCH', weight: 12 },
  { id: 'RUYI', weight: 7 },
  { id: 'INGOT', weight: 3 },
  { id: 'WILD', weight: 2 },
];
const MYSTERY_REVEAL_TOTAL = MYSTERY_REVEAL_POOL.reduce((acc, item) => acc + item.weight, 0);

const RESPIN_TARGET_POOL: {
  id: Exclude<FortuneTigerSymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'>;
  weight: number;
}[] = [
  { id: 'ORANGE', weight: 50 },
  { id: 'FIRECRACKER', weight: 28 },
  { id: 'ENVELOPE', weight: 12 },
  { id: 'POUCH', weight: 6 },
  { id: 'RUYI', weight: 3 },
  { id: 'INGOT', weight: 1 },
];
const RESPIN_TARGET_WEIGHT = RESPIN_TARGET_POOL.reduce((acc, item) => acc + item.weight, 0);

// Constantes calibradas para derivar a taxa de gatilho diretamente do RTP alvo (pré e pós-depósito)
const CALIBRATED_BASE_RTP = 0.3890;
const CALIBRATED_FEATURE_RTP = 3.9244;

export function resolveTargetRtp(hasFirstDeposit = false): number {
  return hasFirstDeposit ? POST_FIRST_DEPOSIT_RTP : TARGET_RTP;
}

export function getFeatureTriggerProbability(targetRtp = TARGET_RTP): number {
  const clampedTarget = Math.max(CALIBRATED_BASE_RTP, Math.min(0.99, targetRtp));
  const raw =
    (clampedTarget - CALIBRATED_BASE_RTP) /
    Math.max(0.01, CALIBRATED_FEATURE_RTP - CALIBRATED_BASE_RTP);
  return Math.max(0, Math.min(0.45, raw));
}

export const DRY_SPELL_BOOST_AFTER = 4;
export const DRY_SPELL_HARD_CAP = 5;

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

function injectDrySpellLowHit(matrix: Matrix3x3, randInt: RandomIntFn): void {
  const lineIndex = randInt(0, PAYLINES.length);
  const rows = PAYLINES[lineIndex];
  const lowSym: FortuneTigerSymbolId = randInt(0, 100) < 78 ? 'ORANGE' : 'FIRECRACKER';
  matrix[0][rows[0]] = lowSym;
  matrix[1][rows[1]] = lowSym;
  matrix[2][rows[2]] = lowSym;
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

  const revealedSymbol = pickFromWeights(MYSTERY_REVEAL_POOL, MYSTERY_REVEAL_TOTAL, randInt);
  const triggers10x = mysteryCells.length >= 2 && randInt(0, 100) < 12;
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

  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      const roll = randInt(0, 100);
      if (roll < 18) {
        matrix[c][r] = targetSymbol;
        lockedMask[c][r] = true;
        if (collectSteps) initialLockedCells.push([c, r]);
      } else if (roll < 20) {
        matrix[c][r] = 'WILD';
        lockedMask[c][r] = true;
        if (collectSteps) initialLockedCells.push([c, r]);
      }
    }
  }

  let lockedCount = 0;
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      if (lockedMask[c][r]) lockedCount++;
    }
  }

  while (lockedCount < 2) {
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

  for (let stepIdx = 0; stepIdx < 4; stepIdx++) {
    let addedCount = 0;
    const newlyLockedCells: [number, number][] = [];
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        if (lockedMask[c][r]) continue;
        const roll = randInt(0, 100);
        if (roll < 21) {
          matrix[c][r] = targetSymbol;
          lockedMask[c][r] = true;
          lockedCount++;
          addedCount++;
          if (collectSteps) newlyLockedCells.push([c, r]);
        } else if (roll < 24) {
          matrix[c][r] = 'WILD';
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

    if (lockedCount >= 9 || addedCount === 0) {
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
    const boost = consecutiveLosses >= DRY_SPELL_BOOST_AFTER;
    matrix = generateMatrixFromWeights(
      boost ? DRY_SPELL_REEL_WEIGHTS : BASE_REEL_WEIGHTS,
      boost ? DRY_SPELL_TOTAL_WEIGHT : BASE_TOTAL_WEIGHT,
      randInt
    );
    const mystery = resolveMysteryCards(matrix, randInt);
    matrix = mystery.resolvedMatrix;
    mysteryTriggered = mystery.mysteryReveal.triggered;
  }

  let evalFast = evaluatePaylinesFast(matrix, betCents);

  if (
    params.targetRtp !== undefined &&
    params.targetRtp < CALIBRATED_BASE_RTP &&
    evalFast.totalWinCents > 0
  ) {
    const keepRatio = Math.max(0, Math.round((params.targetRtp / CALIBRATED_BASE_RTP) * 10000));
    if (randInt(0, 10000) >= keepRatio) {
      for (let r = 0; r < 3; r++) {
        matrix[1][r] = r === 0 ? 'FIRECRACKER' : r === 1 ? 'ENVELOPE' : 'POUCH';
        if (matrix[0][r] === matrix[1][r] || matrix[2][r] === matrix[1][r]) {
          matrix[1][r] = matrix[0][r] === 'ORANGE' ? 'RUYI' : 'ORANGE';
        }
      }
      evalFast = evaluatePaylinesFast(matrix, betCents);
    }
  }

  if (consecutiveLosses >= DRY_SPELL_HARD_CAP && evalFast.totalWinCents === 0) {
    injectDrySpellLowHit(matrix, randInt);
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

  const drySpellBoostApplied = params.consecutiveLosses >= DRY_SPELL_BOOST_AFTER;
  let initialMatrix = generateMatrixFromWeights(
    drySpellBoostApplied ? DRY_SPELL_REEL_WEIGHTS : BASE_REEL_WEIGHTS,
    drySpellBoostApplied ? DRY_SPELL_TOTAL_WEIGHT : BASE_TOTAL_WEIGHT,
    randInt
  );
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

  if (
    params.targetRtp !== undefined &&
    params.targetRtp < CALIBRATED_BASE_RTP &&
    evalResult.totalWinCents > 0 &&
    !triggerFeature
  ) {
    const keepRatio = Math.max(0, Math.round((params.targetRtp / CALIBRATED_BASE_RTP) * 10000));
    if (randInt(0, 10000) >= keepRatio) {
      for (let r = 0; r < 3; r++) {
        finalMatrix[1][r] = r === 0 ? 'FIRECRACKER' : r === 1 ? 'ENVELOPE' : 'POUCH';
        if (finalMatrix[0][r] === finalMatrix[1][r] || finalMatrix[2][r] === finalMatrix[1][r]) {
          finalMatrix[1][r] = finalMatrix[0][r] === 'ORANGE' ? 'RUYI' : 'ORANGE';
        }
      }
      if (!mysteryReveal.triggered) {
        initialMatrix = cloneMatrix(finalMatrix);
      }
      evalResult = evaluatePaylines(finalMatrix, params.betCents);
    }
  }

  if (params.consecutiveLosses >= DRY_SPELL_HARD_CAP && evalResult.totalWinCents === 0) {
    if (triggerFeature && tigreDaSorte.targetSymbol && tigreDaSorte.steps.length > 0) {
      const lineRows = PAYLINES[randInt(0, PAYLINES.length)];
      const lastStep = tigreDaSorte.steps[tigreDaSorte.steps.length - 1];
      for (let c = 0; c < 3; c++) {
        const r = lineRows[c];
        if (finalMatrix[c][r] === 'BLANK') {
          finalMatrix[c][r] = tigreDaSorte.targetSymbol;
          lastStep.matrix[c][r] = tigreDaSorte.targetSymbol;
          lastStep.lockedMask[c][r] = true;
          lastStep.newlyLockedCells.push([c, r]);
        }
      }
    } else {
      injectDrySpellLowHit(finalMatrix, randInt);
      if (!mysteryReveal.triggered && !triggerFeature) {
        initialMatrix = cloneMatrix(finalMatrix);
      }
    }
    evalResult = evaluatePaylines(finalMatrix, params.betCents);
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

    const hasFirstDeposit = input.hasFirstDeposit === true || input.hasFirstDeposit === 'true';
    const activeTargetRtp = resolveTargetRtp(hasFirstDeposit);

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
          post_first_deposit_active: hasFirstDeposit,
          timestamp,
        },
      },
    };
  } finally {
    activeUserSpinLocks.delete(userId);
  }
}
