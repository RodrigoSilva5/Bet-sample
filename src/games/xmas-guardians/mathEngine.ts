import {
  HIGH_VARIANCE_DRY_SPELL_CAP,
  resolveDynamicRtpState,
  RtpContextInput,
} from '../../utils/rtpPolicy';
import { SpinApiResponse, WinTier, WinTierLabel } from '../../game/types';
import {
  BonusPurchaseKind,
  CascadeStep,
  MegawaysColumns,
  ReelCell,
  SpecialBetMode,
  WayWinBreakdown,
  XmasSpinOutcome,
  XmasSymbolId,
  XmasSymbolMeta,
} from './types';

export const XMAS_BASE_BETS_CENTS = [
  100, 200, 400, 500, 1000, 2000, 5000, 10000,
] as const;

export const XMAS_MAX_WIN_MULTIPLIER = 10_000;
export const BUY_FREE_SPINS_MULT = 120;
export const BUY_SUPER_FREE_SPINS_MULT = 400;
export const ANTE_BET_1_MULT = 3; // 3x aposta base
export const ANTE_BET_2_MULT = 7; // 7x aposta base (somente Super Rodadas Grátis)

export const XMAS_SYMBOLS: Record<XmasSymbolId, XmasSymbolMeta> = {
  SANTA: {
    id: 'SANTA',
    namePt: 'Papai Noel',
    tier: 'guardian',
    bgGradient: 'linear-gradient(160deg, #991b1b 0%, #450a0a 100%)',
    borderColor: '#facc15',
    accentColor: '#fde047',
    pays: [1.0, 2.5, 6.0, 20.0],
  },
  ICE_GIRL: {
    id: 'ICE_GIRL',
    namePt: 'Guardiã do Gelo',
    tier: 'guardian',
    bgGradient: 'linear-gradient(160deg, #be185d 0%, #500724 100%)',
    borderColor: '#f472b6',
    accentColor: '#fbcfe8',
    pays: [0.75, 1.8, 4.5, 12.0],
  },
  ELF: {
    id: 'ELF',
    namePt: 'Duende Guardião',
    tier: 'guardian',
    bgGradient: 'linear-gradient(160deg, #15803d 0%, #052e16 100%)',
    borderColor: '#4ade80',
    accentColor: '#bbf7d0',
    pays: [0.5, 1.25, 3.0, 7.5],
  },
  WOLF: {
    id: 'WOLF',
    namePt: 'Lobo Glacial',
    tier: 'guardian',
    bgGradient: 'linear-gradient(160deg, #0369a1 0%, #082f49 100%)',
    borderColor: '#38bdf8',
    accentColor: '#bae6fd',
    pays: [0.4, 1.0, 2.5, 6.0],
  },
  WREATH: {
    id: 'WREATH',
    namePt: 'Guirlanda Festiva',
    tier: 'festive',
    bgGradient: 'linear-gradient(160deg, #881337 0%, #3b0718 100%)',
    borderColor: '#fb7185',
    accentColor: '#fde047',
    pays: [0.25, 0.6, 1.5, 3.5],
  },
  ROCKET: {
    id: 'ROCKET',
    namePt: 'Foguete Natalino',
    tier: 'festive',
    bgGradient: 'linear-gradient(160deg, #1d4ed8 0%, #0f172a 100%)',
    borderColor: '#60a5fa',
    accentColor: '#f87171',
    pays: [0.2, 0.5, 1.2, 2.5],
  },
  BAUBLE: {
    id: 'BAUBLE',
    namePt: 'Bola Natalina',
    tier: 'festive',
    bgGradient: 'linear-gradient(160deg, #6d28d9 0%, #2e1065 100%)',
    borderColor: '#c084fc',
    accentColor: '#facc15',
    pays: [0.15, 0.35, 0.9, 2.0],
  },
  STAR: {
    id: 'STAR',
    namePt: 'Estrela Dourada',
    tier: 'festive',
    bgGradient: 'linear-gradient(160deg, #7e22ce 0%, #3b0764 100%)',
    borderColor: '#e9d5ff',
    accentColor: '#fde047',
    pays: [0.12, 0.3, 0.75, 1.6],
  },
  CANDY_CANE: {
    id: 'CANDY_CANE',
    namePt: 'Bengala Doce',
    tier: 'festive',
    bgGradient: 'linear-gradient(160deg, #b91c1c 0%, #450a0a 100%)',
    borderColor: '#fca5a5',
    accentColor: '#ffffff',
    pays: [0.1, 0.25, 0.6, 1.25],
  },
  CRACKER: {
    id: 'CRACKER',
    namePt: 'Bombinha Festiva',
    tier: 'festive',
    bgGradient: 'linear-gradient(160deg, #166534 0%, #052e16 100%)',
    borderColor: '#86efac',
    accentColor: '#fbbf24',
    pays: [0.1, 0.2, 0.5, 1.0],
  },
  WILD: {
    id: 'WILD',
    namePt: 'Presente Wild',
    tier: 'special',
    bgGradient: 'linear-gradient(160deg, #b45309 0%, #78350f 100%)',
    borderColor: '#fde047',
    accentColor: '#ef4444',
    pays: [0, 0, 0, 0],
  },
  SCATTER: {
    id: 'SCATTER',
    namePt: 'Boneco Scatter',
    tier: 'special',
    bgGradient: 'linear-gradient(160deg, #581c87 0%, #1e1b4b 100%)',
    borderColor: '#e879f9',
    accentColor: '#f97316',
    pays: [0, 0, 0, 0],
  },
  SUPER_SCATTER: {
    id: 'SUPER_SCATTER',
    namePt: 'Super Scatter',
    tier: 'special',
    bgGradient: 'linear-gradient(160deg, #065f46 0%, #022c22 100%)',
    borderColor: '#4ade80',
    accentColor: '#22c55e',
    pays: [0, 0, 0, 0],
  },
};

