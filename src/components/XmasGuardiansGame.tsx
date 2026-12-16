import React, { useEffect, useRef, useState } from 'react';
import { PlayerState } from '../types/casino';
import { SpinApiResponse, SpinContextSnapshot } from '../game/types';
import { formatBRL } from '../utils/provablyFair';
import {
  buildXmasTelemetryResponse,
  computeMegawaysCount,
  executeXmasSpin,
  generateInitialColumns,
  getSpinCostCents,
  XMAS_BASE_BETS_CENTS,
  XMAS_SYMBOLS,
} from '../games/xmas-guardians/mathEngine';
import {
  BonusPurchaseKind,
  MegawaysColumns,
  SpecialBetMode,
  XmasSpinOutcome,
} from '../games/xmas-guardians/types';
import {
  GuardiansTopScene,
  MegawaysRibbon,
  preloadXmasCoreAssets,
  preloadXmasSecondaryAssets,
  SnowfallOverlay,
  XMAS_ASSET_PATHS,
  XmasSymbolArt,
} from '../games/xmas-guardians/XmasArtwork';
import { xmasAudio } from '../games/xmas-guardians/xmasAudio';
import {
  BonusBannerOverlay,
  BuyFeatureModal,
  SpecialBetsModal,
  XmasIntroScreen,
  XmasPaytableModal,
  XmasSplashScreen,
} from './XmasGuardiansModals';

