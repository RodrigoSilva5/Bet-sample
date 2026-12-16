export type XmasSymbolId =
  | 'SANTA'
  | 'ICE_GIRL'
  | 'ELF'
  | 'WOLF'
  | 'WREATH'
  | 'ROCKET'
  | 'BAUBLE'
  | 'STAR'
  | 'CANDY_CANE'
  | 'CRACKER'
  | 'WILD'
  | 'SCATTER'
  | 'SUPER_SCATTER';

export interface XmasSymbolMeta {
  id: XmasSymbolId;
  namePt: string;
  tier: 'guardian' | 'festive' | 'special';
  bgGradient: string;
  borderColor: string;
  accentColor: string;
  /** Payout multipliers over baseBet for 3, 4, 5, 6 reels */
  pays: [number, number, number, number];
}

export interface ReelCell {
  uid: string;
  symbol: XmasSymbolId;
  rowSpan: 1 | 2;
  wildMult?: number;
}

/** 6 reels, each containing 2..7 vertical symbol cells */
export type MegawaysColumns = [
  ReelCell[],
  ReelCell[],
  ReelCell[],
  ReelCell[],
  ReelCell[],
  ReelCell[],
];

export interface WayWinBreakdown {
  symbol: XmasSymbolId;
  length: number;
  ways: number;
  wildMultProduct: number;
  payoutCents: number;
}

export interface CascadeStep {
  columns: MegawaysColumns;
  megawaysCount: number;
  winningUids: string[];
  winBreakdowns: WayWinBreakdown[];
  stepBaseWinCents: number;
  appliedMultiplier: number;
  stepTotalWinCents: number;
  totalMultiplierAfter: number;
}

export type SpecialBetMode = 'normal' | 'ante1' | 'ante2';
export type BonusPurchaseKind = 'free_spins' | 'super_free_spins';

export interface FreeSpinsTriggerInfo {
  triggered: boolean;
  isSuper: boolean;
  spinsAwarded: number;
  scatterCount: number;
  superScatterCount: number;
}

export interface XmasSpinOutcome {
  roundId: string;
  baseBetCents: number;
  totalCostCents: number;
  specialBetMode: SpecialBetMode;
  purchaseKind: BonusPurchaseKind | null;
  targetRtp: number;
  rtpStep: number;
  drySpellBoostApplied: boolean;
  initialMegaways: number;
  cascades: CascadeStep[];
  totalWinCents: number;
  cappedAtMaxWin: boolean;
  freeSpinsTrigger: FreeSpinsTriggerInfo;
  startingBonusMultiplier: number;
}
