export type SymbolId =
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
  [SymbolId, SymbolId, SymbolId],
  [SymbolId, SymbolId, SymbolId],
  [SymbolId, SymbolId, SymbolId],
];

export type SlotEngineState = 'IDLE' | 'SPINNING' | 'EVALUATING' | 'CELEBRATING';

export type TigerAnimationMode = 'idle' | 'spin' | 'tease' | 'win' | 'bonus10x';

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

export interface WinningLineInfo {
  lineIndex: number;
  line_id?: number;
  symbol: SymbolId;
  multiplier: number;
  winCents: number;
  amount?: number;
  cells: [number, number][];
}

export interface TigreDaSorteStep {
  matrix: Matrix3x3;
  lockedMask: boolean[][];
  newlyLockedCells: [number, number][];
}

export interface MysteryRevealInfo {
  triggered: boolean;
  cells: [number, number][];
  revealedSymbol: Exclude<SymbolId, 'MYSTERY_CARD' | 'BLANK'> | null;
  globalMultiplier: number;
}

export interface SpinContextSnapshot {
  userId: string;
  consecutiveLosses: number;
  sessionNetCents: number;
  spinVelocity: number;
  rolloverTargetCents: number;
  rolloverCurrentCents: number;
  withdrawableBalanceCents: number;
  lockedBalanceCents: number;
  hasFirstDeposit?: boolean;
  depositCount?: number;
  daysElapsed?: number;
  distinctDaysPlayed?: number;
}

export interface SpinApiResponse {
  success: boolean;
  spinId?: string;
  round_id?: string;
  user_id?: string;
  betCents: number;
  bet_amount?: number;
  initialMatrix: Matrix3x3;
  tigreDaSorte: {
    triggered: boolean;
    targetSymbol: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> | null;
    steps: TigreDaSorteStep[];
  };
  mysteryReveal?: MysteryRevealInfo;
  finalMatrix: Matrix3x3;
  matrix?: Matrix3x3;
  winningLines: WinningLineInfo[];
  isFullScreenWin: boolean;
  baseMultiplier: number;
  finalMultiplier: number;
  totalWinCents: number;
  netDeltaCents: number;
  newBalanceCents: number;
  payout?: {
    total_win: number;
    net_result: number;
    win_tier: WinTier;
    tier_label: WinTierLabel;
    is_win_animation: boolean;
    winning_lines: { line_id: number; symbol: SymbolId; multiplier: number; amount: number }[];
    mystery_reveal: MysteryRevealInfo;
  };
  wallet_state?: {
    balance: number;
    withdrawable_balance: number;
    locked_balance: number;
    rollover_target: number;
    rollover_current: number;
    rollover_progress_pct: number;
    rollover_completed: boolean;
  };
  telemetry?: {
    consecutive_losses: number;
    session_net_result: number;
    spin_velocity: number;
    dry_spell_boost_applied: boolean;
  };
  audit?: {
    round_id: string;
    seed_hash: string;
    target_rtp: number;
    rtp_step?: number;
    days_counted?: number;
    deposit_count?: number;
    post_first_deposit_active?: boolean;
    timestamp: number;
  };
  error?: string;
  errorCode?: string;
}

export interface SpinHistoryEntry {
  id: string;
  timestamp: number;
  betCents: number;
  winCents: number;
  multiplier: number;
  isFullScreenWin: boolean;
}

export interface FortuneTigerEngineOptions {
  initialBalanceCents?: number;
  initialBetCents?: number;
  soundEnabled?: boolean;
  initialHistory?: SpinHistoryEntry[];
  getSpinContext?: () => SpinContextSnapshot;
  onSpinCompleted?: (response: SpinApiResponse) => void;
  onBetCommitted?: (betCents: number, balanceAfterBetCents: number) => void;
  onWinCredited?: (winCents: number, newBalanceCents: number) => void;
  onInsufficientBalance?: () => void;
  onOpenDeposit?: () => void;
  onToggleSound?: (soundEnabled: boolean) => void;
  onLoadProgress?: (percent: number) => void;
  onError?: (message: string) => void;
  onExit?: () => void;
}
