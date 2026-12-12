import React, { useEffect, useRef, useState } from 'react';
import { LiveBettor, PlayerState } from '../types/casino';
import { CYBER_AVATARS } from '../services/authStorage';
import { formatBRL, generateCrashPoint, sha256 } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { AviatorCanvas, AviatorPhase, StageToast } from './aviator/AviatorCanvas';
import { AutoplayConfig, AviatorAutoplayModal } from './aviator/AviatorAutoplayModal';
import { AviatorBetPanel, PanelBetState } from './aviator/AviatorBetPanel';

interface CrashArenaProps {
  player: PlayerState;
  userId?: string;
  hasFirstDeposit?: boolean;
  daysElapsed?: number;
  depositCount?: number;
  onUpdateBalance: (
    newBalanceCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => void;
  onRequireDeposit?: () => void;
  onOpenDeposit?: () => void;
  onToggleSound?: () => void;
  onExit?: () => void;
}

interface RoundRecord {
  id: string;
  multiplier: number;
  hash: string;
  timestamp: number;
}

const COUNTDOWN_SECONDS = 5.0;

const DEFAULT_AUTOPLAY_CONFIG: AutoplayConfig = {
  rounds: 10,
  autoCashoutEnabled: true,
  autoCashoutMultiplier: 2.0,
  onWinMode: 'reset',
  onWinIncreasePct: 25,
  onLossMode: 'reset',
  onLossIncreasePct: 100,
  stopOnAnyWin: false,
};

function createInitialPanel(id: 'A' | 'B', betCents: number): PanelBetState {
  return {
    id,
    label: id === 'A' ? 'Painel 1' : 'Painel 2',
    betCents,
    baseAutoBetCents: betCents,
    queuedForRound: false,
    activeInRound: false,
    roundBetCents: 0,
    cashedOut: false,
    cashedOutMult: 0,
    wonCents: 0,
    autoplayActive: false,
    remainingRounds: 0,
    autoplayConfig: { ...DEFAULT_AUTOPLAY_CONFIG },
  };
}

function buildSimulatedBettors(): LiveBettor[] {
  return [
    {
      id: 'b1',
      name: 'Thiago Silva',
      avatar: CYBER_AVATARS[0].url,
      betCents: 6000,
      status: 'flying',
    },
    {
      id: 'b2',
      name: 'Beatriz M.',
      avatar: CYBER_AVATARS[1].url,
      betCents: 2500,
      status: 'flying',
    },
    {
      id: 'b3',
      name: 'Lucas_89R',
      avatar: CYBER_AVATARS[2].url,
      betCents: 12000,
      status: 'flying',
    },
    {
      id: 'b4',
      name: 'Gabriel_VIP',
      avatar: CYBER_AVATARS[3].url,
      betCents: 30000,
      status: 'flying',
    },
    {
      id: 'b5',
      name: 'Camila R.',
      avatar: CYBER_AVATARS[0].url,
      betCents: 1500,
      status: 'flying',
    },
  ];
}

// Matching Aero print1 / print2 solid color-coded pills:
// <2.00x sky blue, 2.00-9.99x vivid green, >=10.00x warm amber-gold
function getAeroPillClass(mult: number): string {
  if (mult >= 10.0) {
    return 'bg-[#d49b27] text-[#111827]';
  }
  if (mult >= 2.0) {
    return 'bg-[#6dc24b] text-[#0b1523]';
  }
  return 'bg-[#57a8d1] text-[#0b1523]';
}

function formatServerClock(date: Date): string {
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const day = String(date.getDate()).padStart(2, '0');
  const mon = months[date.getMonth()];
  const year = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${day} ${mon}, ${year} | ${hh}:${mm}:${ss}`;
}

export const CrashArena: React.FC<CrashArenaProps> = ({
  player,
  userId = 'guest',
  hasFirstDeposit = false,
  daysElapsed = 1,
  depositCount = 0,
  onUpdateBalance,
  onRequireDeposit,
  onOpenDeposit,
  onToggleSound,
  onExit,
}) => {
  const [phase, setPhase] = useState<AviatorPhase>('waiting');
  const [currentMultiplier, setCurrentMultiplier] = useState<number>(1.0);
  const [crashPoint, setCrashPoint] = useState<number>(() =>
    generateCrashPoint({ userId, hasFirstDeposit: Boolean(hasFirstDeposit), daysElapsed, depositCount })
  );
  const [countdown, setCountdown] = useState<number>(COUNTDOWN_SECONDS);
  const [roundHash, setRoundHash] = useState<string>(
    '7f8c9b2a0e4d6a8f1c3b5e7d9a0f4431e8c9d2b1a0'
  );
  const [history, setHistory] = useState<RoundRecord[]>([
    { id: 'r1', multiplier: 1.57, hash: 'a91f3b22d84c...', timestamp: Date.now() - 40000 },
    { id: 'r2', multiplier: 4.55, hash: 'c42e819a0b71...', timestamp: Date.now() - 80000 },
    { id: 'r3', multiplier: 1.05, hash: 'e77b104c92a5...', timestamp: Date.now() - 120000 },
    { id: 'r4', multiplier: 15.2, hash: 'f12c941e33b0...', timestamp: Date.now() - 160000 },
    { id: 'r5', multiplier: 2.57, hash: 'd08a662b19e4...', timestamp: Date.now() - 200000 },
    { id: 'r6', multiplier: 7.36, hash: 'b53e209f81c2...', timestamp: Date.now() - 240000 },
    { id: 'r7', multiplier: 1.26, hash: '99a14e7c50d3...', timestamp: Date.now() - 280000 },
    { id: 'r8', multiplier: 3.7, hash: '62d87f1a44b9...', timestamp: Date.now() - 320000 },
  ]);

  const [panelA, setPanelA] = useState<PanelBetState>(() => createInitialPanel('A', 500));
  const [panelB, setPanelB] = useState<PanelBetState>(() => createInitialPanel('B', 100));
  const [autoplayModalPanel, setAutoplayModalPanel] = useState<'A' | 'B' | null>(null);
  const [historyModalOpen, setHistoryModalOpen] = useState<boolean>(false);
  const [aeroMenuOpen, setAeroMenuOpen] = useState<boolean>(false);
  const [socialExpanded, setSocialExpanded] = useState<boolean>(false);
  const [stageToast, setStageToast] = useState<StageToast | null>(null);
  const [liveBettors, setLiveBettors] = useState<LiveBettor[]>(() => buildSimulatedBettors());
  const [totalConnectedPlayers, setTotalConnectedPlayers] = useState<number>(259);
  const [activeSkyPlayers, setActiveSkyPlayers] = useState<number>(76);
  const [clockText, setClockText] = useState<string>(() => formatServerClock(new Date()));

  const balanceRef = useRef<number>(player.realBalanceCents);
  balanceRef.current = player.realBalanceCents;
  const hasFirstDepositRef = useRef<boolean>(Boolean(hasFirstDeposit));
  hasFirstDepositRef.current = Boolean(hasFirstDeposit);
  const daysElapsedRef = useRef<number>(daysElapsed);
  daysElapsedRef.current = daysElapsed;
  const depositCountRef = useRef<number>(depositCount);
  depositCountRef.current = depositCount;
  const userIdRef = useRef<string>(userId);
  userIdRef.current = userId;
  const onUpdateBalanceRef = useRef(onUpdateBalance);
  onUpdateBalanceRef.current = onUpdateBalance;
  const panelARef = useRef<PanelBetState>(panelA);
  panelARef.current = panelA;
  const panelBRef = useRef<PanelBetState>(panelB);
  panelBRef.current = panelB;
  const phaseRef = useRef<AviatorPhase>(phase);
  phaseRef.current = phase;
  const crashPointRef = useRef<number>(crashPoint);
  crashPointRef.current = crashPoint;
  const roundHashRef = useRef<string>(roundHash);
  roundHashRef.current = roundHash;
  const currentMultRef = useRef<number>(currentMultiplier);
  currentMultRef.current = currentMultiplier;

  const roundSeqRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const phaseTimerRef = useRef<number | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastBeepSecRef = useRef<number | null>(null);

  const showStageToast = (toast: Omit<StageToast, 'id'>, durationMs: number = 2200) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setStageToast({ ...toast, id: Date.now() });
    toastTimerRef.current = window.setTimeout(() => {
      setStageToast(null);
    }, durationMs);
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(formatServerClock(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const unlockAmbient = () => {
      if (player.soundEnabled) {
        sound.startWinterAmbient();
      }
    };
    window.addEventListener('pointerdown', unlockAmbient, { once: true });
    if (player.soundEnabled) {
      sound.startWinterAmbient();
    } else {
      sound.stopWinterAmbient();
    }
    return () => {
      window.removeEventListener('pointerdown', unlockAmbient);
    };
  }, [player.soundEnabled]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (phaseTimerRef.current) window.clearTimeout(phaseTimerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      sound.stopRocketHum();
      sound.stopWinterAmbient();

      if (phaseRef.current === 'waiting') {
        const refundA = panelARef.current.activeInRound ? panelARef.current.roundBetCents : 0;
        const refundB = panelBRef.current.activeInRound ? panelBRef.current.roundBetCents : 0;
        const totalRefund = refundA + refundB;
        if (totalRefund > 0) {
          onUpdateBalanceRef.current(balanceRef.current + totalRefund);
        }
      }
    };
  }, []);

  const fetchNextAeroRound = async () => {
    const seq = ++roundSeqRef.current;
    const firstDep = hasFirstDepositRef.current;
    const days = daysElapsedRef.current;
    const deposits = depositCountRef.current;
    try {
      const response = await fetch('/api/crash/aero/round', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: userIdRef.current,
          hasFirstDeposit: firstDep,
          daysElapsed: days,
          depositCount: deposits,
        }),
      });
      if (response.ok) {
        const data = (await response.json()) as {
          success?: boolean;
          crashPoint?: number;
          seedHash?: string;
        };
        if (seq !== roundSeqRef.current) return;
        if (data?.success && typeof data.crashPoint === 'number') {
          crashPointRef.current = data.crashPoint;
          setCrashPoint(data.crashPoint);
          if (typeof data.seedHash === 'string' && data.seedHash.length > 0) {
            roundHashRef.current = data.seedHash;
            setRoundHash(data.seedHash);
          }
          return;
        }
      }
    } catch {
      // Fallback gracefully when offline/static
    }

    if (seq !== roundSeqRef.current) return;
    const fallbackCrash = generateCrashPoint({
      userId: userIdRef.current,
      hasFirstDeposit: firstDep,
      daysElapsed: days,
      depositCount: deposits,
    });
    crashPointRef.current = fallbackCrash;
    setCrashPoint(fallbackCrash);
    const h = await sha256(`89r_aero_${Date.now()}_${fallbackCrash}`);
    if (seq === roundSeqRef.current) {
      roundHashRef.current = h;
      setRoundHash(h);
    }
  };

  useEffect(() => {
    void fetchNextAeroRound();
  }, []);

  // Re-sync upcoming round immediately if deposit/day state advances while in waiting phase
  useEffect(() => {
    if (
      (hasFirstDeposit || depositCount > 0 || daysElapsed > 1) &&
      phaseRef.current === 'waiting' &&
      !panelARef.current.activeInRound &&
      !panelBRef.current.activeInRound
    ) {
      void fetchNextAeroRound();
    }
  }, [hasFirstDeposit, depositCount, daysElapsed]);

  const setPanelState = (id: 'A' | 'B', updater: (prev: PanelBetState) => PanelBetState) => {
    if (id === 'A') {
      setPanelA((prev) => {
        const next = updater(prev);
        panelARef.current = next;
        return next;
      });
    } else {
      setPanelB((prev) => {
        const next = updater(prev);
        panelBRef.current = next;
        return next;
      });
    }
  };

  const reserveBetFromBalance = (amountCents: number): boolean => {
    if (balanceRef.current < amountCents) {
      return false;
    }
    const nextBalance = balanceRef.current - amountCents;
    balanceRef.current = nextBalance;
    onUpdateBalance(nextBalance);
    return true;
  };

  const refundReservedBet = (amountCents: number) => {
    const nextBalance = balanceRef.current + amountCents;
    balanceRef.current = nextBalance;
    onUpdateBalance(nextBalance);
  };

  const handlePlaceOrCancel = (id: 'A' | 'B') => {
    sound.playClick();
    const p = id === 'A' ? panelARef.current : panelBRef.current;
    const curPhase = phaseRef.current;

    if (curPhase === 'waiting') {
      if (p.activeInRound) {
        refundReservedBet(p.roundBetCents);
        setPanelState(id, (prev) => ({
          ...prev,
          activeInRound: false,
          roundBetCents: 0,
        }));
        return;
      }
      if (!reserveBetFromBalance(p.betCents)) {
        onRequireDeposit?.();
        return;
      }
      sound.playBetPlaced();
      setPanelState(id, (prev) => ({
        ...prev,
        activeInRound: true,
        roundBetCents: prev.betCents,
        cashedOut: false,
        cashedOutMult: 0,
        wonCents: 0,
      }));
      showStageToast({
        kind: 'accepted',
        message: `Aposta de ${formatBRL(p.betCents)} aceita`,
      });
      return;
    }

    if (p.queuedForRound) {
      setPanelState(id, (prev) => ({ ...prev, queuedForRound: false }));
      return;
    }
    if (balanceRef.current < p.betCents) {
      onRequireDeposit?.();
      return;
    }
    setPanelState(id, (prev) => ({ ...prev, queuedForRound: true }));
  };

  const handleCashoutPanel = (id: 'A' | 'B', forcedMult?: number) => {
    if (phaseRef.current !== 'flying') return;
    const p = id === 'A' ? panelARef.current : panelBRef.current;
    if (!p.activeInRound || p.cashedOut) return;

    const mult = forcedMult ?? currentMultRef.current;
    const winCents = Math.floor(p.roundBetCents * mult);

    sound.playCashout();
    const nextBalance = balanceRef.current + winCents;
    balanceRef.current = nextBalance;

    setPanelState(id, (prev) => ({
      ...prev,
      cashedOut: true,
      cashedOutMult: mult,
      wonCents: winCents,
    }));

    onUpdateBalance(nextBalance, {
      type: 'win',
      amountCents: winCents,
      game: 'Aviator',
    });

    showStageToast(
      {
        kind: 'win',
        message: `Você ganhou! ${formatBRL(winCents)}`,
        multiplierText: `x${mult.toFixed(2)}`,
      },
      2600
    );
  };

  const handleToggleAutoplay = (id: 'A' | 'B') => {
    const p = id === 'A' ? panelARef.current : panelBRef.current;
    if (p.autoplayActive) {
      setPanelState(id, (prev) => ({
        ...prev,
        autoplayActive: false,
        remainingRounds: 0,
        queuedForRound: false,
      }));
      return;
    }
    setAutoplayModalPanel(id);
  };

  const handleStartAutoplay = (id: 'A' | 'B', config: AutoplayConfig) => {
    const p = id === 'A' ? panelARef.current : panelBRef.current;
    if (balanceRef.current < p.betCents) {
      setAutoplayModalPanel(null);
      onRequireDeposit?.();
      return;
    }

    const curPhase = phaseRef.current;
    let tookCurrentRound = false;
    if (curPhase === 'waiting' && !p.activeInRound) {
      if (reserveBetFromBalance(p.betCents)) {
        tookCurrentRound = true;
        showStageToast({
          kind: 'accepted',
          message: `Aposta de ${formatBRL(p.betCents)} aceita`,
        });
      }
    }

    setPanelState(id, (prev) => ({
      ...prev,
      autoplayActive: true,
      baseAutoBetCents: prev.betCents,
      remainingRounds: config.rounds,
      autoplayConfig: config,
      activeInRound: tookCurrentRound ? true : prev.activeInRound,
      roundBetCents: tookCurrentRound ? prev.betCents : prev.roundBetCents,
      queuedForRound: !tookCurrentRound && curPhase !== 'waiting' ? true : prev.queuedForRound,
    }));
    setAutoplayModalPanel(null);
  };

  useEffect(() => {
    if (phase !== 'waiting') return;

    const totalBetters = 220 + Math.floor(Math.random() * 55);
    setTotalConnectedPlayers(totalBetters);
    setActiveSkyPlayers(64 + Math.floor(Math.random() * 32));
    setLiveBettors(buildSimulatedBettors());

    const processAutoOrQueued = (id: 'A' | 'B') => {
      const p = id === 'A' ? panelARef.current : panelBRef.current;
      if (p.activeInRound) return;
      const wantsBet = p.queuedForRound || (p.autoplayActive && p.remainingRounds > 0);
      if (!wantsBet) return;

      if (!reserveBetFromBalance(p.betCents)) {
        setPanelState(id, (prev) => ({
          ...prev,
          queuedForRound: false,
          autoplayActive: false,
          remainingRounds: 0,
        }));
        onRequireDeposit?.();
        return;
      }

      setPanelState(id, (prev) => ({
        ...prev,
        queuedForRound: false,
        activeInRound: true,
        roundBetCents: prev.betCents,
        cashedOut: false,
        cashedOutMult: 0,
        wonCents: 0,
      }));
      showStageToast({
        kind: 'accepted',
        message: `Aposta de ${formatBRL(p.betCents)} aceita`,
      });
    };

    processAutoOrQueued('A');
    processAutoOrQueued('B');

    const startTime = performance.now();
    lastBeepSecRef.current = null;
    setCountdown(COUNTDOWN_SECONDS);

    const intervalId = window.setInterval(() => {
      const elapsed = (performance.now() - startTime) / 1000;
      const remaining = Math.max(0, COUNTDOWN_SECONDS - elapsed);
      setCountdown(remaining);

      const ceilSec = Math.ceil(remaining);
      if (ceilSec >= 1 && ceilSec <= 3 && lastBeepSecRef.current !== ceilSec) {
        lastBeepSecRef.current = ceilSec;
        sound.playCountdownBeep(false);
      }

      if (remaining <= 0) {
        window.clearInterval(intervalId);
        sound.playCountdownBeep(true);

        const pA = panelARef.current;
        const pB = panelBRef.current;
        if (pA.activeInRound && pA.roundBetCents > 0) {
          onUpdateBalance(balanceRef.current, {
            type: 'bet',
            amountCents: pA.roundBetCents,
            game: 'Aviator',
          });
        }
        if (pB.activeInRound && pB.roundBetCents > 0) {
          onUpdateBalance(balanceRef.current, {
            type: 'bet',
            amountCents: pB.roundBetCents,
            game: 'Aviator',
          });
        }

        setActiveSkyPlayers(totalBetters);
        setCurrentMultiplier(1.0);
        currentMultRef.current = 1.0;
        setPhase('flying');
      }
    }, 80);

    return () => window.clearInterval(intervalId);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'flying') return;

    sound.startRocketHum();
    const flightStart = performance.now();

    const tick = () => {
      const elapsedSec = (performance.now() - flightStart) / 1000;
      const nextMult = Math.min(
        150.0,
        1.0 + 0.06 * Math.pow(elapsedSec, 1.85) + 0.15 * elapsedSec
      );
      currentMultRef.current = nextMult;
      setCurrentMultiplier(nextMult);
      sound.updateRocketPitch(nextMult);

      const pA = panelARef.current;
      if (
        pA.activeInRound &&
        !pA.cashedOut &&
        pA.autoplayActive &&
        pA.autoplayConfig.autoCashoutEnabled &&
        nextMult >= pA.autoplayConfig.autoCashoutMultiplier
      ) {
        handleCashoutPanel('A', pA.autoplayConfig.autoCashoutMultiplier);
      }

      const pB = panelBRef.current;
      if (
        pB.activeInRound &&
        !pB.cashedOut &&
        pB.autoplayActive &&
        pB.autoplayConfig.autoCashoutEnabled &&
        nextMult >= pB.autoplayConfig.autoCashoutMultiplier
      ) {
        handleCashoutPanel('B', pB.autoplayConfig.autoCashoutMultiplier);
      }

      if (Math.random() < 0.065 && nextMult > 1.15) {
        setActiveSkyPlayers((prev) => Math.max(4, prev - Math.ceil(Math.random() * 5)));
        setLiveBettors((prev) =>
          prev.map((b) => {
            if (b.status === 'flying' && Math.random() < 0.18 && nextMult > 1.25) {
              const cashedCents = Math.floor(b.betCents * nextMult);
              return {
                ...b,
                status: 'cashed',
                cashedOutMultiplier: nextMult,
                cashedOutCents: cashedCents,
              };
            }
            return b;
          })
        );
      }

      if (nextMult >= crashPointRef.current) {
        const finalMult = crashPointRef.current;
        currentMultRef.current = finalMult;
        setCurrentMultiplier(finalMult);
        sound.playFlyAway();

        setLiveBettors((prev) =>
          prev.map((b) => (b.status === 'flying' ? { ...b, status: 'crashed' } : b))
        );

        setHistory((prev) => [
          {
            id: `r_${Date.now()}`,
            multiplier: finalMult,
            hash: roundHashRef.current,
            timestamp: Date.now(),
          },
          ...prev.slice(0, 29),
        ]);

        const settleAutoplay = (id: 'A' | 'B') => {
          const p = id === 'A' ? panelARef.current : panelBRef.current;
          if (!p.autoplayActive) {
            setPanelState(id, (prev) => ({
              ...prev,
              activeInRound: false,
            }));
            return;
          }

          const participated = p.activeInRound;
          const won = participated && p.cashedOut;
          const nextRemaining = participated ? Math.max(0, p.remainingRounds - 1) : p.remainingRounds;

          let nextBetCents = p.betCents;
          let stillActive = nextRemaining > 0;

          if (participated) {
            if (won) {
              if (p.autoplayConfig.stopOnAnyWin) {
                stillActive = false;
              } else if (p.autoplayConfig.onWinMode === 'reset') {
                nextBetCents = p.baseAutoBetCents;
              } else {
                nextBetCents = Math.min(
                  200000,
                  Math.max(100, Math.round(p.betCents * (1 + p.autoplayConfig.onWinIncreasePct / 100)))
                );
              }
            } else {
              if (p.autoplayConfig.onLossMode === 'reset') {
                nextBetCents = p.baseAutoBetCents;
              } else {
                nextBetCents = Math.min(
                  200000,
                  Math.max(100, Math.round(p.betCents * (1 + p.autoplayConfig.onLossIncreasePct / 100)))
                );
              }
            }
          }

          setPanelState(id, (prev) => ({
            ...prev,
            activeInRound: false,
            betCents: nextBetCents,
            remainingRounds: stillActive ? nextRemaining : 0,
            autoplayActive: stillActive,
          }));
        };

        settleAutoplay('A');
        settleAutoplay('B');

        setPhase('crashed');
        void fetchNextAeroRound();
        phaseTimerRef.current = window.setTimeout(() => {
          setCurrentMultiplier(1.0);
          setPhase('waiting');
        }, 1900);
        return;
      }

      animFrameRef.current = requestAnimationFrame(tick);
    };

    animFrameRef.current = requestAnimationFrame(tick);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      sound.stopRocketHum();
    };
  }, [phase]);

  const projectedTotalCents =
    phase === 'flying'
      ? (panelA.activeInRound && !panelA.cashedOut
          ? Math.floor(panelA.roundBetCents * currentMultiplier)
          : 0) +
        (panelB.activeInRound && !panelB.cashedOut
          ? Math.floor(panelB.roundBetCents * currentMultiplier)
          : 0)
      : 0;

  const activeUserInSkyCount =
    (panelA.activeInRound && !panelA.cashedOut ? 1 : 0) +
    (panelB.activeInRound && !panelB.cashedOut ? 1 : 0);

  const modalTargetPanel =
    autoplayModalPanel === 'A' ? panelA : autoplayModalPanel === 'B' ? panelB : null;

  const topSkyOverlay = (
    <div className="w-full max-w-2xl mx-auto flex flex-col gap-1.5 sm:gap-2 px-3 pt-[max(8px,env(safe-area-inset-top))] pb-1 relative">
      {/* Row 1: Top Aero HUD (Back Lobby + Aviator Logo, Center Orange '>', Balance + Burger/X Menu) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onExit?.();
            }}
            aria-label="Voltar ao Lobby"
            className="h-9 px-2 sm:px-2.5 rounded-full bg-[#0b1322]/55 hover:bg-[#0b1322]/80 border border-white/15 backdrop-blur-xs text-white font-space text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span className="hidden min-[380px]:inline">Lobby</span>
          </button>

          <img
            src="/assets/aistudio/aviator_logo_transparent.png"
            alt="Aviator"
            className="h-9 sm:h-10 w-auto object-contain select-none pointer-events-none shrink-0 [filter:drop-shadow(0_2px_8px_rgba(0,0,0,0.85))]"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            setHistoryModalOpen(true);
          }}
          aria-label="Abrir Auditoria & Histórico"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#0b1322]/45 hover:bg-[#0b1322]/75 border border-white/15 backdrop-blur-xs text-[#f97316] flex items-center justify-center cursor-pointer transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[22px] font-bold">chevron_right</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onOpenDeposit?.();
            }}
            className="h-9 px-2.5 rounded-full bg-[#0b1322]/60 hover:bg-[#0b1322]/85 border border-white/15 backdrop-blur-xs text-white font-space text-[12px] font-bold tabular-nums flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span className="text-emerald-400 font-extrabold">R$</span>
            <span>{(player.realBalanceCents / 100).toFixed(2).replace('.', ',')}</span>
          </button>

          {/* AST-018: Circular Menu (3-line) / Close ('X') toggle */}
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setAeroMenuOpen((o) => !o);
            }}
            aria-label={aeroMenuOpen ? 'Fechar menu do jogo' : 'Abrir menu do jogo'}
            className="w-9 h-9 rounded-full bg-[#0b1322]/65 hover:bg-[#0b1322]/90 border border-white/15 backdrop-blur-xs text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">
              {aeroMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {/* Dropdown Menu from AST-018 Hamburger/X Button */}
      {aeroMenuOpen && (
        <div className="absolute right-3 top-13 z-40 w-56 rounded-2xl bg-[#16202C] border border-white/15 shadow-2xl p-2 flex flex-col gap-1">
          <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 mb-0.5">
            <img
              src="/assets/aistudio/aviator_logo_transparent.png"
              alt="Aviator"
              className="h-7 w-auto object-contain"
            />
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-space text-[10px] font-bold">
              100% Rollover
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onToggleSound?.();
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/5 text-left text-white font-space text-[12px] font-semibold flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[17px] text-primary">
                {player.soundEnabled ? 'volume_up' : 'volume_off'}
              </span>
              <span>Som & Música</span>
            </span>
            <span className="text-[11px] text-emerald-400 font-bold">
              {player.soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setAeroMenuOpen(false);
              setHistoryModalOpen(true);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/5 text-left text-white font-space text-[12px] font-semibold flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px] text-sky-400">verified_user</span>
            <span>Provably Fair & Histórico</span>
          </button>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setAeroMenuOpen(false);
              onOpenDeposit?.();
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/5 text-left text-white font-space text-[12px] font-semibold flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px] text-emerald-400">qr_code_2</span>
            <span>Depositar PIX (5X)</span>
          </button>
          <div className="h-px bg-white/10 my-0.5" />
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setAeroMenuOpen(false);
              onExit?.();
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-red-500/15 text-left text-red-300 font-space text-[12px] font-bold flex items-center gap-2 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">logout</span>
            <span>Sair para o Lobby</span>
          </button>
        </div>
      )}

      {/* Row 2: Transparent Multiplier Pills Row + AST-017 Dotted-Ring Clock */}
      <div className="flex items-center gap-1.5">
        {phase === 'flying' && (
          <span className="shrink-0 h-6 px-2.5 rounded-md bg-[#94a3b8]/85 text-[#0f172a] text-[11px] font-space font-extrabold flex items-center">
            Em Voo
          </span>
        )}

        <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {history.slice(0, 14).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                sound.playClick();
                setHistoryModalOpen(true);
              }}
              className={`shrink-0 h-6 px-2.5 rounded-md text-[11px] font-space font-extrabold tabular-nums cursor-pointer transition-opacity hover:opacity-90 shadow-xs ${getAeroPillClass(
                item.multiplier
              )}`}
            >
              {item.multiplier.toFixed(2)}
            </button>
          ))}
        </div>

        {/* AST-017: Dotted circular clock icon matching print1/print2 */}
        <button
          type="button"
          onClick={() => {
            sound.playClick();
            setHistoryModalOpen(true);
          }}
          aria-label="Abrir Histórico Completo"
          title="Histórico Completo & Fairness"
          className="shrink-0 w-7 h-7 rounded-full text-white/95 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none">
            <circle
              cx="12"
              cy="12"
              r="9.2"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeDasharray="2.3 2.5"
              strokeLinecap="round"
            />
            <path
              d="M12 7.2V12.2L15.4 14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </div>
  );

  return (
    <div className="w-full h-full flex-1 min-h-0 flex flex-col bg-[#0c131d] select-none overflow-hidden relative">
      {/* 1. UPPER CONTINUOUS STARRY SKY & PARALLAX FLIGHT STAGE */}
      <AviatorCanvas
        phase={phase}
        multiplier={currentMultiplier}
        countdown={countdown}
        countdownTotal={COUNTDOWN_SECONDS}
        activePlayers={activeSkyPlayers + activeUserInSkyCount}
        totalPlayers={totalConnectedPlayers}
        socialExpanded={socialExpanded}
        onToggleSocial={() => {
          sound.playClick();
          setSocialExpanded((s) => !s);
        }}
        stageToast={stageToast}
        projectedCashoutCents={projectedTotalCents > 0 ? projectedTotalCents : null}
        topSlot={topSkyOverlay}
      />

      {/* 2. BOTTOM DARK BETTING DOCK (#0c131d + 2 stacked #16202C cards + footer) */}
      <section
        aria-label="Painéis de Aposta"
        className="shrink-0 w-full bg-[#0d141f] border-t border-white/[0.06] px-2.5 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] flex flex-col gap-1 sm:gap-1.5 z-20"
      >
        <div className="w-full max-w-2xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-1.5 md:gap-2.5">
          <AviatorBetPanel
            panel={panelA}
            phase={phase}
            currentMultiplier={currentMultiplier}
            maxAffordableCents={player.realBalanceCents}
            onChangeBetCents={(next) => setPanelState('A', (prev) => ({ ...prev, betCents: next }))}
            onPlaceOrCancelBet={() => handlePlaceOrCancel('A')}
            onCashout={() => handleCashoutPanel('A')}
            onToggleAutoplay={() => handleToggleAutoplay('A')}
            onEditAutoplay={() => setAutoplayModalPanel('A')}
          />

          <AviatorBetPanel
            panel={panelB}
            phase={phase}
            currentMultiplier={currentMultiplier}
            maxAffordableCents={player.realBalanceCents}
            onChangeBetCents={(next) => setPanelState('B', (prev) => ({ ...prev, betCents: next }))}
            onPlaceOrCancelBet={() => handlePlaceOrCancel('B')}
            onCashout={() => handleCashoutPanel('B')}
            onToggleAutoplay={() => handleToggleAutoplay('B')}
            onEditAutoplay={() => setAutoplayModalPanel('B')}
          />
        </div>

        <footer className="w-full max-w-2xl mx-auto flex items-center justify-between px-1 pt-0.5 text-[10px] font-space text-slate-400">
          <span>89R · Aviator</span>
          <span className="tabular-nums">{clockText}</span>
        </footer>
      </section>

      {/* Expandable Live Bets Drawer Overlay (triggered from 76 / 259 ^ pill) */}
      {socialExpanded && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setSocialExpanded(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-t-3xl bg-[#16202C] border-t border-white/10 p-4 pb-safe shadow-2xl flex flex-col gap-2.5 max-h-[70vh]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-emerald-400">groups</span>
                <span className="font-sora text-[14px] font-bold text-white">
                  Apostas Ao Vivo
                </span>
                <span className="font-space text-[11px] text-slate-400 tabular-nums">
                  · {activeSkyPlayers + activeUserInSkyCount}/{totalConnectedPlayers}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSocialExpanded(false)}
                aria-label="Fechar Apostas Ao Vivo"
                className="w-8 h-8 rounded-lg bg-[#0d141f] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 overflow-y-auto pr-0.5">
              {[panelA, panelB]
                .filter((p) => p.activeInRound)
                .map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/35"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={player.avatarUrl}
                        alt="Você"
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover shrink-0"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="font-space text-[12px] font-bold text-emerald-300 truncate">
                          Você ({p.label})
                        </span>
                        <span className="font-space text-[10px] text-slate-300 tabular-nums">
                          {formatBRL(p.roundBetCents)}
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-space text-[11px] font-bold tabular-nums">
                      {p.cashedOut ? (
                        <span className="text-emerald-400">
                          {p.cashedOutMult.toFixed(2)}x · +{formatBRL(p.wonCents)}
                        </span>
                      ) : phase === 'crashed' ? (
                        <span className="text-red-400">Encerrada</span>
                      ) : (
                        <span className="text-white">Em voo</span>
                      )}
                    </div>
                  </div>
                ))}

              {liveBettors.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#0e151f] border border-white/[0.06]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={b.avatar}
                      alt={b.name}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover shrink-0"
                    />
                    <div className="flex flex-col min-w-0">
                      <span className="font-space text-[12px] font-semibold text-white truncate">
                        {b.name}
                      </span>
                      <span className="font-space text-[10px] text-slate-400 tabular-nums">
                        {formatBRL(b.betCents)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-space text-[11px] font-bold tabular-nums">
                    {b.status === 'cashed' ? (
                      <span className="text-emerald-400">
                        {b.cashedOutMultiplier?.toFixed(2)}x · +{formatBRL(b.cashedOutCents || 0)}
                      </span>
                    ) : b.status === 'crashed' ? (
                      <span className="text-red-400">Encerrada</span>
                    ) : (
                      <span className="text-slate-300">Em voo</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Autoplay + PRO Settings Modal */}
      {modalTargetPanel && (
        <AviatorAutoplayModal
          isOpen={Boolean(autoplayModalPanel)}
          panelLabel={modalTargetPanel.label}
          baseBetCents={modalTargetPanel.betCents}
          initialConfig={modalTargetPanel.autoplayConfig}
          onClose={() => setAutoplayModalPanel(null)}
          onStartAutoplay={(cfg) => handleStartAutoplay(modalTargetPanel.id, cfg)}
        />
      )}

      {/* Full History & Provably Fair Modal */}
      {historyModalOpen && (
        <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setHistoryModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-[#16202C] border border-white/10 p-4 pb-safe shadow-2xl flex flex-col gap-3 max-h-[82vh]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex flex-col">
                <span className="font-space text-[11px] text-primary font-bold uppercase">
                  Auditoria de Rodadas
                </span>
                <h2 className="font-sora text-[16px] font-extrabold text-white">
                  Histórico Completo
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalOpen(false)}
                aria-label="Fechar Histórico"
                className="w-10 h-10 rounded-xl bg-[#0d141f] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 overflow-y-auto py-1">
              {history.map((item) => (
                <div
                  key={item.id}
                  className={`px-2.5 py-1.5 rounded-lg text-[12px] font-space font-extrabold tabular-nums ${getAeroPillClass(
                    item.multiplier
                  )}`}
                  title={`Hash SHA-256: ${item.hash}`}
                >
                  {item.multiplier.toFixed(2)}x
                </div>
              ))}
            </div>

            <div className="rounded-xl bg-[#0d141f] border border-white/10 p-3 flex flex-col gap-1">
              <span className="font-space text-[10px] text-slate-400 uppercase font-bold">
                Hash Provably Fair da Rodada Atual (SHA-256)
              </span>
              <span className="font-mono text-[11px] text-primary break-all">{roundHash}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