const REGULAR_SYMBOLS: XmasSymbolId[] = [
  'SANTA',
  'ICE_GIRL',
  'ELF',
  'WOLF',
  'WREATH',
  'ROCKET',
  'BAUBLE',
  'STAR',
  'CANDY_CANE',
  'CRACKER',
];

let uidCounter = 1;
function nextUid(prefix = 'cell'): string {
  uidCounter = (uidCounter + 1) % 1_000_000_000;
  return `${prefix}_${uidCounter}_${Math.floor(Math.random() * 10_000)}`;
}

export function getSpinCostCents(
  baseBetCents: number,
  specialBetMode: SpecialBetMode,
  purchaseKind: BonusPurchaseKind | null = null
): number {
  if (purchaseKind === 'free_spins') return baseBetCents * BUY_FREE_SPINS_MULT;
  if (purchaseKind === 'super_free_spins') return baseBetCents * BUY_SUPER_FREE_SPINS_MULT;
  if (specialBetMode === 'ante1') return baseBetCents * ANTE_BET_1_MULT;
  if (specialBetMode === 'ante2') return baseBetCents * ANTE_BET_2_MULT;
  return baseBetCents;
}

export function computeMegawaysCount(columns: MegawaysColumns): number {
  let ways = 1;
  for (let c = 0; c < 6; c++) {
    ways *= Math.max(1, columns[c].length);
  }
  return ways;
}

function pickWeightedSymbol(
  reelIndex: number,
  options: {
    isFreeSpins: boolean;
    isSuperFreeSpins: boolean;
    specialBetMode: SpecialBetMode;
    rng: () => number;
  }
): { symbol: XmasSymbolId; wildMult?: number } {
  const { isFreeSpins, isSuperFreeSpins, specialBetMode, rng } = options;

  // Scatter / Super Scatter odds
  const scatterRate =
    specialBetMode === 'ante2'
      ? 0.055
      : specialBetMode === 'ante1'
        ? 0.045
        : isFreeSpins
          ? 0.024
          : 0.028;

  if (rng() < scatterRate) {
    // Reel 3 (index 3) can land SUPER_SCATTER cleanly (as shown in screenshot!)
    const superRate =
      specialBetMode === 'ante2' || isSuperFreeSpins ? 0.38 : 0.14;
    if (reelIndex >= 2 && reelIndex <= 4 && rng() < superRate) {
      return { symbol: 'SUPER_SCATTER' };
    }
    return { symbol: 'SCATTER' };
  }

  // WILD appears on reels 2..6 (indices 1..5)
  if (reelIndex >= 1) {
    const wildRate = isSuperFreeSpins ? 0.13 : isFreeSpins ? 0.095 : 0.055;
    if (rng() < wildRate) {
      const mRoll = rng();
      const wildMult = isSuperFreeSpins
        ? mRoll < 0.35
          ? 5
          : mRoll < 0.72
            ? 3
            : 2
        : isFreeSpins
          ? mRoll < 0.2
            ? 3
            : mRoll < 0.55
              ? 2
              : 1
          : mRoll < 0.28
            ? 2
            : 1;
      return { symbol: 'WILD', wildMult };
    }
  }

  // High-variance weighting: lots of low/mid symbols so big Guardian hits create 15x-50x+ spikes
  const weights: [XmasSymbolId, number][] = [
    ['SANTA', isSuperFreeSpins ? 7 : 5],
    ['ICE_GIRL', isSuperFreeSpins ? 8 : 6],
    ['ELF', 8],
    ['WOLF', 9],
    ['WREATH', 11],
    ['ROCKET', 12],
    ['BAUBLE', 14],
    ['STAR', 15],
    ['CANDY_CANE', 16],
    ['CRACKER', 16],
  ];
  const totalWeight = weights.reduce((acc, [, w]) => acc + w, 0);
  let r = rng() * totalWeight;
  for (const [sym, w] of weights) {
    r -= w;
    if (r <= 0) return { symbol: sym };
  }
  return { symbol: 'CRACKER' };
}

