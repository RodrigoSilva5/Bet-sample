export const TEST_ACCOUNT_USER_ID = 'usr_qa_test_10k';

export type ActiveTab = 'home' | 'slots' | 'crash' | 'live' | 'wallet';

export type GameId =
  | 'crash'
  | 'mines'
  | 'dice'
  | 'slot'
  | 'spaceman'
  | 'aviator'
  | 'fortune-tiger'
  | 'fortune-rabbit'
  | 'gates-olympus'
  | 'plinko';

export interface WarmupStreakState {
  currentDay: number; // 1 to 7
  lastCompletedDate: string | null; // YYYY-MM-DD
  playedDates: string[]; // Distinct YYYY-MM-DD calendar days with bets placed
  claimedDays: number[];
  todayRoundsCount: number;
  todayWageredCents: number;
  rolloverDiscountPct: number;
  firstWinCelebrated: boolean;
}

export interface PlayerState {
  name: string;
  email?: string;
  avatarUrl: string;
  cpfMasked: string;
  phoneDigits?: string;
  pixKey?: string;
  realBalanceCents: number;
  bonusBalanceCents: number;
  soundEnabled: boolean;
  kycApproved: boolean;
  rolloverWageredCents?: number;
  rolloverTargetCents?: number;
  firstDepositClaimed?: boolean;
  depositCount?: number;
  firstActivityAt?: number;
  withdrawAttempted?: boolean;
  isGuestDemo?: boolean;
  totalBetsCount?: number;
  totalWageredAllTimeCents?: number;
  warmupStreak?: WarmupStreakState;
}

export interface LedgerTransaction {
  id: string;
  timestamp: number;
  type: 'deposit' | 'withdrawal' | 'bet' | 'win' | 'bonus';
  game?: string;
  amountCents: number;
  balanceAfterCents: number;
  status: 'completed' | 'pending' | 'failed';
  hash?: string;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  cpfDigits: string;
  cpfMasked: string;
  phoneDigits?: string;
  pixKey: string;
  passwordHash: string;
  avatarUrl: string;
  createdAt: number;
  playerState: PlayerState;
  transactions: LedgerTransaction[];
}

export interface LiveBettor {
  id: string;
  name: string;
  avatar: string;
  betCents: number;
  cashedOutMultiplier?: number;
  cashedOutCents?: number;
  status: 'flying' | 'cashed' | 'crashed';
}

export interface GameInfo {
  id: GameId;
  title: string;
  provider: string;
  category: 'crash' | 'slots' | 'instant' | 'live';
  badge: 'CRASH ATIVO' | 'EM ALTA' | 'NOVO' | 'LUCRO' | 'POPULAR';
  rtp: string;
  volatility: 'Baixa' | 'Média' | 'Alta';
  multiplierPreview: string;
  imageUrl: string;
  featured?: boolean;
}
