import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ActiveTab, GameId, PlayerState, LedgerTransaction, UserAccount } from './types/casino';
import { Header } from './components/Header';
import { BottomNav, BottomNavKey } from './components/BottomNav';
import { HomeLobby } from './components/HomeLobby';
import { MenuDrawer } from './components/MenuDrawer';
import { CrashArena } from './components/CrashArena';
import { SlotGame } from './components/SlotGame';
import { XmasGuardiansGame } from './components/XmasGuardiansGame';
import { WalletView } from './components/WalletView';
import { DepositModal } from './components/DepositModal';
import { PWAInstallModal } from './components/PWAInstallModal';
import { AuthModal } from './components/AuthModal';
import { ProfileModal } from './components/ProfileModal';
import { WelcomeWinModal } from './components/WelcomeWinModal';
import { SpecialLinkWelcomeModal } from './components/SpecialLinkWelcomeModal';
import { GuestConversionModal } from './components/GuestConversionModal';
import { AnalyticsAuditModal } from './components/AnalyticsAuditModal';
import { ToastContainer, ToastItem } from './components/Toast';
import { OfflineIndicator } from './components/OfflineIndicator';
import { formatBRL } from './utils/provablyFair';
import { computeDaysElapsedFromTimestamps, resolveDynamicRtpState } from './utils/rtpPolicy';
import { sound } from './utils/audio';
import { checkPixStatus } from './services/panteraPay';
import { SpinApiResponse, SpinContextSnapshot } from './game/types';
import {
  getCurrentAccount,
  getGuestTrialState,
  hasSeenSpecialLinkWelcome,
  logoutAccount,
  markSpecialLinkWelcomeSeen,
  saveGuestTrialState,
  saveUserPlayerAndTransactions,
  updateAccountPayerDetails,
} from './services/authStorage';
import {
  BONUS_WAGERING_MULTIPLIER,
  claimCurrentMissionDay,
  getDistinctDaysPlayed,
  getGameRolloverContributionCents,
  getMissionProgress,
  GUEST_ENTRY_BONUS_CENTS,
  processGuestBetConversion,
  recordBetInStreak,
  REGISTRATION_BONUS_CENTS,
  REQUIRED_DAYS_FOR_WITHDRAWAL,
} from './services/warmupService';
import { getOrInitSpecialOfferExpiresAt } from './services/guestConversion';
import {
  computeSpinVelocityPerMin,
  createInitialTelemetryState,
  finalizeActiveSessionIfNeeded,
  loadTelemetryState,
  recordRolloverCompleted,
  recordRolloverInitiated,
  recordSpinTelemetry,
  saveTelemetryState,
  TelemetryDashboardState,
} from './services/telemetryService';

interface PendingPixDeposit {
  transactionId: string;
  amountCents: number;
  createdAt: number;
  expiresAt?: string;
}

const PENDING_PIX_TTL_MS = 60 * 60 * 1000;

