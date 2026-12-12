import { Matrix3x3, SpinApiResponse, WinTier, WinTierLabel } from '../game/types';

export interface AuditRoundEntry {
  round_id: string;
  seed_hash: string;
  timestamp: number;
  user_id: string;
  bet_cents: number;
  total_win_cents: number;
  net_cents: number;
  multiplier: number;
  win_tier: WinTier;
  tier_label: WinTierLabel;
  is_win_animation: boolean;
  matrix: Matrix3x3;
  rollover_current_cents: number;
  rollover_target_cents: number;
  rollover_completed: boolean;
  dry_spell_boost_applied: boolean;
  mystery_triggered: boolean;
  mystery_multiplier: number;
  target_rtp: number;
  decay_stage: number;
  volatility_profile: string;
}

export interface SessionSummaryRecord {
  sessionId: string;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  spinsCount: number;
  netCents: number;
  maxConsecutiveLosses: number;
  churnAfterDrySpell: boolean;
}

export interface ActiveSessionTelemetry {
  sessionId: string;
  startedAt: number;
  lastActivityAt: number;
  spinsCount: number;
  consecutiveLosses: number;
  maxConsecutiveLosses: number;
  sessionNetCents: number;
  spinTimestamps: number[];
}

export interface TelemetryDashboardState {
  totalWageredCents: number;
  totalWonCents: number;
  totalSpins: number;
  returnMultSqSum: number;
  highMultiplier15_50Count: number;
  winTierCounts: Record<WinTier, number>;
  drySpellBoostCount: number;
  mysteryTriggerCount: number;
  rolloverInitiatedCount: number;
  rolloverCompletedCount: number;
  completedSessions: SessionSummaryRecord[];
  activeSession: ActiveSessionTelemetry;
  auditLogs: AuditRoundEntry[];
}

export const MONTE_CARLO_BENCHMARK = {
  spins: 2_000_000,
  theoreticalRtpPct: 96.0,
  actualRtpPct: 95.98,
  errorPctPoints: 0.023,
  stdDevMultiplier: 4.37,
  zeroWinRatePct: 70.16,
  hitFrequencyPct: 29.84,
  spike15To50RatePct: 2.39,
  ldwShareOfHitsPct: 62.14,
  maxConsecutiveLosses: 7,
};

export const MONTE_CARLO_DECAY_STAGES = [
  { stage: 1, label: 'Dia 1 (Pré-Depósito)', theoreticalPct: 96.0, actualPct: 95.98, stdDev: 4.37, zeroWinPct: 70.16, spike15To50Pct: 2.39 },
  { stage: 3, label: 'Dia 3 / 1º Depósito', theoreticalPct: 75.0, actualPct: 75.14, stdDev: 3.65, zeroWinPct: 70.89, spike15To50Pct: 1.65 },
  { stage: 5, label: 'Dia 5 / 2º Depósito', theoreticalPct: 55.0, actualPct: 54.93, stdDev: 2.77, zeroWinPct: 71.63, spike15To50Pct: 0.92 },
  { stage: 7, label: 'Dia 7 / 3º+ Depósito', theoreticalPct: 40.0, actualPct: 39.98, stdDev: 1.84, zeroWinPct: 72.14, spike15To50Pct: 0.39 },
] as const;

const MAX_AUDIT_LOGS = 200;
const MAX_COMPLETED_SESSIONS = 100;
const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const DRY_SPELL_CHURN_THRESHOLD = 4;