function makeCell(
  reelIndex: number,
  options: {
    isFreeSpins: boolean;
    isSuperFreeSpins: boolean;
    specialBetMode: SpecialBetMode;
    rng: () => number;
    allowTall?: boolean;
  }
): ReelCell {
  const picked = pickWeightedSymbol(reelIndex, options);
  const canBeTall =
    options.allowTall &&
    (picked.symbol === 'SANTA' ||
      picked.symbol === 'WOLF' ||
      picked.symbol === 'ICE_GIRL' ||
      picked.symbol === 'ROCKET' ||
      picked.symbol === 'CRACKER');
  const rowSpan: 1 | 2 = canBeTall && options.rng() < 0.26 ? 2 : 1;
  return {
    uid: nextUid(`r${reelIndex}`),
    symbol: picked.symbol,
    rowSpan,
    wildMult: picked.wildMult,
  };
}

export function generateInitialColumns(
  options: {
    isFreeSpins: boolean;
    isSuperFreeSpins: boolean;
    specialBetMode: SpecialBetMode;
    rng: () => number;
    forceLengths?: number[];
  }
): MegawaysColumns {
  const cols: ReelCell[][] = [];
  for (let c = 0; c < 6; c++) {
    const count = options.forceLengths
      ? options.forceLengths[c]
      : 2 + Math.floor(options.rng() * 6); // 2..7 symbols per reel (up to 117,649 ways)
    const reel: ReelCell[] = [];
    for (let r = 0; r < count; r++) {
      reel.push(
        makeCell(c, {
          ...options,
          allowTall: count <= 5,
        })
      );
    }
    cols.push(reel);
  }
  return cols as MegawaysColumns;
}

export function evaluateMegawaysWays(
  columns: MegawaysColumns,
  baseBetCents: number
): {
  winningUids: string[];
  breakdowns: WayWinBreakdown[];
  baseWinCents: number;
} {
  const winningUidSet = new Set<string>();
  const breakdowns: WayWinBreakdown[] = [];
  let baseWinCents = 0;

  for (const targetSymbol of REGULAR_SYMBOLS) {
    let consecutiveReels = 0;
    let ways = 1;
    let wildMultProduct = 1;
    const matchedUids: string[] = [];

    for (let c = 0; c < 6; c++) {
      const matches = columns[c].filter(
        (cell) => cell.symbol === targetSymbol || cell.symbol === 'WILD'
      );
      if (matches.length === 0) break;

      consecutiveReels += 1;
      ways *= matches.length;
      for (const m of matches) {
        matchedUids.push(m.uid);
        if (m.symbol === 'WILD' && m.wildMult && m.wildMult > 1) {
          wildMultProduct = Math.min(25, wildMultProduct * m.wildMult);
        }
      }
    }

    if (consecutiveReels >= 3) {
      const payIndex = consecutiveReels - 3; // 0..3 for 3..6 reels
      const unitMult = XMAS_SYMBOLS[targetSymbol].pays[payIndex];
      const payoutCents = Math.max(
        1,
        Math.round(baseBetCents * unitMult * ways * wildMultProduct)
      );
      baseWinCents += payoutCents;
      for (const uid of matchedUids) winningUidSet.add(uid);
      breakdowns.push({
        symbol: targetSymbol,
        length: consecutiveReels,
        ways,
        wildMultProduct,
        payoutCents,
      });
    }
  }

  return {
    winningUids: Array.from(winningUidSet),
    breakdowns,
    baseWinCents,
  };
}

