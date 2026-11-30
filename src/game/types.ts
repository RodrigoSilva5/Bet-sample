export type SymbolId =
  | 'ORANGE'
  | 'FIRECRACKER'
  | 'ENVELOPE'
  | 'POUCH'
  | 'RUYI'
  | 'INGOT'
  | 'WILD'
  | 'BLANK';

export type Matrix3x3 = [
  [SymbolId, SymbolId, SymbolId],
  [SymbolId, SymbolId, SymbolId],
  [SymbolId, SymbolId, SymbolId],
];

export type TigerAnimationMode = 'idle' | 'spin' | 'win' | 'bonus10x';

export type WinTier = 'NONE' | 'NORMAL' | 'BIG' | 'MEGA' | 'SUPER' | 'FULL_SCREEN';

export interface WinningLineInfo {
  lineIndex: number;
  symbol: SymbolId;
  multiplier: number;
  winCents: number;
  cells: [number, number][];
}

export interface TigreDaSorteStep {
  matrix: Matrix3x3;
  lockedMask: boolean[][];
  newlyLockedCells: [number, number][];
}

export interface SpinApiResponse {
  success: boolean;
  spinId?: string;
  betCents: number;
  initialMatrix: Matrix3x3;
  tigreDaSorte: {
    triggered: boolean;
    targetSymbol: Exclude<SymbolId, 'WILD' | 'BLANK'> | null;
    steps: TigreDaSorteStep[];
  };
  finalMatrix: Matrix3x3;
  winningLines: WinningLineInfo[];
  isFullScreenWin: boolean;
  baseMultiplier: number;
  finalMultiplier: number;
  totalWinCents: number;
  netDeltaCents: number;
  newBalanceCents: number;
  error?: string;
  errorCode?: string;
}

export interface FortuneTigerEngineOptions {
  initialBalanceCents?: number;
  initialBetCents?: number;
  soundEnabled?: boolean;
  onBetCommitted?: (betCents: number, balanceAfterBetCents: number) => void;
  onWinCredited?: (winCents: number, newBalanceCents: number) => void;
  onInsufficientBalance?: () => void;
  onOpenDeposit?: () => void;
  onToggleSound?: (soundEnabled: boolean) => void;
  onError?: (message: string) => void;
}