interface XmasGuardiansGameProps {
  player: PlayerState;
  getSpinContext?: () => SpinContextSnapshot;
  onSpinCompleted?: (response: SpinApiResponse) => void;
  onUpdateBalance: (
    newBalanceCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => void;
  onRequireDeposit?: () => void;
  onToggleSound?: (soundEnabled: boolean) => void;
  onExit: () => void;
}

const SKIP_INTRO_KEY = 'vortex_xmas_skip_intro_v1';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export const XmasGuardiansGame: React.FC<XmasGuardiansGameProps> = ({
  player,
  getSpinContext,
  onSpinCompleted,
  onUpdateBalance,
  onRequireDeposit,
  onToggleSound,
  onExit,
}) => {
  const [phase, setPhase] = useState<'splash' | 'intro' | 'playing'>('splash');
  const [splashProgress, setSplashProgress] = useState(12);
  const [dontShowNextTime, setDontShowNextTime] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SKIP_INTRO_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Live Grid & Gameplay State
  const [columns, setColumns] = useState<MegawaysColumns>(() =>
    generateInitialColumns({
      isFreeSpins: false,
      isSuperFreeSpins: false,
      specialBetMode: 'normal',
      rng: Math.random,
      forceLengths: [4, 4, 5, 4, 4, 4],
    })
  );
  const [megawaysCount, setMegawaysCount] = useState<number>(() =>
    computeMegawaysCount(columns)
  );
  const [winningUids, setWinningUids] = useState<string[]>([]);
  const [isSpinning, setIsSpinning] = useState(false);
  const [reelsDropping, setReelsDropping] = useState(false);
  const [turboMode, setTurboMode] = useState(false);

  const [baseBetCents, setBaseBetCents] = useState<number>(200);
  const [specialBetMode, setSpecialBetMode] = useState<SpecialBetMode>('normal');
  const [lastWinCents, setLastWinCents] = useState<number>(0);

  // Modals
  const [buyModalOpen, setBuyModalOpen] = useState(false);
  const [specialModalOpen, setSpecialModalOpen] = useState(false);
  const [paytableOpen, setPaytableOpen] = useState(false);

  // Free Spins Loop State
  const [bonusState, setBonusState] = useState<{
    active: boolean;
    isSuper: boolean;
    spinsRemaining: number;
    totalSpins: number;
    multiplier: number;
    totalWinCents: number;
  }>({
    active: false,
    isSuper: false,
    spinsRemaining: 0,
    totalSpins: 0,
    multiplier: 1,
    totalWinCents: 0,
  });

  const [bonusOverlay, setBonusOverlay] = useState<{
    mode: 'intro' | 'summary' | null;
    isSuper: boolean;
    spinsAwarded: number;
    totalBonusWinCents: number;
  }>({
    mode: null,
    isSuper: false,
    spinsAwarded: 0,
    totalBonusWinCents: 0,
  });

  // Refs for fresh async values
  const mountedRef = useRef(true);
  const balanceRef = useRef(player.realBalanceCents);
  balanceRef.current = player.realBalanceCents;
  const consecutiveLossesRef = useRef(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdTriggeredRef = useRef(false);
  const bonusWaitResolverRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
      if (bonusWaitResolverRef.current) {
        bonusWaitResolverRef.current();
        bonusWaitResolverRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    xmasAudio.setMuted(!player.soundEnabled);
  }, [player.soundEnabled]);

  // Real asset preloading during splash so intro/grid/symbols render immediately without pop-in
  useEffect(() => {
    if (phase !== 'splash') return;
    let cancelled = false;
    const minWaitPromise = sleep(380);
    const maxWaitPromise = sleep(2600);
    const preloadPromise = preloadXmasCoreAssets((pct) => {
      if (!cancelled) {
        setSplashProgress((prev) => Math.max(prev, Math.min(98, pct)));
      }
    });

    Promise.race([Promise.all([preloadPromise, minWaitPromise]), maxWaitPromise]).then(() => {
      if (cancelled) return;
      setSplashProgress(100);
      preloadXmasSecondaryAssets();
      let skip = false;
      try {
        skip = window.localStorage.getItem(SKIP_INTRO_KEY) === '1';
      } catch {
        skip = false;
      }
      window.setTimeout(() => {
        if (!cancelled) {
          setPhase(skip ? 'playing' : 'intro');
        }
      }, 120);
    });

    return () => {
      cancelled = true;
    };
  }, [phase]);

  const handleToggleDontShow = () => {
    const next = !dontShowNextTime;
    setDontShowNextTime(next);
    try {
      if (next) window.localStorage.setItem(SKIP_INTRO_KEY, '1');
      else window.localStorage.removeItem(SKIP_INTRO_KEY);
    } catch {
      // Ignore storage error
    }
  };

  const animateCascades = async (
    outcome: XmasSpinOutcome,
    onStepMultiplier?: (nextMult: number) => void
  ): Promise<void> => {
    if (!mountedRef.current) return;
    setReelsDropping(true);
    xmasAudio.playSpinStart();
    await sleep(turboMode ? 150 : 280);
    if (!mountedRef.current) return;
    setReelsDropping(false);

    for (let i = 0; i < outcome.cascades.length; i++) {
      if (!mountedRef.current) return;
      const step = outcome.cascades[i];
      setColumns(step.columns);
      setMegawaysCount(step.megawaysCount);
      setWinningUids([]);

      if (i === 0) {
        xmasAudio.playReelStop(2);
      }

      if (step.winningUids.length > 0 && step.stepTotalWinCents > 0) {
        await sleep(turboMode ? 110 : 200);
        if (!mountedRef.current) return;
        setWinningUids(step.winningUids);
        xmasAudio.playCascadeWin(i);
        onStepMultiplier?.(step.totalMultiplierAfter);
        setLastWinCents((prev) => prev + step.stepTotalWinCents);
        await sleep(turboMode ? 240 : 460);
      }
    }

    if (!mountedRef.current) return;
    setWinningUids([]);
  };

  const waitForBonusContinue = (): Promise<void> =>
    new Promise((resolve) => {
      bonusWaitResolverRef.current = resolve;
    });

  const runFreeSpinsSequence = async (
    initialSpins: number,
    isSuper: boolean,
    initialMult: number
  ) => {
    let remaining = initialSpins;
    let totalSpins = initialSpins;
    let activeMult = initialMult;
    let bonusWinAcc = 0;

    setBonusState({
      active: true,
      isSuper,
      spinsRemaining: remaining,
      totalSpins,
      multiplier: activeMult,
      totalWinCents: 0,
    });

    while (remaining > 0 && mountedRef.current) {
      remaining -= 1;
      setBonusState((prev) => ({
        ...prev,
        spinsRemaining: remaining,
      }));

      const ctx = getSpinContext?.();
      const outcome = executeXmasSpin({
        baseBetCents,
        specialBetMode: 'normal',
        isFreeSpins: true,
        isSuperFreeSpins: isSuper,
        currentBonusMultiplier: activeMult,
        consecutiveLosses: 0,
        rtpContext: ctx
          ? {
              hasFirstDeposit: ctx.hasFirstDeposit,
              depositCount: ctx.depositCount,
              daysElapsed: ctx.daysElapsed,
              distinctDaysPlayed: ctx.distinctDaysPlayed,
            }
          : undefined,
      });

      await animateCascades(outcome, (nextMult) => {
        activeMult = nextMult;
        setBonusState((prev) => ({ ...prev, multiplier: nextMult }));
      });

      if (!mountedRef.current) return;

      if (outcome.totalWinCents > 0) {
        bonusWinAcc += outcome.totalWinCents;
        const newBal = balanceRef.current + outcome.totalWinCents;
        balanceRef.current = newBal;
        onUpdateBalance(newBal, {
          type: 'win',
          amountCents: outcome.totalWinCents,
          game: 'Xmas Guardians Megaways',
        });
        setBonusState((prev) => ({ ...prev, totalWinCents: bonusWinAcc }));
      }

      const telemetryRes = buildXmasTelemetryResponse(
        outcome,
        ctx?.userId || 'guest',
        balanceRef.current
      );
      onSpinCompleted?.(telemetryRes);

      if (outcome.freeSpinsTrigger.triggered) {
        remaining += outcome.freeSpinsTrigger.spinsAwarded;
        totalSpins += outcome.freeSpinsTrigger.spinsAwarded;
        xmasAudio.playScatterTrigger(isSuper);
        setBonusState((prev) => ({
          ...prev,
          spinsRemaining: remaining,
          totalSpins,
        }));
        await sleep(320);
      } else {
        await sleep(turboMode ? 180 : 380);
      }
    }

    if (!mountedRef.current) return;
    xmasAudio.playBigWin();
    setBonusOverlay({
      mode: 'summary',
      isSuper,
      spinsAwarded: totalSpins,
      totalBonusWinCents: bonusWinAcc,
    });
    await waitForBonusContinue();
    if (!mountedRef.current) return;

    setBonusState({
      active: false,
      isSuper: false,
      spinsRemaining: 0,
      totalSpins: 0,
      multiplier: 1,
      totalWinCents: 0,
    });
  };

  const executeRound = async (purchaseKind: BonusPurchaseKind | null = null) => {
    if (isSpinning || bonusState.active) return;

    const costCents = getSpinCostCents(baseBetCents, specialBetMode, purchaseKind);
    if (balanceRef.current < costCents) {
      setBuyModalOpen(false);
      onRequireDeposit?.();
      return;
    }

    setBuyModalOpen(false);
    setSpecialModalOpen(false);
    setIsSpinning(true);
    setLastWinCents(0);

    // Deduct bet BEFORE crediting win so rollover, 1st-bet flash bonus & ledger remain atomic
    const balanceAfterBet = Math.max(0, balanceRef.current - costCents);
    balanceRef.current = balanceAfterBet;
    onUpdateBalance(balanceAfterBet, {
      type: 'bet',
      amountCents: costCents,
      game: 'Xmas Guardians Megaways',
    });

    const ctx = getSpinContext?.();
    const outcome = executeXmasSpin({
      baseBetCents,
      specialBetMode,
      purchaseKind,
      consecutiveLosses: consecutiveLossesRef.current,
      rtpContext: ctx
        ? {
            hasFirstDeposit: ctx.hasFirstDeposit,
            depositCount: ctx.depositCount,
            daysElapsed: ctx.daysElapsed,
            distinctDaysPlayed: ctx.distinctDaysPlayed,
          }
        : undefined,
    });

    await animateCascades(outcome);
    if (!mountedRef.current) return;

    if (outcome.totalWinCents > 0) {
      consecutiveLossesRef.current = 0;
      const newBal = balanceRef.current + outcome.totalWinCents;
      balanceRef.current = newBal;
      onUpdateBalance(newBal, {
        type: 'win',
        amountCents: outcome.totalWinCents,
        game: 'Xmas Guardians Megaways',
      });
      if (outcome.totalWinCents >= costCents * 10) {
        xmasAudio.playBigWin();
      }
    } else {
      consecutiveLossesRef.current += 1;
    }

    const telemetryRes = buildXmasTelemetryResponse(
      outcome,
      ctx?.userId || 'guest',
      balanceRef.current
    );
    onSpinCompleted?.(telemetryRes);

    if (outcome.freeSpinsTrigger.triggered) {
      xmasAudio.playScatterTrigger(outcome.freeSpinsTrigger.isSuper);
      setBonusOverlay({
        mode: 'intro',
        isSuper: outcome.freeSpinsTrigger.isSuper,
        spinsAwarded: outcome.freeSpinsTrigger.spinsAwarded,
        totalBonusWinCents: 0,
      });
      await waitForBonusContinue();
      if (!mountedRef.current) return;

      await runFreeSpinsSequence(
        outcome.freeSpinsTrigger.spinsAwarded,
        outcome.freeSpinsTrigger.isSuper,
        outcome.startingBonusMultiplier
      );
    }

    if (mountedRef.current) {
      setIsSpinning(false);
    }
  };

  const currentBetIdx = XMAS_BASE_BETS_CENTS.indexOf(
    baseBetCents as (typeof XMAS_BASE_BETS_CENTS)[number]
  );
  const safeBetIdx = currentBetIdx >= 0 ? currentBetIdx : 0;
  const totalSpinCostCents = getSpinCostCents(baseBetCents, specialBetMode, null);

  const handleSpinPointerDown = () => {
    if (isSpinning || bonusState.active) return;
    holdTriggeredRef.current = false;
    holdTimerRef.current = window.setTimeout(() => {
      holdTriggeredRef.current = true;
      setTurboMode((prev) => !prev);
      xmasAudio.playSpinStart();
    }, 450);
  };

  const handleSpinPointerUp = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (!holdTriggeredRef.current) {
      void executeRound(null);
    }
  };

