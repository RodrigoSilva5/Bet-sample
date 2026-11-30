import crypto from 'node:crypto';

export type FortuneTigerSymbolId =
  | 'ORANGE'
  | 'FIRECRACKER'
  | 'ENVELOPE'
  | 'POUCH'
  | 'RUYI'
  | 'INGOT'
  | 'WILD'
  | 'BLANK';

export type Matrix3x3 = [
  [FortuneTigerSymbolId, FortuneTigerSymbolId, FortuneTigerSymbolId],
  [FortuneTigerSymbolId, FortuneTigerSymbolId, FortuneTigerSymbolId],
  [FortuneTigerSymbolId, FortuneTigerSymbolId, FortuneTigerSymbolId],
];

export interface WinningLineResult {
  lineIndex: number; // 0..4
  symbol: FortuneTigerSymbolId;
  multiplier: number;
  winCents: number;
  cells: [number, number][]; // [col, row][]
}

export interface TigreDaSorteStep {
  matrix: Matrix3x3;
  lockedMask: boolean[][]; // [col][row]
  newlyLockedCells: [number, number][];
}

export interface FortuneTigerSpinResult {
  status: number;
  body: Record<string, unknown>;
}

const SYMBOL_PAYOUTS: Record<Exclude<FortuneTigerSymbolId, 'BLANK'>, number> = {
  ORANGE: 3,
  FIRECRACKER: 5,
  ENVELOPE: 8,
  POUCH: 10,
  RUYI: 25,
  INGOT: 100,
  WILD: 250,
};

// 5 fixed paylines [rowForCol0, rowForCol1, rowForCol2]
const PAYLINES: [number, number, number][] = [
  [1, 1, 1], // Line 1: Center horizontal
  [0, 0, 0], // Line 2: Top horizontal
  [2, 2, 2], // Line 3: Bottom horizontal
  [0, 1, 2], // Line 4: Diagonal top-left -> bottom-right
  [2, 1, 0], // Line 5: Diagonal bottom-left -> top-right
];

const REEL_WEIGHTS: { id: Exclude<FortuneTigerSymbolId, 'BLANK'>; weight: number }[] = [
  { id: 'ORANGE', weight: 30 },
  { id: 'FIRECRACKER', weight: 24 },
  { id: 'ENVELOPE', weight: 18 },
  { id: 'POUCH', weight: 13 },
  { id: 'RUYI', weight: 8 },
  { id: 'INGOT', weight: 4 },
  { id: 'WILD', weight: 3 },
];

const TOTAL_WEIGHT = REEL_WEIGHTS.reduce((acc, item) => acc + item.weight, 0);

const RESPIN_TARGET_POOL: { id: Exclude<FortuneTigerSymbolId, 'WILD' | 'BLANK'>; weight: number }[] = [
  { id: 'ORANGE', weight: 34 },
  { id: 'FIRECRACKER', weight: 26 },
  { id: 'ENVELOPE', weight: 18 },
  { id: 'POUCH', weight: 12 },
  { id: 'RUYI', weight: 7 },
  { id: 'INGOT', weight: 3 },
];

const RESPIN_TARGET_WEIGHT = RESPIN_TARGET_POOL.reduce((acc, item) => acc + item.weight, 0);

function pickWeightedSymbol(): Exclude<FortuneTigerSymbolId, 'BLANK'> {
  let roll = crypto.randomInt(0, TOTAL_WEIGHT);
  for (const item of REEL_WEIGHTS) {
    if (roll < item.weight) return item.id;
    roll -= item.weight;
  }
  return 'ORANGE';
}

function pickRespinTargetSymbol(): Exclude<FortuneTigerSymbolId, 'WILD' | 'BLANK'> {
  let roll = crypto.randomInt(0, RESPIN_TARGET_WEIGHT);
  for (const item of RESPIN_TARGET_POOL) {
    if (roll < item.weight) return item.id;
    roll -= item.weight;
  }
  return 'ORANGE';
}