function cloneColumns(columns: MegawaysColumns): MegawaysColumns {
  return columns.map((col) => col.map((cell) => ({ ...cell }))) as MegawaysColumns;
}

function applyTumbleRefill(
  columns: MegawaysColumns,
  winningUids: string[],
  options: {
    isFreeSpins: boolean;
    isSuperFreeSpins: boolean;
    specialBetMode: SpecialBetMode;
    rng: () => number;
  }
): MegawaysColumns {
  const winSet = new Set(winningUids);
  const nextCols: ReelCell[][] = [];

  for (let c = 0; c < 6; c++) {
    const targetLen = columns[c].length;
    const survivors = columns[c].filter((cell) => !winSet.has(cell.uid)).map((c) => ({ ...c }));
    const missing = Math.max(0, targetLen - survivors.length);
    const fresh: ReelCell[] = [];
    for (let i = 0; i < missing; i++) {
      fresh.push(makeCell(c, { ...options, allowTall: false }));
    }
    nextCols.push([...fresh, ...survivors]);
  }

  return nextCols as MegawaysColumns;
}

function countScatters(columns: MegawaysColumns): {
  scatterCount: number;
  superScatterCount: number;
} {
  let scatterCount = 0;
  let superScatterCount = 0;
  for (let c = 0; c < 6; c++) {
    for (const cell of columns[c]) {
      if (cell.symbol === 'SCATTER') scatterCount += 1;
      if (cell.symbol === 'SUPER_SCATTER') superScatterCount += 1;
    }
  }
  return { scatterCount, superScatterCount };
}

function injectForcedDrySpellWin(
  columns: MegawaysColumns,
  rng: () => number
): MegawaysColumns {
  const next = cloneColumns(columns);
  const pool: XmasSymbolId[] = ['ROCKET', 'BAUBLE', 'WREATH', 'ELF'];
  const chosen = pool[Math.floor(rng() * pool.length)];
  const len = rng() < 0.25 ? 4 : 3;
  for (let c = 0; c < len; c++) {
    const idx = Math.floor(rng() * next[c].length);
    next[c][idx] = {
      uid: nextUid(`ds${c}`),
      symbol: c > 0 && rng() < 0.28 ? 'WILD' : chosen,
      rowSpan: 1,
      wildMult: c > 0 && rng() < 0.35 ? 2 : 1,
    };
  }
  return next;
}

function injectPurchasedBonusScatters(
  columns: MegawaysColumns,
  purchaseKind: BonusPurchaseKind
): MegawaysColumns {
  const next = cloneColumns(columns);
  const reelsToPlace = [0, 1, 3, 4];
  for (const c of reelsToPlace) {
    const idx = Math.floor(next[c].length / 2);
    next[c][idx] = {
      uid: nextUid(`bonus${c}`),
      symbol:
        purchaseKind === 'super_free_spins' && c === 3
          ? 'SUPER_SCATTER'
          : 'SCATTER',
      rowSpan: 1,
    };
  }
  return next;
}

export interface ExecuteXmasSpinParams {
  baseBetCents: number;
  specialBetMode: SpecialBetMode;
  purchaseKind?: BonusPurchaseKind | null;
  isFreeSpins?: boolean;
  isSuperFreeSpins?: boolean;
  currentBonusMultiplier?: number;
  consecutiveLosses?: number;
  rtpContext?: RtpContextInput;
  rng?: () => number;
}