function makeSessionId(): string {
  return `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createInitialWinTierCounts(): Record<WinTier, number> {
  return {
    NONE: 0,
    LDW: 0,
    NORMAL: 0,
    BIG_WIN: 0,
    MEGA_WIN: 0,
    FULL_SCREEN: 0,
  };
}

export function createFreshActiveSession(now = Date.now()): ActiveSessionTelemetry {
  return {
    sessionId: makeSessionId(),
    startedAt: now,
    lastActivityAt: now,
    spinsCount: 0,
    consecutiveLosses: 0,
    maxConsecutiveLosses: 0,
    sessionNetCents: 0,
    spinTimestamps: [],
  };
}

export function createInitialTelemetryState(now = Date.now()): TelemetryDashboardState {
  return {
    totalWageredCents: 0,
    totalWonCents: 0,
    totalSpins: 0,
    returnMultSqSum: 0,
    highMultiplier15_50Count: 0,
    winTierCounts: createInitialWinTierCounts(),
    drySpellBoostCount: 0,
    mysteryTriggerCount: 0,
    rolloverInitiatedCount: 0,
    rolloverCompletedCount: 0,
    completedSessions: [],
    activeSession: createFreshActiveSession(now),
    auditLogs: [],
  };
}

function getStorageKey(scopeId: string): string {
  return `vortex_telemetry_v1_${scopeId || 'guest'}`;
}

export function loadTelemetryState(scopeId: string): TelemetryDashboardState {
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeId));
    if (!raw) return createInitialTelemetryState();
    const parsed = JSON.parse(raw) as Partial<TelemetryDashboardState>;
    const fresh = createInitialTelemetryState();
    const state: TelemetryDashboardState = {
      totalWageredCents: Number(parsed.totalWageredCents) || 0,
      totalWonCents: Number(parsed.totalWonCents) || 0,
      totalSpins: Number(parsed.totalSpins) || 0,
      returnMultSqSum: Number(parsed.returnMultSqSum) || 0,
      highMultiplier15_50Count: Number(parsed.highMultiplier15_50Count) || 0,
      winTierCounts: {
        ...createInitialWinTierCounts(),
        ...(parsed.winTierCounts || {}),
      },
      drySpellBoostCount: Number(parsed.drySpellBoostCount) || 0,
      mysteryTriggerCount: Number(parsed.mysteryTriggerCount) || 0,
      rolloverInitiatedCount: Number(parsed.rolloverInitiatedCount) || 0,
      rolloverCompletedCount: Number(parsed.rolloverCompletedCount) || 0,
      completedSessions: Array.isArray(parsed.completedSessions) ? parsed.completedSessions : [],
      activeSession: parsed.activeSession
        ? {
            ...fresh.activeSession,
            ...parsed.activeSession,
            spinTimestamps: Array.isArray(parsed.activeSession.spinTimestamps)
              ? parsed.activeSession.spinTimestamps
              : [],
          }
        : fresh.activeSession,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
    return finalizeActiveSessionIfNeeded(state, false);
  } catch {
    return createInitialTelemetryState();
  }
}

export function saveTelemetryState(scopeId: string, state: TelemetryDashboardState): void {
  try {
    window.localStorage.setItem(getStorageKey(scopeId), JSON.stringify(state));
  } catch {
    // Ignore localStorage quota issues
  }
}

export function computeSpinVelocityPerMin(spinTimestamps: number[], now = Date.now()): number {
  const recent = spinTimestamps.filter((ts) => now - ts <= 60_000);
  if (recent.length === 0) return 0;
  if (recent.length === 1) return 1;
  const elapsedMs = Math.max(5_000, now - recent[0]);
  return Number(((recent.length / elapsedMs) * 60_000).toFixed(1));
}

export function finalizeActiveSessionIfNeeded(
  state: TelemetryDashboardState,
  force = false,
  now = Date.now()
): TelemetryDashboardState {
  const active = state.activeSession;
  if (active.spinsCount <= 0) {
    return state;
  }

  const idleMs = now - active.lastActivityAt;
  if (!force && idleMs < SESSION_IDLE_TIMEOUT_MS) {
    return state;
  }

  const summary: SessionSummaryRecord = {
    sessionId: active.sessionId,
    startedAt: active.startedAt,
    endedAt: active.lastActivityAt,
    durationMs: Math.max(1000, active.lastActivityAt - active.startedAt),
    spinsCount: active.spinsCount,
    netCents: active.sessionNetCents,
    maxConsecutiveLosses: active.maxConsecutiveLosses,
    churnAfterDrySpell: active.consecutiveLosses >= DRY_SPELL_CHURN_THRESHOLD,
  };

  return {
    ...state,
    completedSessions: [summary, ...state.completedSessions].slice(0, MAX_COMPLETED_SESSIONS),
    activeSession: createFreshActiveSession(now),
  };
}

export function recordSpinTelemetry(
  prevState: TelemetryDashboardState,
  response: SpinApiResponse,
  now = Date.now()
): TelemetryDashboardState {
  const state = finalizeActiveSessionIfNeeded(prevState, false, now);

  const betCents = Math.max(0, Math.round(response.betCents || 0));
  const winCents = Math.max(0, Math.round(response.totalWinCents || 0));
  const netCents = winCents - betCents;
  const mult = betCents > 0 ? winCents / betCents : 0;
  const isHighSpike = mult >= 15 && mult <= 50;
  const winTier: WinTier =
    response.payout?.win_tier ??
    (winCents === 0 ? 'NONE' : winCents < betCents ? 'LDW' : 'NORMAL');
  const tierLabel: WinTierLabel =
    response.payout?.tier_label ?? (winTier === 'LDW' ? 'LOW_WIN' : winTier);
  const isWinAnimation = response.payout?.is_win_animation ?? winCents > 0;
  const isTotalLoss = winCents === 0;

  const nextConsecutiveLosses = isTotalLoss ? state.activeSession.consecutiveLosses + 1 : 0;
  const nextMaxConsecutiveLosses = Math.max(
    state.activeSession.maxConsecutiveLosses,
    nextConsecutiveLosses
  );
  const nextTimestamps = [...state.activeSession.spinTimestamps, now].filter(
    (ts) => now - ts <= 60_000
  );

  const mysteryTriggered = Boolean(response.mysteryReveal?.triggered);
  const drySpellBoostApplied = Boolean(response.telemetry?.dry_spell_boost_applied);

  const auditEntry: AuditRoundEntry = {
    round_id: response.round_id || response.spinId || `rnd_${now.toString(36)}`,
    seed_hash: response.audit?.seed_hash || 'sha256_local_csprng',
    timestamp: response.audit?.timestamp || now,
    user_id: response.user_id || 'guest',
    bet_cents: betCents,
    total_win_cents: winCents,
    net_cents: netCents,
    multiplier: Math.round(mult * 100) / 100,
    win_tier: winTier,
    tier_label: tierLabel,
    is_win_animation: isWinAnimation,
    matrix: response.finalMatrix,
    rollover_current_cents: Math.round((response.wallet_state?.rollover_current || 0) * 100),
    rollover_target_cents: Math.round((response.wallet_state?.rollover_target || 0) * 100),
    rollover_completed: Boolean(response.wallet_state?.rollover_completed),
    dry_spell_boost_applied: drySpellBoostApplied,
    mystery_triggered: mysteryTriggered,
    mystery_multiplier: response.mysteryReveal?.globalMultiplier || 1,
    target_rtp: Number(response.audit?.target_rtp) || 0.96,
    decay_stage: Number(response.audit?.decay_stage) || 1,
    volatility_profile: response.audit?.volatility_profile || 'HIGH_VARIANCE',
  };

  return {
    ...state,
    totalWageredCents: state.totalWageredCents + betCents,
    totalWonCents: state.totalWonCents + winCents,
    totalSpins: state.totalSpins + 1,
    returnMultSqSum: (state.returnMultSqSum || 0) + mult * mult,
    highMultiplier15_50Count: (state.highMultiplier15_50Count || 0) + (isHighSpike ? 1 : 0),
    winTierCounts: {
      ...state.winTierCounts,
      [winTier]: (state.winTierCounts[winTier] || 0) + 1,
    },
    drySpellBoostCount: state.drySpellBoostCount + (drySpellBoostApplied ? 1 : 0),
    mysteryTriggerCount: state.mysteryTriggerCount + (mysteryTriggered ? 1 : 0),
    activeSession: {
      ...state.activeSession,
      lastActivityAt: now,
      spinsCount: state.activeSession.spinsCount + 1,
      consecutiveLosses: nextConsecutiveLosses,
      maxConsecutiveLosses: nextMaxConsecutiveLosses,
      sessionNetCents: state.activeSession.sessionNetCents + netCents,
      spinTimestamps: nextTimestamps,
    },
    auditLogs: [auditEntry, ...state.auditLogs].slice(0, MAX_AUDIT_LOGS),
  };
}

export function recordRolloverInitiated(state: TelemetryDashboardState): TelemetryDashboardState {
  return {
    ...state,
    rolloverInitiatedCount: state.rolloverInitiatedCount + 1,
  };
}

export function recordRolloverCompleted(state: TelemetryDashboardState): TelemetryDashboardState {
  return {
    ...state,
    rolloverCompletedCount: state.rolloverCompletedCount + 1,
    rolloverInitiatedCount: Math.max(state.rolloverInitiatedCount, state.rolloverCompletedCount + 1),
  };
}

export interface TelemetryKpis {
  ggrCents: number;
  totalWageredCents: number;
  totalWonCents: number;
  observedRtpPct: number;
  totalSpins: number;
  spinStdDev: number;
  zeroWinRatePct: number;
  highMultiplierCount: number;
  highMultiplierRatePct: number;
  avgSessionMinutes: number;
  avgSpinsPerSession: number;
  totalSessionsCount: number;
  currentSpinVelocity: number;
  consecutiveLosses: number;
  maxConsecutiveLosses: number;
  sessionNetCents: number;
  rolloverCompletionRatePct: number;
  rolloverInitiatedCount: number;
  rolloverCompletedCount: number;
  churnAfterDrySpellPct: number;
  drySpellChurnCount: number;
  hitFrequencyPct: number;
  ldwShareOfHitsPct: number;
  ldwCount: number;
  drySpellBoostCount: number;
  mysteryTriggerCount: number;
}

export function getTelemetryKpis(state: TelemetryDashboardState, now = Date.now()): TelemetryKpis {
  const ggrCents = state.totalWageredCents - state.totalWonCents;
  const observedRtpRatio =
    state.totalWageredCents > 0 ? state.totalWonCents / state.totalWageredCents : 0;
  const observedRtpPct = observedRtpRatio * 100;

  const meanMult = state.totalSpins > 0 ? observedRtpRatio : 0;
  const meanSq = state.totalSpins > 0 ? (state.returnMultSqSum || 0) / state.totalSpins : 0;
  const spinStdDev =
    state.totalSpins > 0 ? Math.sqrt(Math.max(0, meanSq - meanMult * meanMult)) : 0;

  const sessionsWithActivity: { durationMs: number; spinsCount: number; churnAfterDrySpell: boolean }[] = [
    ...state.completedSessions,
  ];
  if (state.activeSession.spinsCount > 0) {
    sessionsWithActivity.push({
      durationMs: Math.max(1000, state.activeSession.lastActivityAt - state.activeSession.startedAt),
      spinsCount: state.activeSession.spinsCount,
      churnAfterDrySpell: false,
    });
  }

  const totalSessionsCount = sessionsWithActivity.length;
  const avgSessionMinutes =
    totalSessionsCount > 0
      ? sessionsWithActivity.reduce((acc, s) => acc + s.durationMs, 0) / totalSessionsCount / 60_000
      : 0;
  const avgSpinsPerSession =
    totalSessionsCount > 0
      ? sessionsWithActivity.reduce((acc, s) => acc + s.spinsCount, 0) / totalSessionsCount
      : 0;

  const drySpellChurnCount = state.completedSessions.filter((s) => s.churnAfterDrySpell).length;
  const churnAfterDrySpellPct =
    state.completedSessions.length > 0
      ? (drySpellChurnCount / state.completedSessions.length) * 100
      : 0;

  const rolloverCompletionRatePct =
    state.rolloverInitiatedCount > 0
      ? Math.min(100, (state.rolloverCompletedCount / state.rolloverInitiatedCount) * 100)
      : 0;

  const ldwCount = state.winTierCounts.LDW || 0;
  const totalHits =
    ldwCount +
    (state.winTierCounts.NORMAL || 0) +
    (state.winTierCounts.BIG_WIN || 0) +
    (state.winTierCounts.MEGA_WIN || 0) +
    (state.winTierCounts.FULL_SCREEN || 0);

  const hitFrequencyPct = state.totalSpins > 0 ? (totalHits / state.totalSpins) * 100 : 0;
  const zeroWinCount = state.winTierCounts.NONE || 0;
  const zeroWinRatePct = state.totalSpins > 0 ? (zeroWinCount / state.totalSpins) * 100 : 0;
  const highMultiplierCount = state.highMultiplier15_50Count || 0;
  const highMultiplierRatePct =
    state.totalSpins > 0 ? (highMultiplierCount / state.totalSpins) * 100 : 0;
  const ldwShareOfHitsPct = totalHits > 0 ? (ldwCount / totalHits) * 100 : 0;

  return {
    ggrCents,
    totalWageredCents: state.totalWageredCents,
    totalWonCents: state.totalWonCents,
    observedRtpPct,
    totalSpins: state.totalSpins,
    spinStdDev,
    zeroWinRatePct,
    highMultiplierCount,
    highMultiplierRatePct,
    avgSessionMinutes,
    avgSpinsPerSession,
    totalSessionsCount,
    currentSpinVelocity: computeSpinVelocityPerMin(state.activeSession.spinTimestamps, now),
    consecutiveLosses: state.activeSession.consecutiveLosses,
    maxConsecutiveLosses: state.activeSession.maxConsecutiveLosses,
    sessionNetCents: state.activeSession.sessionNetCents,
    rolloverCompletionRatePct,
    rolloverInitiatedCount: state.rolloverInitiatedCount,
    rolloverCompletedCount: state.rolloverCompletedCount,
    churnAfterDrySpellPct,
    drySpellChurnCount,
    hitFrequencyPct,
    ldwShareOfHitsPct,
    ldwCount,
    drySpellBoostCount: state.drySpellBoostCount,
    mysteryTriggerCount: state.mysteryTriggerCount,
  };
}