function generateNormalMatrix(): Matrix3x3 {
  return [
    [pickWeightedSymbol(), pickWeightedSymbol(), pickWeightedSymbol()],
    [pickWeightedSymbol(), pickWeightedSymbol(), pickWeightedSymbol()],
    [pickWeightedSymbol(), pickWeightedSymbol(), pickWeightedSymbol()],
  ];
}

function cloneMatrix(m: Matrix3x3): Matrix3x3 {
  return [
    [m[0][0], m[0][1], m[0][2]],
    [m[1][0], m[1][1], m[1][2]],
    [m[2][0], m[2][1], m[2][2]],
  ];
}

function evaluatePaylines(matrix: Matrix3x3, betCents: number): {
  winningLines: WinningLineResult[];
  baseMultiplier: number;
  isFullScreenWin: boolean;
  finalMultiplier: number;
  totalWinCents: number;
} {
  const winningLines: WinningLineResult[] = [];
  let baseMultiplier = 0;

  PAYLINES.forEach((line, lineIndex) => {
    const s0 = matrix[0][line[0]];
    const s1 = matrix[1][line[1]];
    const s2 = matrix[2][line[2]];
    const lineSyms = [s0, s1, s2];

    if (lineSyms.includes('BLANK')) {
      return;
    }

    const nonWilds = lineSyms.filter(
      (s): s is Exclude<FortuneTigerSymbolId, 'WILD' | 'BLANK'> => s !== 'WILD' && s !== 'BLANK'
    );
    let matchedSymbol: Exclude<FortuneTigerSymbolId, 'BLANK'> | null = null;

    if (nonWilds.length === 0) {
      matchedSymbol = 'WILD';
    } else if (nonWilds.every((s) => s === nonWilds[0])) {
      matchedSymbol = nonWilds[0];
    }

    if (matchedSymbol) {
      const mult = SYMBOL_PAYOUTS[matchedSymbol];
      baseMultiplier += mult;
      const lineWinCents = Math.round((betCents * mult) / 5);
      winningLines.push({
        lineIndex,
        symbol: matchedSymbol,
        multiplier: mult,
        winCents: lineWinCents,
        cells: [
          [0, line[0]],
          [1, line[1]],
          [2, line[2]],
        ],
      });
    }
  });

  // Full-screen win requires all 9 cells populated (no BLANK) with 1 distinct non-wild (or all WILD)
  const allCells = matrix.flat();
  const hasBlank = allCells.includes('BLANK');
  const distinctNonWild = Array.from(new Set(allCells.filter((s) => s !== 'WILD' && s !== 'BLANK')));
  const isFullScreenWin = !hasBlank && distinctNonWild.length <= 1 && winningLines.length === 5;

  const finalMultiplier = isFullScreenWin ? baseMultiplier * 10 : baseMultiplier;
  const rawTotalWinCents = winningLines.reduce((acc, w) => acc + w.winCents, 0);
  const totalWinCents = isFullScreenWin ? rawTotalWinCents * 10 : rawTotalWinCents;

  return {
    winningLines,
    baseMultiplier,
    isFullScreenWin,
    finalMultiplier,
    totalWinCents,
  };
}

