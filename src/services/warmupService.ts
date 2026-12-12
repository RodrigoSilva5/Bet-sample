import { PlayerState, WarmupStreakState } from '../types/casino';

export interface WarmupDayMission {
  day: number;
  title: string;
  description: string;
  metric: 'rounds' | 'wager';
  targetValue: number; // rounds count OR wager in cents
  bonusRewardCents: number;
  rolloverBoostPct: number;
}

export const WARMUP_7_DAYS: WarmupDayMission[] = [
  {
    day: 1,
    title: 'Boas-Vindas Ativo',
    description: 'Faça sua 1ª rodada em Slots ou Crash',
    metric: 'rounds',
    targetValue: 1,
    bonusRewardCents: 1000, // +R$ 10,00 bônus
    rolloverBoostPct: 10,
  },
  {
    day: 2,
    title: 'Ritmo de Jogo',
    description: 'Complete 3 rodadas hoje',
    metric: 'rounds',
    targetValue: 3,
    bonusRewardCents: 1000,
    rolloverBoostPct: 10,
  },
  {
    day: 3,
    title: 'Explorador Crash',
    description: 'Aposte R$ 20,00 acumulados hoje',
    metric: 'wager',
    targetValue: 2000,
    bonusRewardCents: 1500,
    rolloverBoostPct: 12,
  },
  {
    day: 4,
    title: 'Sequência Quente',
    description: 'Complete 5 rodadas hoje',
    metric: 'rounds',
    targetValue: 5,
    bonusRewardCents: 2000,
    rolloverBoostPct: 12,
  },
  {
    day: 5,
    title: 'Alta Taxa de Retorno',
    description: 'Aposte R$ 40,00 acumulados hoje',
    metric: 'wager',
    targetValue: 4000,
    bonusRewardCents: 2500,
    rolloverBoostPct: 15,
  },
  {
    day: 6,
    title: 'Reta Final',
    description: 'Complete 8 rodadas hoje',
    metric: 'rounds',
    targetValue: 8,
    bonusRewardCents: 3000,
    rolloverBoostPct: 16,
  },
  {
    day: 7,
    title: 'Aceleração VIP',
    description: 'Aposte R$ 50,00 no Dia 7 para liberar boost máximo',
    metric: 'wager',
    targetValue: 5000,
    bonusRewardCents: 5000,
    rolloverBoostPct: 25,
  },
];

export const REQUIRED_DAYS_FOR_WITHDRAWAL = 7;

/**
 * Contribuição por jogo no motor de rollover:
 * Fortune Tiger e Aviator contribuem com 100% (1.0) do valor apostado.
 * Demais jogos contribuem 0% (0.0) para o cumprimento da trava de liquidez.
 */
export const GAME_ROLLOVER_WEIGHTS: Record<string, number> = {
  'Fortune Tiger': 1.0,
  'fortune-tiger': 1.0,
  slot: 1.0,
  Aviator: 1.0,
  aviator: 1.0,
  Crash: 1.0,
  'Crash Live': 1.0,
  crash: 1.0,
  spaceman: 0,
  Mines: 0,
  'Mines Cyber': 0,
  mines: 0,
  Dice: 0,
  'Quantum Dice': 0,
  dice: 0,
  Plinko: 0,
  'Plinko Cyber': 0,
  plinko: 0,
};

export function getGameRolloverWeight(gameName?: string): number {
  if (!gameName) return 0;
  if (Object.prototype.hasOwnProperty.call(GAME_ROLLOVER_WEIGHTS, gameName)) {
    return GAME_ROLLOVER_WEIGHTS[gameName];
  }
  const normalized = gameName.trim().toLowerCase();
  if (
    normalized === 'fortune tiger' ||
    normalized === 'fortune-tiger' ||
    normalized === 'aviator' ||
    normalized === 'crash' ||
    normalized === 'crash live'
  ) {
    return 1.0;
  }
  return 0;
}