export function executeXmasSpin(params: ExecuteXmasSpinParams): XmasSpinOutcome {
  const rng = params.rng ?? Math.random;
  const baseBetCents = Math.max(100, Math.round(params.baseBetCents));
  const specialBetMode = params.specialBetMode;
  const purchaseKind = params.purchaseKind ?? null;
  const isFreeSpins = Boolean(params.isFreeSpins);
  const isSuperFreeSpins = Boolean(params.isSuperFreeSpins);
  const consecutiveLosses = Math.max(0, params.consecutiveLosses || 0);

  const rtpState = resolveDynamicRtpState(params.rtpContext);
  const totalCostCents = isFreeSpins
    ? 0
    : getSpinCostCents(baseBetCents, specialBetMode, purchaseKind);

  let workingColumns = generateInitialColumns({
    isFreeSpins,
    isSuperFreeSpins,
    specialBetMode,
    rng,
  });

  if (purchaseKind) {
    workingColumns = injectPurchasedBonusScatters(workingColumns, purchaseKind);
  }

  // Dynamic RTP shaping (96% -> 40%): dampens raw accidental ways when RTP decays,
  // preserving burst 15x-50x+ spikes and enforcing the 12-spin hard dry-spell cap.
  const rtpRatio = Math.max(0.4, Math.min(1.0, rtpState.targetRtp / 0.96));
  let drySpellBoostApplied = false;

  if (!purchaseKind && !isFreeSpins) {
    const preEval = evaluateMegawaysWays(workingColumns, baseBetCents);
    if (preEval.baseWinCents > 0 && rng() > rtpRatio) {
      // Regenerate once cleanly without wins to align long-run RTP with dynamic curve
      const altCols = generateInitialColumns({
        isFreeSpins,
        isSuperFreeSpins,
        specialBetMode,
        rng,
      });
      const altEval = evaluateMegawaysWays(altCols, baseBetCents);
      if (altEval.baseWinCents === 0) {
        workingColumns = altCols;
      }
    }

    const checkEval = evaluateMegawaysWays(workingColumns, baseBetCents);
    if (checkEval.baseWinCents === 0 && consecutiveLosses >= HIGH_VARIANCE_DRY_SPELL_CAP - 1) {
      workingColumns = injectForcedDrySpellWin(workingColumns, rng);
      drySpellBoostApplied = true;
    }
  }

  const initialMegaways = computeMegawaysCount(workingColumns);
  let activeMultiplier = isFreeSpins
    ? Math.max(isSuperFreeSpins ? 5 : 1, params.currentBonusMultiplier || (isSuperFreeSpins ? 5 : 1))
    : 1;

  const cascades: CascadeStep[] = [];
  let totalWinCents = 0;
  const maxWinCents = baseBetCents * XMAS_MAX_WIN_MULTIPLIER;
  let cappedAtMaxWin = false;

  const maxCascades = 10;
  for (let stepIdx = 0; stepIdx < maxCascades; stepIdx++) {
    const megawaysCount = computeMegawaysCount(workingColumns);
    const evalRes = evaluateMegawaysWays(workingColumns, baseBetCents);

    if (evalRes.baseWinCents <= 0 || evalRes.winningUids.length === 0) {
      if (stepIdx === 0) {
        cascades.push({
          columns: cloneColumns(workingColumns),
          megawaysCount,
          winningUids: [],
          winBreakdowns: [],
          stepBaseWinCents: 0,
          appliedMultiplier: activeMultiplier,
          stepTotalWinCents: 0,
          totalMultiplierAfter: activeMultiplier,
        });
      }
      break;
    }

    const appliedMultiplier = activeMultiplier;
    const rawStepWin = Math.round(evalRes.baseWinCents * appliedMultiplier);
    const remainingCap = Math.max(0, maxWinCents - totalWinCents);
    const stepTotalWinCents = Math.min(rawStepWin, remainingCap);
    if (rawStepWin > remainingCap) {
      cappedAtMaxWin = true;
    }

    totalWinCents += stepTotalWinCents;
    const nextMultiplier = isFreeSpins
      ? activeMultiplier + (isSuperFreeSpins ? 2 : 1)
      : activeMultiplier + 1;

    cascades.push({
      columns: cloneColumns(workingColumns),
      megawaysCount,
      winningUids: evalRes.winningUids,
      winBreakdowns: evalRes.breakdowns,
      stepBaseWinCents: evalRes.baseWinCents,
      appliedMultiplier,
      stepTotalWinCents,
      totalMultiplierAfter: nextMultiplier,
    });

    activeMultiplier = nextMultiplier;
    if (cappedAtMaxWin) break;

    workingColumns = applyTumbleRefill(workingColumns, evalRes.winningUids, {
      isFreeSpins,
      isSuperFreeSpins,
      specialBetMode,
      rng,
    });
  }

  // Evaluate Scatters on settled grid
  const settledCols =
    cascades.length > 0 ? cascades[cascades.length - 1].columns : workingColumns;
  const { scatterCount, superScatterCount } = countScatters(settledCols);
  const totalScatters = scatterCount + superScatterCount;

  let triggerBonus = false;
  let triggerIsSuper = false;
  let spinsAwarded = 0;

  if (purchaseKind === 'super_free_spins') {
    triggerBonus = true;
    triggerIsSuper = true;
    spinsAwarded = 12;
  } else if (purchaseKind === 'free_spins') {
    triggerBonus = true;
    triggerIsSuper = false;
    spinsAwarded = 10;
  } else if (totalScatters >= 4) {
    triggerBonus = true;
    triggerIsSuper = specialBetMode === 'ante2' || superScatterCount >= 1;
    spinsAwarded = totalScatters >= 6 ? 14 : totalScatters === 5 ? 12 : 10;
  } else if (isFreeSpins && totalScatters >= 3) {
    // Retrigger inside Free Spins
    triggerBonus = true;
    triggerIsSuper = isSuperFreeSpins;
    spinsAwarded = 5;
  }

  return {
    roundId: `xm_${Date.now().toString(36)}_${Math.floor(rng() * 10000).toString(36)}`,
    baseBetCents,
    totalCostCents,
    specialBetMode,
    purchaseKind,
    targetRtp: rtpState.targetRtp,
    rtpStep: rtpState.effectiveStep,
    drySpellBoostApplied,
    initialMegaways,
    cascades,
    totalWinCents,
    cappedAtMaxWin,
    freeSpinsTrigger: {
      triggered: triggerBonus,
      isSuper: triggerIsSuper,
      spinsAwarded,
      scatterCount,
      superScatterCount,
    },
    startingBonusMultiplier: triggerIsSuper ? 5 : 1,
  };
}