function generateTigreDaSorteFeature(): {
  targetSymbol: Exclude<FortuneTigerSymbolId, 'WILD' | 'BLANK'>;
  steps: TigreDaSorteStep[];
  finalMatrix: Matrix3x3;
} {
  const targetSymbol = pickRespinTargetSymbol();
  const lockedMask: boolean[][] = [
    [false, false, false],
    [false, false, false],
    [false, false, false],
  ];

  // Step 0: Seed initial respin board using ONLY targetSymbol, WILD, or BLANK (at least 2 locked)
  const initialRespinMatrix: Matrix3x3 = [
    ['BLANK', 'BLANK', 'BLANK'],
    ['BLANK', 'BLANK', 'BLANK'],
    ['BLANK', 'BLANK', 'BLANK'],
  ];
  const initialLockedCells: [number, number][] = [];

  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      const roll = crypto.randomInt(0, 100);
      if (roll < 28) {
        initialRespinMatrix[c][r] = targetSymbol;
        lockedMask[c][r] = true;
        initialLockedCells.push([c, r]);
      } else if (roll < 33) {
        initialRespinMatrix[c][r] = 'WILD';
        lockedMask[c][r] = true;
        initialLockedCells.push([c, r]);
      }
    }
  }

  while (initialLockedCells.length < 2) {
    const rc = crypto.randomInt(0, 3);
    const rr = crypto.randomInt(0, 3);
    if (!lockedMask[rc][rr]) {
      initialRespinMatrix[rc][rr] = targetSymbol;
      lockedMask[rc][rr] = true;
      initialLockedCells.push([rc, rr]);
    }
  }

  const matrix = cloneMatrix(initialRespinMatrix);
  const steps: TigreDaSorteStep[] = [
    {
      matrix: cloneMatrix(matrix),
      lockedMask: lockedMask.map((col) => [...col]),
      newlyLockedCells: initialLockedCells,
    },
  ];

  // Subsequent chained respins showing ONLY BLANK, WILD, or targetSymbol
  for (let stepIdx = 0; stepIdx < 6; stepIdx++) {
    const newlyLockedCells: [number, number][] = [];
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        if (lockedMask[c][r]) continue;
        const roll = crypto.randomInt(0, 100);
        if (roll < 38) {
          matrix[c][r] = targetSymbol;
          lockedMask[c][r] = true;
          newlyLockedCells.push([c, r]);
        } else if (roll < 45) {
          matrix[c][r] = 'WILD';
          lockedMask[c][r] = true;
          newlyLockedCells.push([c, r]);
        } else {
          matrix[c][r] = 'BLANK';
        }
      }
    }

    steps.push({
      matrix: cloneMatrix(matrix),
      lockedMask: lockedMask.map((col) => [...col]),
      newlyLockedCells,
    });

    const allLocked = lockedMask.every((col) => col.every(Boolean));
    if (allLocked || newlyLockedCells.length === 0) {
      break;
    }
  }

  return {
    targetSymbol,
    steps,
    finalMatrix: cloneMatrix(matrix),
  };
}

export function handleFortuneTigerSpin(input: {
  betCents?: unknown;
  availableBalanceCents?: unknown;
}): FortuneTigerSpinResult {
  const parsedBet = Number(input.betCents);
  const parsedAvailable = Number(input.availableBalanceCents);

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

  // ~11% chance to trigger Tigre da Sorte feature
  const triggerFeature = crypto.randomInt(0, 100) < 11;

  let initialMatrix = generateNormalMatrix();
  let finalMatrix = cloneMatrix(initialMatrix);
  let tigreDaSorte: {
    triggered: boolean;
    targetSymbol: Exclude<FortuneTigerSymbolId, 'WILD' | 'BLANK'> | null;
    steps: TigreDaSorteStep[];
  } = {
    triggered: false,
    targetSymbol: null,
    steps: [],
  };

  if (triggerFeature) {
    const feature = generateTigreDaSorteFeature();
    // Initial spin lands the normal-looking reels or triggers directly on landing
    finalMatrix = feature.finalMatrix;
    tigreDaSorte = {
      triggered: true,
      targetSymbol: feature.targetSymbol,
      steps: feature.steps,
    };
    initialMatrix = cloneMatrix(feature.steps[0].matrix);
  }

  const evalResult = evaluatePaylines(finalMatrix, parsedBet);
  const netDeltaCents = evalResult.totalWinCents - parsedBet;
  const newBalanceCents = Math.max(0, parsedAvailable + netDeltaCents);

  return {
    status: 200,
    body: {
      success: true,
      spinId: `ft_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      betCents: parsedBet,
      initialMatrix,
      tigreDaSorte,
      finalMatrix,
      winningLines: evalResult.winningLines,
      isFullScreenWin: evalResult.isFullScreenWin,
      baseMultiplier: evalResult.baseMultiplier,
      finalMultiplier: evalResult.finalMultiplier,
      totalWinCents: evalResult.totalWinCents,
      netDeltaCents,
      newBalanceCents,
    },
  };
}