export function getGameRolloverContributionCents(gameName: string | undefined, betAmountCents: number): number {
  if (!Number.isFinite(betAmountCents) || betAmountCents <= 0) return 0;
  const weight = getGameRolloverWeight(gameName);
  return Math.round(betAmountCents * weight);
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createInitialWarmupStreak(): WarmupStreakState {
  return {
    currentDay: 1,
    lastCompletedDate: null,
    playedDates: [],
    claimedDays: [],
    todayRoundsCount: 0,
    todayWageredCents: 0,
    rolloverDiscountPct: 0,
    firstWinCelebrated: false,
  };
}

export function createCompletedTestWarmupStreak(nowMs: number = Date.now()): WarmupStreakState {
  const playedDates: string[] = [];
  for (let offset = REQUIRED_DAYS_FOR_WITHDRAWAL - 1; offset >= 0; offset--) {
    const dayDate = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
    playedDates.push(getLocalDateKey(dayDate));
  }
  const today = playedDates[playedDates.length - 1];
  return {
    currentDay: REQUIRED_DAYS_FOR_WITHDRAWAL,
    lastCompletedDate: today,
    playedDates,
    claimedDays: [1, 2, 3, 4, 5, 6, 7],
    todayRoundsCount: 10,
    todayWageredCents: 5000,
    rolloverDiscountPct: 90,
    firstWinCelebrated: true,
  };
}

export function ensureTestAccountPlayerState(
  player: PlayerState,
  nowMs: number = Date.now()
): PlayerState {
  const completedStreak = createCompletedTestWarmupStreak(nowMs);
  return {
    ...player,
    kycApproved: true,
    firstDepositClaimed: true,
    rolloverWageredCents: 0,
    rolloverTargetCents: 0,
    isGuestDemo: false,
    warmupStreak: completedStreak,
  };
}

/**
 * Normalizes streak state when a new calendar day starts after claiming previous day.
 */
export function normalizeStreakForToday(streak?: WarmupStreakState): WarmupStreakState {
  const base: WarmupStreakState = streak
    ? {
        ...createInitialWarmupStreak(),
        ...streak,
        playedDates: Array.isArray(streak.playedDates) ? [...streak.playedDates] : [],
        claimedDays: Array.isArray(streak.claimedDays) ? [...streak.claimedDays] : [],
      }
    : createInitialWarmupStreak();

  // Preserve legacy progress if player completed a day before playedDates tracking existed
  if (base.playedDates.length === 0 && base.lastCompletedDate) {
    base.playedDates.push(base.lastCompletedDate);
  }

  const today = getLocalDateKey();

  if (base.lastCompletedDate && base.lastCompletedDate !== today) {
    // If previous day was claimed, advance to next day up to 7 and reset daily progress
    if (base.claimedDays.includes(base.currentDay) && base.currentDay < 7) {
      base.currentDay += 1;
      base.todayRoundsCount = 0;
      base.todayWageredCents = 0;
    }
  }
  return base;
}

export function getDistinctDaysPlayed(streak?: WarmupStreakState): number {
  const s = normalizeStreakForToday(streak);
  return s.playedDates.length;
}

export function isRolloverComplete(player: PlayerState): boolean {
  const target = player.rolloverTargetCents || 0;
  const wagered = player.rolloverWageredCents || 0;
  return target === 0 || wagered >= target;
}

export function isBonusWithdrawalUnlocked(
  player: PlayerState,
  isAuthenticated: boolean
): boolean {
  if (!isAuthenticated || !player.firstDepositClaimed) return false;
  return (
    getDistinctDaysPlayed(player.warmupStreak) >= REQUIRED_DAYS_FOR_WITHDRAWAL &&
    isRolloverComplete(player)
  );
}

export function getCurrentDayMission(streak?: WarmupStreakState): WarmupDayMission {
  const s = normalizeStreakForToday(streak);
  return WARMUP_7_DAYS.find((m) => m.day === s.currentDay) || WARMUP_7_DAYS[0];
}

export function getMissionProgress(streak?: WarmupStreakState): {
  mission: WarmupDayMission;
  currentValue: number;
  pct: number;
  isGoalMet: boolean;
  isClaimedToday: boolean;
} {
  const s = normalizeStreakForToday(streak);
  const mission = getCurrentDayMission(s);
  const currentValue =
    mission.metric === 'rounds' ? s.todayRoundsCount : s.todayWageredCents;
  const pct = Math.min(100, Math.round((currentValue / mission.targetValue) * 100));
  const isGoalMet = currentValue >= mission.targetValue;
  const isClaimedToday = s.claimedDays.includes(mission.day);

  return { mission, currentValue, pct, isGoalMet, isClaimedToday };
}

export function recordBetInStreak(
  streak: WarmupStreakState | undefined,
  betAmountCents: number
): WarmupStreakState {
  const s = normalizeStreakForToday(streak);
  const today = getLocalDateKey();
  if (!s.playedDates.includes(today)) {
    s.playedDates = [...s.playedDates, today];
  }
  s.todayRoundsCount += 1;
  s.todayWageredCents += betAmountCents;
  return s;
}

export function claimCurrentMissionDay(player: PlayerState): {
  updatedPlayer: PlayerState;
  mission: WarmupDayMission;
  convertedToReal: boolean;
  rolloverReducedCents: number;
} | null {
  const s = normalizeStreakForToday(player.warmupStreak);
  const { mission, isGoalMet, isClaimedToday } = getMissionProgress(s);

  if (!isGoalMet || isClaimedToday) return null;

  const today = getLocalDateKey();
  const nextPlayedDates = s.playedDates.includes(today) ? s.playedDates : [...s.playedDates, today];
  const nextClaimed = [...s.claimedDays, mission.day];
  const nextDiscountPct = Math.min(90, s.rolloverDiscountPct + mission.rolloverBoostPct);

  // If the player has already made a 1st deposit, accelerate remaining rollover immediately
  let nextReal = player.realBalanceCents;
  let nextBonus = player.bonusBalanceCents + mission.bonusRewardCents;
  let nextRolloverTarget = player.rolloverTargetCents || 0;
  let nextRolloverWagered = player.rolloverWageredCents || 0;
  let rolloverReducedCents = 0;
  let convertedToReal = false;

  if (player.firstDepositClaimed && nextRolloverTarget > 0) {
    const remaining = Math.max(0, nextRolloverTarget - nextRolloverWagered);
    rolloverReducedCents = Math.round((remaining * mission.rolloverBoostPct) / 100);
    nextRolloverTarget = Math.max(nextRolloverWagered, nextRolloverTarget - rolloverReducedCents);

    if (
      nextRolloverWagered >= nextRolloverTarget &&
      nextPlayedDates.length >= REQUIRED_DAYS_FOR_WITHDRAWAL &&
      nextBonus > 0
    ) {
      nextReal += nextBonus;
      nextBonus = 0;
      nextRolloverWagered = 0;
      nextRolloverTarget = 0;
      convertedToReal = true;
    }
  } else if (!player.firstDepositClaimed) {
    // Keep bonus rollover proportional so new bonus reward has transparent 5x rollover
    nextRolloverTarget += mission.bonusRewardCents * 5;
  }

  const nextStreak: WarmupStreakState = {
    ...s,
    lastCompletedDate: today,
    playedDates: nextPlayedDates,
    claimedDays: nextClaimed,
    rolloverDiscountPct: nextDiscountPct,
  };

  return {
    updatedPlayer: {
      ...player,
      realBalanceCents: nextReal,
      bonusBalanceCents: nextBonus,
      rolloverTargetCents: nextRolloverTarget,
      rolloverWageredCents: nextRolloverWagered,
      warmupStreak: nextStreak,
    },
    mission,
    convertedToReal,
    rolloverReducedCents,
  };
}