  const cycleQuickSpecialBet = () => {
    if (isSpinning || bonusState.active) return;
    setSpecialBetMode((prev) =>
      prev === 'normal' ? 'ante1' : prev === 'ante1' ? 'ante2' : 'normal'
    );
  };

  return (
    <div className="relative w-full h-full bg-[#020617] flex items-center justify-center overflow-hidden">
      {/* Desktop Wide Festive Aurora City Surround */}
      <img
        src={XMAS_ASSET_PATHS.bgDesktopAurora}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="hidden sm:block pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-35 blur-[4px] scale-105"
      />
      <div
        aria-hidden="true"
        className="hidden sm:block pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,rgba(14,116,144,0.22),rgba(2,6,23,0.92)_75%)]"
      />

      {/* Centered 9:16 Game Viewport */}
      <div className="relative w-full max-w-[460px] h-full bg-[#060b16] sm:border-x sm:border-sky-400/25 shadow-[0_0_60px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden">
        {phase === 'splash' && <XmasSplashScreen progressPct={splashProgress} />}

        {phase === 'intro' && (
          <XmasIntroScreen
            dontShowNextTime={dontShowNextTime}
            onToggleDontShow={handleToggleDontShow}
            onStart={() => setPhase('playing')}
            onExit={onExit}
          />
        )}

        {phase === 'playing' && (
          <div className="relative w-full h-full flex flex-col justify-between overflow-hidden select-none bg-[#060b16]">
            {/* Full Vertical Winter City Backdrop (Switches dynamically between Base, Ice, Portals & Coins!) */}
            <img
              src={
                bonusOverlay.mode === 'summary'
                  ? XMAS_ASSET_PATHS.bgBonusCoins
                  : bonusState.active
                    ? bonusState.isSuper
                      ? XMAS_ASSET_PATHS.bgBonusPortals
                      : XMAS_ASSET_PATHS.bgBonusIce
                    : XMAS_ASSET_PATHS.bgBaseStreet
              }
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-bottom transition-opacity duration-500"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/30 via-transparent to-slate-950/55"
            />

            <SnowfallOverlay />

            {/* Compact Top HUD */}
            <header className="relative z-30 flex items-center justify-between gap-2 px-2.5 pt-2 pb-1 bg-slate-950/75 border-b border-white/15 backdrop-blur-xs">
              <button
                type="button"
                onClick={onExit}
                className="h-8 px-2.5 rounded-lg bg-slate-900/90 border border-white/15 text-[11.5px] font-space font-bold text-white/95 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">arrow_back</span>
                <span>Lobby</span>
              </button>

              <div className="flex flex-col items-center leading-none">
                <span className="text-[9px] font-space uppercase tracking-wider text-sky-200/80">
                  Saldo Disponível
                </span>
                <span className="font-sora text-[14px] font-extrabold text-amber-300 tabular-nums mt-0.5">
                  {formatBRL(player.realBalanceCents)}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaytableOpen(true)}
                  aria-label="Tabela de pagamentos"
                  title="Ver quanto paga cada símbolo"
                  className="w-8 h-8 rounded-full bg-slate-900/90 border border-amber-300/40 hover:border-amber-300 flex items-center justify-center cursor-pointer active:scale-95"
                >
                  <img
                    src={XMAS_ASSET_PATHS.uiInfo}
                    alt="Info"
                    className="w-6 h-6 object-contain"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSound?.(!player.soundEnabled)}
                  aria-label={player.soundEnabled ? 'Silenciar áudio' : 'Ativar áudio'}
                  className="w-8 h-8 rounded-full bg-slate-900/90 border border-white/15 flex items-center justify-center cursor-pointer active:scale-95"
                >
                  <img
                    src={player.soundEnabled ? XMAS_ASSET_PATHS.uiSoundOn : XMAS_ASSET_PATHS.uiSoundOff}
                    alt=""
                    className="w-6 h-6 object-contain"
                  />
                </button>
              </div>
            </header>

            {/* Official Top Aurora Scene (Total Multiplier Chest + Guardians + Clean Logo) */}
            <div className="relative z-10 w-full shrink-0">
              <GuardiansTopScene
                variant="main"
                bonusActive={bonusState.active}
                bonusMultiplier={bonusState.multiplier}
              />
            </div>

            {/* Megaways Ribbon + Official Crimson/Gold Snow-Trimmed 6-Reel Grid */}
            <div className="relative z-20 px-1.5 -mt-4 flex flex-col items-center shrink-0">
              <MegawaysRibbon count={megawaysCount} className="-mb-2 z-30" />

              <div className="relative w-full h-[284px] sm:h-[318px] rounded-xl border-[3px] border-[#facc15] bg-[#450a0a] p-[3px] shadow-[0_0_0_1.5px_#78350f,0_14px_34px_rgba(0,0,0,0.9)] overflow-visible">
                {/* Crimson 6-column Grid Backing Behind Symbols (z-0) */}
                <img
                  src={XMAS_ASSET_PATHS.gridFrame}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute inset-0 w-full h-full object-fill z-0 rounded-[9px]"
                />

                {/* Snowy Icicle Trim on Top Corners */}
                <img
                  src={XMAS_ASSET_PATHS.icicleStrip}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute -top-2 left-0 w-[33%] h-4 object-cover object-left z-20"
                />
                <img
                  src={XMAS_ASSET_PATHS.icicleStrip}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute -top-2 right-0 w-[33%] h-4 object-cover object-right z-20"
                />

                <div className="relative z-10 w-full h-full grid grid-cols-6 gap-[2.5px] overflow-hidden rounded-[6px]">
                  {columns.map((col, colIdx) => (
                    <div
                      key={colIdx}
                      style={{ transitionDelay: `${colIdx * 28}ms` }}
                      className={`flex flex-col gap-[2.5px] h-full min-h-0 overflow-hidden transition-all duration-200 ${
                        reelsDropping ? '-translate-y-2 opacity-60' : 'translate-y-0 opacity-100'
                      }`}
                    >
                      {col.map((cell) => {
                        const meta = XMAS_SYMBOLS[cell.symbol];
                        const isWinner = winningUids.includes(cell.uid);
                        return (
                          <div
                            key={cell.uid}
                            style={{
                              flex: `${cell.rowSpan} 1 0%`,
                              background: meta.bgGradient,
                              borderColor: isWinner ? '#fef08a' : 'rgba(250,204,21,0.45)',
                            }}
                            className={`relative rounded-[3px] border flex items-center justify-center overflow-hidden min-h-0 transition-transform duration-150 ${
                              isWinner
                                ? 'scale-[1.03] ring-2 ring-[#fef08a] shadow-[0_0_16px_rgba(250,204,21,0.9)] z-10'
                                : ''
                            }`}
                          >
                            <XmasSymbolArt
                              symbol={cell.symbol}
                              wildMult={cell.wildMult}
                              rowSpan={cell.rowSpan}
                              compact={col.length >= 6}
                            />
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {/* Clean Snow Mound Trim Under Reels */}
              <img
                src={XMAS_ASSET_PATHS.snowMound}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="pointer-events-none w-[99%] h-8 object-contain -mt-2.5 z-20 drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]"
              />
            </div>

            {/* Snowdrift Win Status Strip + Twin Garland/Fairy-Lit Banners */}
            <div className="relative z-20 px-2 pt-0.5 pb-1 flex flex-col items-center gap-1.5">
              <div className="text-center leading-tight min-h-[26px] flex items-center justify-center">
                {bonusState.active ? (
                  <span
                    className="font-['Barlow_Condensed',sans-serif] text-[19px] font-black tracking-wide text-[#fef08a] uppercase tabular-nums"
                    style={{ textShadow: '0 2px 0 #451a03, 0 3px 10px rgba(0,0,0,0.95)' }}
                  >
                    {bonusState.isSuper ? 'SUPER RODADAS' : 'RODADAS GRÁTIS'} ·{' '}
                    {bonusState.spinsRemaining} RESTANTES · {bonusState.multiplier}X
                  </span>
                ) : lastWinCents > 0 ? (
                  <span
                    className="font-['Barlow_Condensed',sans-serif] text-[24px] font-black tracking-wide uppercase tabular-nums"
                    style={{ textShadow: '0 2px 0 #451a03, 0 4px 12px rgba(0,0,0,0.95)' }}
                  >
                    <span className="text-[#facc15]">GANHO </span>
                    <span className="text-white">{formatBRL(lastWinCents)}</span>
                  </span>
                ) : (
                  <span
                    className="font-['Barlow_Condensed',sans-serif] text-[22px] font-black tracking-wide text-white uppercase"
                    style={{ textShadow: '0 2px 0 #0f172a, 0 4px 12px rgba(0,0,0,0.95)' }}
                  >
                    {isSpinning ? 'BOA SORTE!' : 'FAÇA SUAS APOSTAS!'}
                  </span>
                )}
              </div>

              {/* Twin Festive Banners from Extracted Atlas (Garlands + Bells + Fairy Lights already baked cleanly) */}
              <div className="w-full grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isSpinning || bonusState.active}
                  onClick={() => setBuyModalOpen(true)}
                  className="relative min-h-[66px] px-2.5 pt-3 pb-2 flex flex-col items-center justify-center text-center hover:brightness-110 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                >
                  <img
                    src={XMAS_ASSET_PATHS.bannerBuyPanel}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none select-none absolute inset-0 w-full h-full object-fill drop-shadow-[0_6px_16px_rgba(0,0,0,0.75)]"
                  />
                  <span
                    className="relative z-10 font-['Barlow_Condensed',sans-serif] text-[15px] font-black text-white uppercase leading-none"
                    style={{ textShadow: '0 1.5px 3px rgba(0,0,0,0.95)' }}
                  >
                    COMPRAR BÔNUS
                  </span>
                  <span
                    className="relative z-10 font-['Barlow_Condensed',sans-serif] text-[12.5px] font-black text-[#fef08a] uppercase leading-none mt-0.5"
                    style={{ textShadow: '0 1.5px 3px rgba(0,0,0,0.95)' }}
                  >
                    2 OPÇÕES
                  </span>
                </button>

                <div className="relative min-h-[66px] px-2.5 pt-3 pb-2 flex items-center justify-between gap-1">
                  <img
                    src={XMAS_ASSET_PATHS.bannerSpecialPanel}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none select-none absolute inset-0 w-full h-full object-fill drop-shadow-[0_6px_16px_rgba(0,0,0,0.75)]"
                  />
                  <button
                    type="button"
                    disabled={isSpinning || bonusState.active}
                    onClick={() => setSpecialModalOpen(true)}
                    className="relative z-10 flex-1 flex flex-col items-center justify-center text-center disabled:opacity-50 cursor-pointer"
                  >
                    <span
                      className="font-['Barlow_Condensed',sans-serif] text-[13.5px] font-black text-white uppercase leading-none"
                      style={{ textShadow: '0 1.5px 3px rgba(0,0,0,0.95)' }}
                    >
                      APOSTAS ESPECIAIS
                    </span>
                    <span
                      className="font-['Barlow_Condensed',sans-serif] text-[11.5px] font-black text-[#fef08a] uppercase leading-none mt-0.5"
                      style={{ textShadow: '0 1.5px 3px rgba(0,0,0,0.95)' }}
                    >
                      {specialBetMode === 'ante1'
                        ? 'ANTE 1 · 3X ATIVO'
                        : specialBetMode === 'ante2'
                          ? 'ANTE 2 · 7X ATIVO'
                          : '2 OPÇÕES'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isSpinning || bonusState.active}
                    onClick={cycleQuickSpecialBet}
                    aria-label="Alternar aposta especial rápida"
                    className={`relative z-10 w-10 h-6 rounded-full border-2 flex items-center px-0.5 transition-colors cursor-pointer shrink-0 shadow-inner ${
                      specialBetMode !== 'normal'
                        ? 'bg-emerald-600 border-emerald-200 justify-end'
                        : 'bg-[#450a0a]/90 border-amber-300 justify-start'
                    }`}
                  >
                    <span className="w-4.5 h-4.5 rounded-full bg-gradient-to-b from-[#fef08a] to-[#d97706] border border-[#78350f] flex items-center justify-center text-slate-950 shadow">
                      <span className="material-symbols-outlined text-[13px] font-bold">
                        arrow_forward
                      </span>
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Cobblestone Bottom Spin Controls + Compact Info Button */}
            <footer className="relative z-20 px-3 pt-1 pb-2.5 flex flex-col items-center gap-1.5">
              <div className="w-full flex items-center justify-between max-w-[310px]">
                <button
                  type="button"
                  onClick={() => setPaytableOpen(true)}
                  aria-label="Quanto paga cada símbolo"
                  title="Ver quanto paga cada símbolo"
                  className="w-9 h-9 rounded-full bg-slate-950/75 border border-amber-300/60 hover:border-amber-300 backdrop-blur-xs flex items-center justify-center cursor-pointer active:scale-95 shadow-lg"
                >
                  <img
                    src={XMAS_ASSET_PATHS.uiInfo}
                    alt="Info"
                    className="w-7 h-7 object-contain"
                  />
                </button>

                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    disabled={isSpinning || bonusState.active || safeBetIdx <= 0}
                    onClick={() => setBaseBetCents(XMAS_BASE_BETS_CENTS[safeBetIdx - 1])}
                    aria-label="Diminuir aposta"
                    className="w-11 h-11 rounded-full bg-slate-950/65 border border-white/40 backdrop-blur-xs flex items-center justify-center disabled:opacity-40 cursor-pointer active:scale-95 shadow-lg"
                  >
                    <img
                      src={XMAS_ASSET_PATHS.uiMinus}
                      alt="-"
                      className="w-8 h-8 object-contain"
                    />
                  </button>

                  <button
                    type="button"
                    disabled={isSpinning || bonusState.active}
                    onPointerDown={handleSpinPointerDown}
                    onPointerUp={handleSpinPointerUp}
                    onPointerLeave={() => {
                      if (holdTimerRef.current) {
                        window.clearTimeout(holdTimerRef.current);
                        holdTimerRef.current = null;
                      }
                    }}
                    aria-label="Girar rolos"
                    className="relative w-[74px] h-[74px] rounded-full bg-slate-950/70 border-[3px] border-white shadow-[0_0_26px_rgba(255,255,255,0.38)] backdrop-blur-xs flex flex-col items-center justify-center hover:scale-105 active:scale-95 disabled:opacity-60 transition-transform cursor-pointer"
                  >
                    <img
                      src={XMAS_ASSET_PATHS.uiSpinArrows}
                      alt=""
                      aria-hidden="true"
                      className={`w-[50px] h-[50px] object-contain ${
                        isSpinning ? 'animate-spin' : ''
                      }`}
                    />
                    <span className="text-[7px] font-space font-bold uppercase tracking-wider text-amber-200 leading-none -mt-1">
                      {turboMode ? 'TURBO ON' : 'SEGURE TURBO'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      isSpinning ||
                      bonusState.active ||
                      safeBetIdx >= XMAS_BASE_BETS_CENTS.length - 1
                    }
                    onClick={() => setBaseBetCents(XMAS_BASE_BETS_CENTS[safeBetIdx + 1])}
                    aria-label="Aumentar aposta"
                    className="w-11 h-11 rounded-full bg-slate-950/65 border border-white/40 backdrop-blur-xs flex items-center justify-center disabled:opacity-40 cursor-pointer active:scale-95 shadow-lg"
                  >
                    <img
                      src={XMAS_ASSET_PATHS.uiPlus}
                      alt="+"
                      className="w-8 h-8 object-contain"
                    />
                  </button>
                </div>

                {/* Spacer to keep Spin center-aligned */}
                <div className="w-9 h-9" aria-hidden="true" />
              </div>

              <div className="w-full flex items-center justify-between text-[11px] font-space text-white/90 px-2 py-1 rounded-lg bg-slate-950/75 border border-white/10 tabular-nums">
                <span>
                  Base: <strong className="text-white">{formatBRL(baseBetCents)}</strong>
                </span>
                <span>
                  Aposta Total:{' '}
                  <strong className="text-amber-300">{formatBRL(totalSpinCostCents)}</strong>
                </span>
              </div>
            </footer>

            {/* Modals & Bonus Overlays */}
            <XmasPaytableModal
              isOpen={paytableOpen}
              baseBetCents={baseBetCents}
              onClose={() => setPaytableOpen(false)}
            />

            <BuyFeatureModal
              isOpen={buyModalOpen}
              baseBetCents={baseBetCents}
              balanceCents={player.realBalanceCents}
              onChangeBaseBet={setBaseBetCents}
              onBuy={(kind) => void executeRound(kind)}
              onClose={() => setBuyModalOpen(false)}
            />

            <SpecialBetsModal
              isOpen={specialModalOpen}
              baseBetCents={baseBetCents}
              activeMode={specialBetMode}
              onChangeBaseBet={setBaseBetCents}
              onSelectMode={setSpecialBetMode}
              onClose={() => setSpecialModalOpen(false)}
            />

            <BonusBannerOverlay
              mode={bonusOverlay.mode}
              isSuper={bonusOverlay.isSuper}
              spinsAwarded={bonusOverlay.spinsAwarded}
              totalBonusWinCents={bonusOverlay.totalBonusWinCents}
              onContinue={() => {
                setBonusOverlay((prev) => ({ ...prev, mode: null }));
                if (bonusWaitResolverRef.current) {
                  const res = bonusWaitResolverRef.current;
                  bonusWaitResolverRef.current = null;
                  res();
                }
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