function readPendingPixDeposits(scopeId: string): PendingPixDeposit[] {
  try {
    const raw = window.localStorage.getItem(`vortex_pending_pix_${scopeId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (item): item is PendingPixDeposit =>
        Boolean(item) &&
        typeof item.transactionId === 'string' &&
        item.transactionId.length > 0 &&
        typeof item.amountCents === 'number' &&
        item.amountCents > 0 &&
        typeof item.createdAt === 'number' &&
        now - item.createdAt < PENDING_PIX_TTL_MS
    );
  } catch {
    return [];
  }
}

function writePendingPixDeposits(scopeId: string, list: PendingPixDeposit[]): void {
  try {
    if (list.length === 0) {
      window.localStorage.removeItem(`vortex_pending_pix_${scopeId}`);
    } else {
      window.localStorage.setItem(`vortex_pending_pix_${scopeId}`, JSON.stringify(list));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  // 1. LOCALSTORAGE ACCOUNT SESSION & GUEST TRIAL STATE
  const [currentAccount, setCurrentAccount] = useState<UserAccount | null>(() => getCurrentAccount());
  const [player, setPlayer] = useState<PlayerState>(() => {
    const acc = getCurrentAccount();
    return acc ? acc.playerState : getGuestTrialState().player;
  });
  const [transactions, setTransactions] = useState<LedgerTransaction[]>(() => {
    const acc = getCurrentAccount();
    return acc ? acc.transactions : getGuestTrialState().transactions;
  });

  const isAuthenticated = Boolean(currentAccount);
  const storageScopeId = currentAccount?.id || 'guest';
  const playerRef = useRef<PlayerState>(player);
  playerRef.current = player;

  const [pendingPixDeposits, setPendingPixDeposits] = useState<PendingPixDeposit[]>(() =>
    readPendingPixDeposits(getCurrentAccount()?.id || 'guest')
  );
  const creditedPixIdsRef = useRef<Set<string>>(new Set());

  const [telemetry, setTelemetry] = useState<TelemetryDashboardState>(() =>
    loadTelemetryState(getCurrentAccount()?.id || 'guest')
  );
  const telemetryRef = useRef<TelemetryDashboardState>(telemetry);
  telemetryRef.current = telemetry;

  // Sync credited transaction IDs from ledger & reload pending PIX list when account switches
  useEffect(() => {
    for (const tx of transactions) {
      if (tx.id.startsWith('pix_')) {
        creditedPixIdsRef.current.add(tx.id.slice(4));
      }
    }
  }, [transactions]);

  useEffect(() => {
    setPendingPixDeposits(readPendingPixDeposits(storageScopeId));
    setTelemetry(loadTelemetryState(storageScopeId));
  }, [storageScopeId]);

  useEffect(() => {
    saveTelemetryState(storageScopeId, telemetry);
  }, [storageScopeId, telemetry]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      const finalized = finalizeActiveSessionIfNeeded(telemetryRef.current, true);
      saveTelemetryState(storageScopeId, finalized);
    };
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [storageScopeId]);

  useEffect(() => {
    writePendingPixDeposits(storageScopeId, pendingPixDeposits);
  }, [storageScopeId, pendingPixDeposits]);

  // Persist changes to authenticated account OR guest trial state
  useEffect(() => {
    if (currentAccount) {
      saveUserPlayerAndTransactions(currentAccount.id, player, transactions);
    } else {
      saveGuestTrialState(player, transactions);
    }
  }, [currentAccount, player, transactions]);

  // Sync audio mute state
  useEffect(() => {
    sound.setMuted(!player.soundEnabled);
  }, [player.soundEnabled]);

  // 2. TOAST NOTIFICATIONS SYSTEM
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = (toast: Omit<ToastItem, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newToast: ToastItem = { ...toast, id };
    setToasts((prev) => [newToast, ...prev.slice(0, 3)]);

    const duration = toast.durationMs || 3500;
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // 3. NAVIGATION & MODALS STATE
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [activeGame, setActiveGame] = useState<GameId | null>(null);

  const [depositModalOpen, setDepositModalOpen] = useState<boolean>(false);
  const [pwaModalOpen, setPwaModalOpen] = useState<boolean>(false);
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [analyticsModalOpen, setAnalyticsModalOpen] = useState<boolean>(false);
  const [menuDrawerOpen, setMenuDrawerOpen] = useState<boolean>(false);
  const [searchFocusNonce, setSearchFocusNonce] = useState<number>(0);
  const [auditToken, setAuditToken] = useState<string | null>(null);
  const [_testAccountToken, setTestAccountToken] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAnalyticsModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [pendingActionAfterAuth, setPendingActionAfterAuth] = useState<'deposit' | null>(null);

  const [welcomeWinModal, setWelcomeWinModal] = useState<{
    open: boolean;
    lastWinCents: number;
  }>({ open: false, lastWinCents: 0 });
  const [guestConversionModal, setGuestConversionModal] = useState<{
    open: boolean;
    mode: 'three_rounds' | 'zero_balance';
  }>({ open: false, mode: 'three_rounds' });
  const [specialLinkModalOpen, setSpecialLinkModalOpen] = useState<boolean>(false);
  const [offerExpiresAtMs] = useState<number>(() => getOrInitSpecialOfferExpiresAt());
  const [balanceHighlight, setBalanceHighlight] = useState<{
    amountCents: number;
    label: string;
  } | null>(null);
  const balanceHighlightTimerRef = useRef<number | null>(null);

  const triggerBalanceHighlight = useCallback((amountCents: number, label: string) => {
    setBalanceHighlight({ amountCents, label });
    if (balanceHighlightTimerRef.current) {
      window.clearTimeout(balanceHighlightTimerRef.current);
    }
    balanceHighlightTimerRef.current = window.setTimeout(() => {
      setBalanceHighlight(null);
      balanceHighlightTimerRef.current = null;
    }, 6500);
  }, []);

  useEffect(() => {
    return () => {
      if (balanceHighlightTimerRef.current) {
        window.clearTimeout(balanceHighlightTimerRef.current);
      }
    };
  }, []);

  // First-access special-link welcome onboarding & automatic R$ 50,00 visual notification
  useEffect(() => {
    if (currentAccount || hasSeenSpecialLinkWelcome()) return;
    markSpecialLinkWelcomeSeen();
    setSpecialLinkModalOpen(true);
    triggerBalanceHighlight(GUEST_ENTRY_BONUS_CENTS, '+R$ 50');
    showToast({
      type: 'success',
      title: 'Bônus de Link Especial Ativado!',
      message: `Você ganhou ${formatBRL(
        GUEST_ENTRY_BONUS_CENTS
      )} para jogar grátis agora! Cadastre-se para ganhar +${formatBRL(REGISTRATION_BONUS_CENTS)}.`,
      actionLabel: 'Ganhar +R$ 100',
      onAction: () => {
        setSpecialLinkModalOpen(false);
        openAuth('register');
      },
      durationMs: 6000,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAuth = (mode: 'login' | 'register', pending: 'deposit' | null = null) => {
    setAuthMode(mode);
    setPendingActionAfterAuth(pending);
    setAuthModalOpen(true);
  };

  const handleAuthSuccess = (account: UserAccount, mode: 'login' | 'register', serverToken?: string) => {
    setCurrentAccount(account);
    setPlayer(account.playerState);
    setTransactions(account.transactions);
    setTestAccountToken(serverToken || null);
    setAuthModalOpen(false);
    setSpecialLinkModalOpen(false);
    setWelcomeWinModal({ open: false, lastWinCents: 0 });
    setGuestConversionModal({ open: false, mode: 'three_rounds' });

    if (mode === 'register') {
      triggerBalanceHighlight(REGISTRATION_BONUS_CENTS, '+R$ 100');
      showToast({
        type: 'success',
        title: `Cadastro Concluído! +${formatBRL(REGISTRATION_BONUS_CENTS)} Liberado!`,
        message: `Bem-vindo(a), ${account.name}! Somamos +${formatBRL(
          REGISTRATION_BONUS_CENTS
        )} ao seu saldo. Total em conta: ${formatBRL(
          account.playerState.bonusBalanceCents + account.playerState.realBalanceCents
        )}.`,
        durationMs: 5500,
      });
    } else {
      showToast({
        type: 'success',
        title: 'Login Realizado!',
        message: `Que bom ver você de volta, ${account.name}!`,
        durationMs: 4200,
      });
    }

    if (pendingActionAfterAuth === 'deposit') {
      setTimeout(() => setDepositModalOpen(true), 250);
    }
    setPendingActionAfterAuth(null);
  };

  const handleLogout = () => {
    logoutAccount();
    setTestAccountToken(null);
    setCurrentAccount(null);
    const guestState = getGuestTrialState();
    setPlayer(guestState.player);
    setTransactions(guestState.transactions);
    setProfileModalOpen(false);
    showToast({
      type: 'info',
      title: 'Sessão Encerrada',
      message: 'Você saiu da sua conta. Seus dados continuam salvos neste dispositivo.',
      durationMs: 3000,
    });
  };

  const handleOpenDeposit = () => {
    if (!isAuthenticated) {
      showToast({
        type: 'info',
        title: 'Crie Sua Conta em Segundos',
        message: 'Cadastre-se para salvar seu bônus e gerar seu depósito PIX com Multiplicador 5X.',
        durationMs: 3500,
      });
      openAuth('register', 'deposit');
      return;
    }
    setDepositModalOpen(true);
  };

  // Called when playable balance is insufficient to cover a bet
  const handleRequireDeposit = () => {
    if (!isAuthenticated) {
      setGuestConversionModal({ open: true, mode: 'zero_balance' });
      showToast({
        type: 'info',
        title: `Libere +${formatBRL(REGISTRATION_BONUS_CENTS)} Grátis!`,
        message: 'Crie sua conta em segundos para continuar jogando sem precisar depositar antes.',
        actionLabel: 'Ganhar +R$ 100',
        onAction: () => {
          setGuestConversionModal({ open: false, mode: 'zero_balance' });
          openAuth('register');
        },
        durationMs: 4500,
      });
      return;
    }

    showToast({
      type: 'warning',
      title: 'Saldo Insuficiente',
      message: 'Faça um depósito via PIX para continuar jogando com Multiplicador 5X!',
      actionLabel: 'Depositar PIX',
      onAction: () => setDepositModalOpen(true),
      durationMs: 4500,
    });
    setDepositModalOpen(true);
  };

  const handleClaimWarmupDay = () => {
    const result = claimCurrentMissionDay(player);
    if (!result) {
      showToast({
        type: 'info',
        title: 'Missão em Andamento',
        message: 'Complete a meta de rodadas ou apostas de hoje para resgatar sua recompensa!',
        durationMs: 3000,
      });
      return;
    }

    sound.playWin();
    setPlayer(result.updatedPlayer);

    const bonusTx: LedgerTransaction = {
      id: `tr7_${Date.now().toString(36)}`,
      timestamp: Date.now(),
      type: 'bonus',
      game: `Trilha Dia ${result.mission.day}`,
      amountCents: result.mission.bonusRewardCents,
      balanceAfterCents:
        result.updatedPlayer.realBalanceCents + result.updatedPlayer.bonusBalanceCents,
      status: 'completed',
    };
    setTransactions((prev) => [bonusTx, ...prev]);

    if (result.convertedToReal) {
      setTelemetry((prev) => recordRolloverCompleted(prev));
      showToast({
        type: 'success',
        title: 'Saque do Bônus Liberado!',
        message: `Dia ${result.mission.day} resgatado e seu bônus foi convertido em Saldo Real sacável!`,
        durationMs: 5000,
      });
    } else if (result.rolloverReducedCents > 0) {
      showToast({
        type: 'success',
        title: `Dia ${result.mission.day} Resgatado!`,
        message: `+${formatBRL(result.mission.bonusRewardCents)} em bônus e -${formatBRL(
          result.rolloverReducedCents
        )} adiantados na meta para liberar o saque!`,
        durationMs: 4500,
      });
    } else {
      showToast({
        type: 'success',
        title: `Dia ${result.mission.day} Concluído!`,
        message: `+${formatBRL(result.mission.bonusRewardCents)} em bônus! Faça seu 1º PIX para acelerar a liberação do saque na Carteira.`,
        actionLabel: isAuthenticated ? 'Depositar PIX' : 'Criar Conta',
        onAction: () => {
          if (isAuthenticated) setDepositModalOpen(true);
          else openAuth('register', 'deposit');
        },
        durationMs: 5000,
      });
    }
  };

  // Playable balance passed to games combines realBalance + bonusBalance
  const gamePlayer: PlayerState = {
    ...player,
    realBalanceCents: player.realBalanceCents + player.bonusBalanceCents,
  };

  // Balance & Ledger logging (supports real + bonus playable pool + 7-day trail)
  const handleUpdateBalance = (
    newPlayableCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => {
    const basePlayer = playerRef.current;
    const currentPlayable = basePlayer.realBalanceCents + basePlayer.bonusBalanceCents;
    const clampedTarget = Math.max(0, newPlayableCents);
    const delta = clampedTarget - currentPlayable;

    let nextReal = basePlayer.realBalanceCents;
    let nextBonus = basePlayer.bonusBalanceCents;

    if (delta < 0) {
      const spend = Math.abs(delta);
      if (nextReal >= spend) {
        nextReal -= spend;
      } else {
        const remaining = spend - nextReal;
        nextReal = 0;
        nextBonus = Math.max(0, nextBonus - remaining);
      }
    } else if (delta > 0) {
      // Guest/bonus-only play keeps promotional winnings in bonusBalance until converted via rollover;
      // real-money deposits & real play credit realBalanceCents.
      if (!isAuthenticated || (!basePlayer.firstDepositClaimed && basePlayer.realBalanceCents === 0)) {
        nextBonus += delta;
      } else {
        nextReal += delta;
      }
    }

    let nextStreak = basePlayer.warmupStreak;
    let nextRolloverTarget = basePlayer.rolloverTargetCents || 0;
    let triggerFirstWinCelebration = false;
    let flashRewardedCents = 0;
    let shouldPromptThreeRounds = false;

    if (logItem?.type === 'bet') {
      const prevGoalMet = getMissionProgress(nextStreak).isGoalMet;
      nextStreak = recordBetInStreak(nextStreak, logItem.amountCents);
      const nowProgress = getMissionProgress(nextStreak);
      if (!prevGoalMet && nowProgress.isGoalMet && !nowProgress.isClaimedToday) {
        showToast({
          type: 'success',
          title: `Missão Dia ${nowProgress.mission.day} Pronta!`,
          message: `Toque para resgatar +${formatBRL(nowProgress.mission.bonusRewardCents)} em bônus na sua Carteira.`,
          actionLabel: 'Resgatar',
          onAction: () => setActiveTab('wallet'),
          durationMs: 4500,
        });
      }

      if (!isAuthenticated) {
        const conversion = processGuestBetConversion(
          {
            ...basePlayer,
            realBalanceCents: nextReal,
            bonusBalanceCents: nextBonus,
            rolloverTargetCents: nextRolloverTarget,
            warmupStreak: nextStreak,
          },
          false
        );
        nextBonus = conversion.updatedPlayer.bonusBalanceCents;
        nextRolloverTarget = conversion.updatedPlayer.rolloverTargetCents || nextRolloverTarget;
        nextStreak = conversion.updatedPlayer.warmupStreak;
        flashRewardedCents = conversion.flashRewardedCents;
        shouldPromptThreeRounds = conversion.shouldPromptThreeRounds;
      }
    }

    const distinctDaysPlayed = getDistinctDaysPlayed(nextStreak);
    let nextRolloverWagered = basePlayer.rolloverWageredCents || 0;
    const rolloverTarget = nextRolloverTarget;
    let unlockedBonus = false;
    let remainingDaysAfterRollover = 0;

    if (logItem?.type === 'bet' && rolloverTarget > 0 && nextBonus > 0) {
      const rolloverContribution = getGameRolloverContributionCents(
        logItem.game,
        logItem.amountCents
      );
      if (rolloverContribution > 0) {
        const prevRolloverMet = nextRolloverWagered >= rolloverTarget;
        nextRolloverWagered += rolloverContribution;
        const nowRolloverMet = nextRolloverWagered >= rolloverTarget;

        // Only convert bonus into real withdrawable cash once registered, 1st deposit done,
        // 100% of rollover met, AND played on at least 7 distinct calendar days.
        if (isAuthenticated && basePlayer.firstDepositClaimed && nowRolloverMet) {
          if (distinctDaysPlayed >= REQUIRED_DAYS_FOR_WITHDRAWAL) {
            nextReal += nextBonus;
            nextBonus = 0;
            unlockedBonus = true;
          } else if (!prevRolloverMet) {
            remainingDaysAfterRollover = REQUIRED_DAYS_FOR_WITHDRAWAL - distinctDaysPlayed;
          }
        }
      }
    }

    if (
      logItem?.type === 'win' &&
      !isAuthenticated &&
      nextStreak &&
      !nextStreak.firstWinCelebrated
    ) {
      nextStreak = { ...nextStreak, firstWinCelebrated: true };
      triggerFirstWinCelebration = true;
    }

    const nextPlayerSnapshot: PlayerState = {
      ...basePlayer,
      realBalanceCents: nextReal,
      bonusBalanceCents: nextBonus,
      rolloverWageredCents: unlockedBonus ? 0 : nextRolloverWagered,
      rolloverTargetCents: unlockedBonus ? 0 : nextRolloverTarget,
      warmupStreak: nextStreak,
    };
    playerRef.current = nextPlayerSnapshot;
    setPlayer(nextPlayerSnapshot);

    if (flashRewardedCents > 0) {
      triggerBalanceHighlight(flashRewardedCents, '+R$ 10');
      showToast({
        type: 'success',
        title: 'Missão Relâmpago Concluída!',
        message: `Você fez sua 1ª jogada e ganhou +${formatBRL(flashRewardedCents)} extras no saldo!`,
        durationMs: 4500,
      });
    }

    if (unlockedBonus) {
      setTelemetry((prev) => recordRolloverCompleted(prev));
      showToast({
        type: 'success',
        title: 'Saque do Bônus Liberado!',
        message: 'Seu saldo de bônus foi convertido para Saldo Real sacável!',
        durationMs: 4500,
      });
    } else if (remainingDaysAfterRollover > 0) {
      showToast({
        type: 'info',
        title: 'Meta de Jogadas Concluída!',
        message: `Falta jogar em mais ${remainingDaysAfterRollover} ${
          remainingDaysAfterRollover === 1 ? 'dia diferente' : 'dias diferentes'
        } para liberar o saque do bônus.`,
        durationMs: 4500,
      });
    }

    if (triggerFirstWinCelebration && logItem) {
      setTimeout(() => {
        setWelcomeWinModal({ open: true, lastWinCents: logItem.amountCents });
      }, 650);
    } else if (shouldPromptThreeRounds && !isAuthenticated) {
      setTimeout(() => {
        setGuestConversionModal((prev) =>
          prev.open ? prev : { open: true, mode: 'three_rounds' }
        );
      }, 700);
    }

    if (logItem || flashRewardedCents > 0) {
      const addedTxs: LedgerTransaction[] = [];
      if (flashRewardedCents > 0) {
        addedTxs.push({
          id: `flash_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          timestamp: Date.now(),
          type: 'bonus',
          game: 'Missão Relâmpago · 1ª Jogada',
          amountCents: flashRewardedCents,
          balanceAfterCents: nextReal + nextBonus,
          status: 'completed',
        });
      }
      if (logItem) {
        addedTxs.push({
          id: `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          timestamp: Date.now(),
          type: logItem.type,
          game: logItem.game,
          amountCents: logItem.amountCents,
          balanceAfterCents: nextReal + nextBonus,
          status: 'completed',
        });
      }
      setTransactions((prev) => [...addedTxs, ...prev]);

      if (
        logItem?.type === 'win' &&
        logItem.game !== 'Fortune Tiger' &&
        logItem.game !== 'Xmas Guardians Megaways' &&
        logItem.game !== 'Aviator' &&
        logItem.game !== 'Crash Live'
      ) {
        showToast({
          type: 'success',
          title: 'Vitória Confirmada!',
          message: `Você ganhou +${formatBRL(logItem.amountCents)} em ${logItem.game}!`,
          durationMs: 3200,
        });
      }
    }
  };

  const handlePendingPixCreated = useCallback((pending: {
    transactionId: string;
    amountCents: number;
    expiresAt?: string;
  }) => {
    setPendingPixDeposits((prev) => {
      const filtered = prev.filter((item) => item.transactionId !== pending.transactionId);
      return [
        {
          transactionId: pending.transactionId,
          amountCents: pending.amountCents,
          createdAt: Date.now(),
          expiresAt: pending.expiresAt,
        },
        ...filtered,
      ].slice(0, 5);
    });
  }, []);

  const handleDepositConfirm = useCallback(
    (amountCents: number, transactionId?: string) => {
      if (transactionId) {
        if (creditedPixIdsRef.current.has(transactionId)) {
          setPendingPixDeposits((prev) => prev.filter((item) => item.transactionId !== transactionId));
          return;
        }
        creditedPixIdsRef.current.add(transactionId);
        setPendingPixDeposits((prev) => prev.filter((item) => item.transactionId !== transactionId));
      }

      const bonusCredited = amountCents * 4;
      let computedBalanceAfter =
        playerRef.current.realBalanceCents +
        amountCents +
        playerRef.current.bonusBalanceCents +
        bonusCredited;

      setPlayer((prev) => {
        const newBal = prev.realBalanceCents + amountCents;
        const newBonus = prev.bonusBalanceCents + bonusCredited;
        const discountPct = prev.warmupStreak?.rolloverDiscountPct || 0;
        const rawAddedRollover = bonusCredited * BONUS_WAGERING_MULTIPLIER;
        const discountedAddedRollover = Math.round(rawAddedRollover * (1 - discountPct / 100));
        const newRolloverTarget = (prev.rolloverTargetCents || 0) + discountedAddedRollover;
        computedBalanceAfter = newBal + newBonus;

        const prevDepositCount = Number.isFinite(Number(prev.depositCount))
          ? Number(prev.depositCount)
          : prev.firstDepositClaimed
            ? 1
            : 0;

        return {
          ...prev,
          realBalanceCents: newBal,
          bonusBalanceCents: newBonus,
          rolloverTargetCents: newRolloverTarget,
          firstDepositClaimed: true,
          depositCount: prevDepositCount + 1,
        };
      });

      const txLedgerId = transactionId ? `pix_${transactionId}` : `dep_${Date.now().toString(36)}`;
      setTransactions((prev) => {
        if (transactionId && prev.some((t) => t.id === txLedgerId)) {
          return prev;
        }
        const newTx: LedgerTransaction = {
          id: txLedgerId,
          timestamp: Date.now(),
          type: 'deposit',
          amountCents,
          balanceAfterCents: computedBalanceAfter,
          status: 'completed',
        };
        return [newTx, ...prev];
      });

      setTelemetry((prev) => recordRolloverInitiated(prev));

      showToast({
        type: 'success',
        title: 'Depósito Realizado com Sucesso!',
        message: `${formatBRL(amountCents)} adicionado. Multiplicador 5X ativado (+${formatBRL(
          bonusCredited
        )} em bônus)!`,
        durationMs: 5000,
      });
    },
    []
  );

  // Background polling across ALL screens: updates balance even if the deposit modal was closed
  // or the player switched back from their banking app on any tab or game screen.
  useEffect(() => {
    if (pendingPixDeposits.length === 0 || depositModalOpen) return;

    let active = true;
    let inFlight = false;

    const checkAllPending = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        for (const pending of pendingPixDeposits) {
          if (!active) break;
          if (creditedPixIdsRef.current.has(pending.transactionId)) {
            setPendingPixDeposits((prev) =>
              prev.filter((item) => item.transactionId !== pending.transactionId)
            );
            continue;
          }
          const result = await checkPixStatus(pending.transactionId);
          if (!active) break;
          if (result.isPaid) {
            sound.playWin();
            handleDepositConfirm(pending.amountCents, pending.transactionId);
            if (result.redirectUrl) {
              setTimeout(() => {
                window.location.href = result.redirectUrl!;
              }, 1500);
            }
          } else if (result.isFailed) {
            setPendingPixDeposits((prev) =>
              prev.filter((item) => item.transactionId !== pending.transactionId)
            );
          }
        }
      } finally {
        inFlight = false;
      }
    };

    void checkAllPending();
    const intervalId = window.setInterval(() => {
      void checkAllPending();
    }, 3000);

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void checkAllPending();
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [pendingPixDeposits, depositModalOpen, handleDepositConfirm]);

  const handleMarkWithdrawAttempted = () => {
    setPlayer((prev) => (prev.withdrawAttempted ? prev : { ...prev, withdrawAttempted: true }));
  };

  const handleWithdrawalRequest = (amountCents: number) => {
    const newBal = Math.max(0, player.realBalanceCents - amountCents);
    setPlayer((prev) => ({
      ...prev,
      realBalanceCents: newBal,
    }));

    const newTx: LedgerTransaction = {
      id: `wth_${Date.now().toString(36)}`,
      timestamp: Date.now(),
      type: 'withdrawal',
      amountCents: amountCents,
      balanceAfterCents: newBal + player.bonusBalanceCents,
      status: 'completed',
    };
    setTransactions((prev) => [newTx, ...prev]);

    showToast({
      type: 'success',
      title: 'Saque PIX Efetuado!',
      message: `${formatBRL(amountCents)} enviado com sucesso para a chave ${
        player.pixKey || player.cpfMasked
      }.`,
      durationMs: 4500,
    });
  };

  const handleToggleSound = () => {
    const nextSound = !player.soundEnabled;
    setPlayer((prev) => ({ ...prev, soundEnabled: nextSound }));
    sound.setMuted(!nextSound);
    showToast({
      type: 'info',
      title: nextSound ? 'Áudio Ativado' : 'Áudio Silenciado',
      message: nextSound ? 'Efeitos sonoros ativados.' : 'Efeitos sonoros desativados.',
      durationMs: 2000,
    });
  };

  const handleSelectGame = (gameId: GameId) => {
    sound.playClick();
    if (gameId === 'crash' || gameId === 'aviator') {
      setActiveGame('crash');
      setActiveTab('crash');
      return;
    }
    if (gameId === 'slot' || gameId === 'fortune-tiger') {
      setActiveGame('slot');
      setActiveTab('slots');
      return;
    }
    if (gameId === 'xmas-guardians') {
      setActiveGame('xmas-guardians');
      setActiveTab('slots');
      return;
    }

    const lockedNames: Record<string, string> = {
      'fortune-rabbit': 'Fortune Rabbit',
      'gates-olympus': 'Gates of Olympus Super Scatter',
      mines: 'Mines Ouro',
    };
    const title = lockedNames[gameId] || 'Este jogo';
    showToast({
      type: 'info',
      title: `${title} · Em Breve`,
      message: 'Jogo em manutenção no momento. Jogue Fortune Tiger, Xmas Guardians ou Aviator agora!',
      actionLabel: 'Jogar Aviator',
      onAction: () => {
        setActiveGame('crash');
        setActiveTab('crash');
      },
      durationMs: 3800,
    });
  };

  const handleTabChange = (tab: ActiveTab) => {
    if (tab === 'slots') {
      sound.playClick();
    }
    setActiveTab(tab);
    if (tab === 'home') {
      setActiveGame(null);
    } else if (tab === 'crash') {
      setActiveGame('crash');
    } else if (tab === 'slots') {
      setActiveGame('slot');
    } else {
      setActiveGame(null);
    }
  };

  const isXmasView = activeGame === 'xmas-guardians';

  const isSlotView =
    (activeTab === 'slots' || activeGame === 'slot' || activeGame === 'fortune-tiger') &&
    activeGame !== 'crash' &&
    activeGame !== 'aviator' &&
    !isXmasView;

  const isCrashView =
    activeTab === 'crash' || activeGame === 'crash' || activeGame === 'aviator';

  const isFullscreenGame = isSlotView || isCrashView || isXmasView;

  useEffect(() => {
    if (!isFullscreenGame) return;
    window.scrollTo(0, 0);
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [isFullscreenGame]);

  const isWideView =
    (activeTab === 'home' && !activeGame) || activeTab === 'wallet' || activeTab === 'live';

  const handleExploreFocus = () => {
    setActiveTab('home');
    setActiveGame(null);
    setSearchFocusNonce((n) => n + 1);
  };

  const activeBottomNavKey: BottomNavKey = menuDrawerOpen
    ? 'menu'
    : activeTab === 'wallet'
      ? 'wallet'
      : 'cassino';

  const activeDepositCount = Number.isFinite(Number(player.depositCount))
    ? Number(player.depositCount)
    : player.firstDepositClaimed
      ? 1
      : 0;
  const activeDaysElapsed = computeDaysElapsedFromTimestamps(
    player.createdAt || currentAccount?.createdAt
  );
  const activeDistinctDaysPlayed = Math.max(1, getDistinctDaysPlayed(player.warmupStreak));
  const activeDynamicRtpState = resolveDynamicRtpState({
    hasFirstDeposit: Boolean(player.firstDepositClaimed),
    depositCount: activeDepositCount,
    daysElapsed: activeDaysElapsed,
    distinctDaysPlayed: activeDistinctDaysPlayed,
  });

  return (
    <div
      className={`${
        isFullscreenGame ? 'fixed inset-0 h-[100dvh] overflow-hidden overscroll-none' : 'min-h-screen'
      } w-full text-on-surface flex flex-col font-space text-[14px] antialiased selection:bg-primary-container selection:text-on-primary relative`}
    >
      {/* Toast Notification Container & Offline Status */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} compactTop={isFullscreenGame} />
      <OfflineIndicator />

      {/* Fixed Top Header (hidden during fullscreen 9:16 games) */}
      {!isFullscreenGame && (
        <Header
          isAuthenticated={isAuthenticated}
          activeTab={activeTab}
          player={player}
          balanceHighlight={balanceHighlight}
          onSelectTab={handleTabChange}
          onOpenAuth={(mode) => openAuth(mode)}
          onOpenProfile={() => setProfileModalOpen(true)}
          onOpenDeposit={handleOpenDeposit}
          onToggleSound={handleToggleSound}
          onGoHome={() => {
            setActiveTab('home');
            setActiveGame(null);
          }}
          onExplore={handleExploreFocus}
        />
      )}

      {/* Main Content Area */}
      <main
        className={`flex flex-col relative w-full ${
          isFullscreenGame
            ? `h-full w-full flex-1 overflow-hidden overscroll-none ${
                isSlotView ? 'bg-[#220206]' : 'bg-[#0c131d]'
              }`
            : 'pt-14 min-h-screen'
        }`}
      >
        <div
          className={`${
            isWideView
              ? 'max-w-6xl px-4'
              : isFullscreenGame
                ? 'w-full h-full flex-1 min-h-0 overflow-hidden'
                : 'max-w-md'
          } mx-auto w-full flex flex-col`}
        >
          {/* Back button banner if in a non-fullscreen game */}
          {activeGame && !isFullscreenGame && (
            <div className="flex items-center justify-between shrink-0 px-4 pt-2 pb-1">
              <button
                onClick={() => {
                  sound.playClick();
                  setActiveGame(null);
                  setActiveTab('home');
                }}
                className="flex items-center gap-1 text-[12px] font-space text-on-surface-variant hover:text-secondary transition-colors cursor-pointer py-1"
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                <span>Voltar ao Lobby</span>
              </button>
              <span className="text-[11px] font-space font-bold text-secondary tracking-wide">
                {activeGame.toUpperCase()}
              </span>
            </div>
          )}

          {/* Tab Views */}
          {activeTab === 'home' && !activeGame && (
            <HomeLobby
              isAuthenticated={isAuthenticated}
              player={player}
              offerExpiresAtMs={offerExpiresAtMs}
              flashMissionDone={Boolean(player.warmupStreak?.flashFirstBetRewarded)}
              searchFocusNonce={searchFocusNonce}
              onSelectGame={handleSelectGame}
              onOpenDeposit={handleOpenDeposit}
              onOpenAuth={() => openAuth('register')}
              onClaimWarmupDay={handleClaimWarmupDay}
              onOpenInstall={() => setPwaModalOpen(true)}
              onOpenHiddenAudit={() => setAnalyticsModalOpen(true)}
            />
          )}

          {isCrashView ? (
            <CrashArena
              player={gamePlayer}
              userId={currentAccount?.id || 'guest'}
              hasFirstDeposit={Boolean(player.firstDepositClaimed)}
              depositCount={activeDepositCount}
              daysElapsed={activeDaysElapsed}
              distinctDaysPlayed={activeDistinctDaysPlayed}
              onUpdateBalance={handleUpdateBalance}
              onRequireDeposit={handleRequireDeposit}
              onOpenDeposit={handleOpenDeposit}
              onToggleSound={handleToggleSound}
              onExit={() => {
                sound.playClick();
                setActiveGame(null);
                setActiveTab('home');
              }}
            />
          ) : null}

          {isSlotView ? (
            <SlotGame
              player={gamePlayer}
              getSpinContext={(): SpinContextSnapshot => {
                const p = playerRef.current;
                const active = telemetryRef.current.activeSession;
                const depCount = Number.isFinite(Number(p.depositCount))
                  ? Number(p.depositCount)
                  : p.firstDepositClaimed
                    ? 1
                    : 0;
                return {
                  userId: currentAccount?.id || 'guest',
                  consecutiveLosses: active.consecutiveLosses,
                  sessionNetCents: active.sessionNetCents,
                  spinVelocity: computeSpinVelocityPerMin(active.spinTimestamps),
                  rolloverTargetCents: p.rolloverTargetCents || 0,
                  rolloverCurrentCents: p.rolloverWageredCents || 0,
                  withdrawableBalanceCents: p.realBalanceCents,
                  lockedBalanceCents: p.bonusBalanceCents,
                  hasFirstDeposit: Boolean(p.firstDepositClaimed),
                  depositCount: depCount,
                  daysElapsed: computeDaysElapsedFromTimestamps(
                    p.createdAt || currentAccount?.createdAt
                  ),
                  distinctDaysPlayed: Math.max(1, getDistinctDaysPlayed(p.warmupStreak)),
                };
              }}
              onSpinCompleted={(response: SpinApiResponse) => {
                setTelemetry((prev) => recordSpinTelemetry(prev, response));
              }}
              onUpdateBalance={handleUpdateBalance}
              onRequireDeposit={handleRequireDeposit}
              onToggleSound={(enabled) => {
                setPlayer((prev) =>
                  prev.soundEnabled === enabled ? prev : { ...prev, soundEnabled: enabled }
                );
              }}
              onErrorToast={(msg) =>
                showToast({
                  type: 'error',
                  title: 'Erro no Giro',
                  message: msg,
                  durationMs: 3500,
                })
              }
              onExit={() => {
                sound.playClick();
                setActiveGame(null);
                setActiveTab('home');
              }}
            />
          ) : null}

          {isXmasView ? (
            <XmasGuardiansGame
              player={gamePlayer}
              getSpinContext={(): SpinContextSnapshot => {
                const p = playerRef.current;
                const active = telemetryRef.current.activeSession;
                const depCount = Number.isFinite(Number(p.depositCount))
                  ? Number(p.depositCount)
                  : p.firstDepositClaimed
                    ? 1
                    : 0;
                return {
                  userId: currentAccount?.id || 'guest',
                  consecutiveLosses: active.consecutiveLosses,
                  sessionNetCents: active.sessionNetCents,
                  spinVelocity: computeSpinVelocityPerMin(active.spinTimestamps),
                  rolloverTargetCents: p.rolloverTargetCents || 0,
                  rolloverCurrentCents: p.rolloverWageredCents || 0,
                  withdrawableBalanceCents: p.realBalanceCents,
                  lockedBalanceCents: p.bonusBalanceCents,
                  hasFirstDeposit: Boolean(p.firstDepositClaimed),
                  depositCount: depCount,
                  daysElapsed: computeDaysElapsedFromTimestamps(
                    p.createdAt || currentAccount?.createdAt
                  ),
                  distinctDaysPlayed: Math.max(1, getDistinctDaysPlayed(p.warmupStreak)),
                };
              }}
              onSpinCompleted={(response: SpinApiResponse) => {
                setTelemetry((prev) => recordSpinTelemetry(prev, response));
              }}
              onUpdateBalance={handleUpdateBalance}
              onRequireDeposit={handleRequireDeposit}
              onToggleSound={(enabled) => {
                setPlayer((prev) =>
                  prev.soundEnabled === enabled ? prev : { ...prev, soundEnabled: enabled }
                );
              }}
              onExit={() => {
                sound.playClick();
                setActiveGame(null);
                setActiveTab('home');
              }}
            />
          ) : null}

          {activeTab === 'wallet' && (
            <WalletView
              isAuthenticated={isAuthenticated}
              player={player}
              transactions={transactions}
              onOpenAuth={(mode) => openAuth(mode)}
              onOpenProfile={() => setProfileModalOpen(true)}
              onOpenDeposit={handleOpenDeposit}
              onClaimWarmupDay={handleClaimWarmupDay}
              onMarkWithdrawAttempted={handleMarkWithdrawAttempted}
              onGoToGames={() => {
                setActiveGame(null);
                setActiveTab('home');
              }}
              onRequestWithdrawal={handleWithdrawalRequest}
              onOpenAnalytics={() => setAnalyticsModalOpen(true)}
            />
          )}

          {activeTab === 'live' && (
            <div className="flex flex-col pt-3 pb-24 md:pb-12 gap-4">
              <div className="p-5 rounded-2xl bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary-container/15 flex items-center justify-center text-primary shrink-0">
                    <span className="material-symbols-outlined text-[26px]">videocam</span>
                  </div>
                  <div className="flex flex-col">
                    <h2 className="font-sora text-[18px] font-extrabold text-on-surface">
                      Salas Ao Vivo
                    </h2>
                    <p className="text-[12px] font-space text-on-surface-variant">
                      Partidas em tempo real com multiplicadores instantâneos e ranking ao vivo.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  {
                    id: 'slot' as GameId,
                    name: 'Fortune Tiger 3x3',
                    desc: '5 linhas de pagamento + Carta da Sorte até 10x',
                    meta: 'Slots Populares · Jackpot 2.500x',
                    icon: 'casino',
                  },
                  {
                    id: 'xmas-guardians' as GameId,
                    name: 'Xmas Guardians Megaways',
                    desc: 'Até 117.649 formas + Cascata + Comprar Bônus',
                    meta: 'Megaways™ · Jackpot 10.000x',
                    icon: 'ac_unit',
                  },
                  {
                    id: 'crash' as GameId,
                    name: 'Aviator · Crash Ao Vivo',
                    desc: 'Multiplicador progressivo com saque automático',
                    meta: 'Crash Games · Até 150x',
                    icon: 'flight_takeoff',
                  },
                ].map((room) => (
                  <div
                    key={room.id}
                    className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-surface-container-high flex items-center justify-center text-secondary shrink-0">
                        <span className="material-symbols-outlined text-[22px]">{room.icon}</span>
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="font-space text-[11px] text-secondary font-semibold truncate">
                          {room.meta}
                        </span>
                        <span className="font-sora text-[14px] font-bold text-on-surface truncate">
                          {room.name}
                        </span>
                        <span className="font-space text-[11px] text-on-surface-variant truncate">
                          {room.desc}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        handleSelectGame(room.id);
                      }}
                      className="px-4 h-11 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-bold shrink-0 cursor-pointer active:scale-95 transition-transform whitespace-nowrap"
                    >
                      Entrar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Navigation (Mobile, hidden during fullscreen games) */}
      {!isFullscreenGame && (
        <BottomNav
          activeKey={activeBottomNavKey}
          onOpenMenu={() => setMenuDrawerOpen(true)}
          onExplore={handleExploreFocus}
          onSelectTab={handleTabChange}
        />
      )}

      <MenuDrawer
        isOpen={menuDrawerOpen}
        isAuthenticated={isAuthenticated}
        player={player}
        onClose={() => setMenuDrawerOpen(false)}
        onSelectTab={handleTabChange}
        onSelectGame={handleSelectGame}
        onExplore={handleExploreFocus}
        onOpenAuth={(mode) => openAuth(mode)}
        onOpenDeposit={handleOpenDeposit}
        onOpenInstall={() => setPwaModalOpen(true)}
        onToggleSound={handleToggleSound}
      />

      {/* First-Access Special-Link Welcome Onboarding Modal */}
      <SpecialLinkWelcomeModal
        isOpen={specialLinkModalOpen && !isAuthenticated}
        currentBonusCents={player.bonusBalanceCents + player.realBalanceCents}
        offerExpiresAtMs={offerExpiresAtMs}
        flashMissionDone={Boolean(player.warmupStreak?.flashFirstBetRewarded)}
        onSelectGame={(gameId) => {
          setSpecialLinkModalOpen(false);
          triggerBalanceHighlight(GUEST_ENTRY_BONUS_CENTS, '+R$ 50');
          handleSelectGame(gameId);
        }}
        onRegisterNow={() => {
          setSpecialLinkModalOpen(false);
          openAuth('register');
        }}
        onClose={() => {
          setSpecialLinkModalOpen(false);
          triggerBalanceHighlight(GUEST_ENTRY_BONUS_CENTS, '+R$ 50');
        }}
      />

      {/* First Win Guest Celebration Modal (Stage 1) */}
      <WelcomeWinModal
        isOpen={welcomeWinModal.open}
        lastWinCents={welcomeWinModal.lastWinCents}
        totalBonusCents={player.bonusBalanceCents + player.realBalanceCents}
        offerExpiresAtMs={offerExpiresAtMs}
        onRegisterNow={() => {
          setWelcomeWinModal({ open: false, lastWinCents: 0 });
          openAuth('register');
        }}
        onContinuePlaying={() => setWelcomeWinModal({ open: false, lastWinCents: 0 })}
      />

      {/* 3-Round & Zero-Balance Guest Conversion Modal (Stages 2 & 3) */}
      <GuestConversionModal
        isOpen={guestConversionModal.open && !isAuthenticated}
        mode={guestConversionModal.mode}
        currentBonusCents={player.bonusBalanceCents + player.realBalanceCents}
        roundsPlayed={player.warmupStreak?.guestRoundsPlayed || 0}
        offerExpiresAtMs={offerExpiresAtMs}
        onRegisterNow={(openDepositAfter) => {
          setGuestConversionModal({ open: false, mode: 'three_rounds' });
          openAuth('register', openDepositAfter ? 'deposit' : null);
        }}
        onContinuePlaying={() =>
          setGuestConversionModal({ open: false, mode: 'three_rounds' })
        }
        onClose={() => setGuestConversionModal({ open: false, mode: 'three_rounds' })}
      />

      {/* Modals & Dialogs */}
      <AuthModal
        isOpen={authModalOpen}
        initialMode={authMode}
        guestSeed={!isAuthenticated ? { playerState: player, transactions } : undefined}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingActionAfterAuth(null);
        }}
        onSuccess={handleAuthSuccess}
      />

      {currentAccount && (
        <ProfileModal
          isOpen={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          userId={currentAccount.id}
          player={player}
          transactions={transactions}
          onUpdateProfile={(updates) => setPlayer((prev) => ({ ...prev, ...updates }))}
          onLogout={handleLogout}
          onNotifyToast={(title, message, type = 'info') =>
            showToast({ title, message, type, durationMs: 3200 })
          }
        />
      )}

      <DepositModal
        isOpen={depositModalOpen}
        onClose={() => setDepositModalOpen(false)}
        player={player}
        cpfDigits={currentAccount?.cpfDigits}
        playerEmail={currentAccount?.email || player.email}
        phoneDigits={currentAccount?.phoneDigits || player.phoneDigits}
        onUpdatePayerDetails={(details) => {
          if (currentAccount) {
            const updatedAcc = updateAccountPayerDetails(currentAccount.id, details);
            if (updatedAcc) {
              setCurrentAccount(updatedAcc);
              setPlayer(updatedAcc.playerState);
              return;
            }
          }
          setPlayer((prev) => ({
            ...prev,
            name: details.name,
            email: details.email,
            phoneDigits: details.phoneDigits,
          }));
        }}
        onPendingPixCreated={handlePendingPixCreated}
        onConfirmDeposit={handleDepositConfirm}
        onCopyPixToast={(copiedOk) =>
          showToast(
            copiedOk
              ? {
                  type: 'success',
                  title: 'Código PIX Copiado!',
                  message: 'Código Copia e Cola pronto para colar no aplicativo do seu banco.',
                  durationMs: 3000,
                }
              : {
                  type: 'info',
                  title: 'Código Selecionado',
                  message: 'Toque e segure no campo do código acima para copiar manualmente.',
                  durationMs: 3500,
                }
          )
        }
      />

      <PWAInstallModal
        isOpen={pwaModalOpen}
        onClose={() => setPwaModalOpen(false)}
        onSuccessToast={() =>
          showToast({
            type: 'success',
            title: 'Aplicativo Instalado!',
            message: 'O aplicativo foi adicionado à sua tela inicial com sucesso!',
            durationMs: 4000,
          })
        }
      />

      <AnalyticsAuditModal
        isOpen={analyticsModalOpen}
        onClose={() => setAnalyticsModalOpen(false)}
        auditToken={auditToken}
        onAuditTokenChange={setAuditToken}
        telemetry={telemetry}
        dynamicRtpState={activeDynamicRtpState}
        rolloverWageredCents={player.rolloverWageredCents || 0}
        rolloverTargetCents={player.rolloverTargetCents || 0}
        withdrawableBalanceCents={player.realBalanceCents}
        lockedBalanceCents={player.bonusBalanceCents}
        onResetTelemetry={() => setTelemetry(createInitialTelemetryState())}
      />
    </div>
  );
}