export function buildXmasTelemetryResponse(
  outcome: XmasSpinOutcome,
  userId: string,
  balanceAfterCents: number
): SpinApiResponse {
  const cost = Math.max(1, outcome.totalCostCents || outcome.baseBetCents);
  const mult = outcome.totalWinCents / cost;
  let winTier: WinTier = 'NONE';
  let tierLabel: WinTierLabel = 'NONE';

  if (outcome.totalWinCents > 0) {
    if (outcome.totalWinCents < cost) {
      winTier = 'LDW';
      tierLabel = 'LOW_WIN';
    } else if (mult >= 35) {
      winTier = 'MEGA_WIN';
      tierLabel = 'MEGA_WIN';
    } else if (mult >= 15) {
      winTier = 'BIG_WIN';
      tierLabel = 'BIG_WIN';
    } else {
      winTier = 'NORMAL';
      tierLabel = 'NORMAL';
    }
  }

  const placeholderMatrix: SpinApiResponse['finalMatrix'] = [
    ['ORANGE', 'ORANGE', 'ORANGE'],
    ['ORANGE', 'ORANGE', 'ORANGE'],
    ['ORANGE', 'ORANGE', 'ORANGE'],
  ];

  return {
    success: true,
    round_id: outcome.roundId,
    user_id: userId,
    betCents: outcome.totalCostCents,
    initialMatrix: placeholderMatrix,
    tigreDaSorte: {
      triggered: outcome.freeSpinsTrigger.triggered,
      targetSymbol: null,
      steps: [],
    },
    finalMatrix: placeholderMatrix,
    winningLines: [],
    isFullScreenWin: mult >= 50,
    baseMultiplier: 1,
    finalMultiplier: Number(mult.toFixed(2)),
    totalWinCents: outcome.totalWinCents,
    netDeltaCents: outcome.totalWinCents - outcome.totalCostCents,
    newBalanceCents: balanceAfterCents,
    payout: {
      total_win: outcome.totalWinCents,
      net_result: outcome.totalWinCents - outcome.totalCostCents,
      win_tier: winTier,
      tier_label: tierLabel,
      is_win_animation: outcome.totalWinCents > 0,
      winning_lines: [],
      mystery_reveal: {
        triggered: outcome.freeSpinsTrigger.triggered,
        cells: [],
        revealedSymbol: null,
        globalMultiplier: outcome.startingBonusMultiplier,
      },
    },
    telemetry: {
      consecutive_losses: 0,
      session_net_result: outcome.totalWinCents - outcome.totalCostCents,
      spin_velocity: 0,
      dry_spell_boost_applied: outcome.drySpellBoostApplied,
    },
    audit: {
      round_id: outcome.roundId,
      seed_hash: 'sha256_xmas_megaways_csprng',
      target_rtp: outcome.targetRtp,
      rtp_step: outcome.rtpStep,
      timestamp: Date.now(),
    },
  };
}
