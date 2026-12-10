import React, { useEffect, useRef, useState } from 'react';
import { PlayerState } from '../types/casino';
import { FortuneTigerEngine } from '../game/FortuneTigerEngine';
import { SpinApiResponse, SpinContextSnapshot } from '../game/types';

interface SlotGameProps {
  player: PlayerState;
  getSpinContext?: () => SpinContextSnapshot;
  onSpinCompleted?: (response: SpinApiResponse) => void;
  onUpdateBalance: (
    newBalanceCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => void;
  onRequireDeposit?: () => void;
  onToggleSound?: (soundEnabled: boolean) => void;
  onErrorToast?: (message: string) => void;
  onExit?: () => void;
}

export const SlotGame: React.FC<SlotGameProps> = ({
  player,
  getSpinContext,
  onSpinCompleted,
  onUpdateBalance,
  onRequireDeposit,
  onToggleSound,
  onErrorToast,
  onExit,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FortuneTigerEngine | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [errorKind, setErrorKind] = useState<'network' | 'renderer'>('renderer');
  const [retryNonce, setRetryNonce] = useState<number>(0);

  // Keep latest callbacks & player state accessible inside PixiJS without re-initializing WebGL
  const balanceRef = useRef<number>(player.realBalanceCents);
  balanceRef.current = player.realBalanceCents;

  const spinContextRef = useRef(getSpinContext);
  spinContextRef.current = getSpinContext;

  const spinCompletedRef = useRef(onSpinCompleted);
  spinCompletedRef.current = onSpinCompleted;

  const updateBalanceRef = useRef(onUpdateBalance);
  updateBalanceRef.current = onUpdateBalance;

  const requireDepositRef = useRef(onRequireDeposit);
  requireDepositRef.current = onRequireDeposit;

  const toggleSoundRef = useRef(onToggleSound);
  toggleSoundRef.current = onToggleSound;

  const errorToastRef = useRef(onErrorToast);
  errorToastRef.current = onErrorToast;

  const exitRef = useRef(onExit);
  exitRef.current = onExit;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    let lastProgress = 0;
    const initStartedAt = Date.now();
    let lastProgressAt = initStartedAt;

    setStatus('loading');
    setLoadProgress(0);
    setErrorKind('renderer');

    const engine = new FortuneTigerEngine(host, {
      initialBalanceCents: balanceRef.current,
      initialBetCents: 1000,
      soundEnabled: player.soundEnabled,
      getSpinContext: () =>
        spinContextRef.current?.() ?? {
          userId: 'guest',
          consecutiveLosses: 0,
          sessionNetCents: 0,
          spinVelocity: 0,
          rolloverTargetCents: 0,
          rolloverCurrentCents: 0,
          withdrawableBalanceCents: balanceRef.current,
          lockedBalanceCents: 0,
          hasFirstDeposit: false,
        },
      onLoadProgress: (pct) => {
        if (!cancelled) {
          if (pct > lastProgress) {
            lastProgress = pct;
            lastProgressAt = Date.now();
          }
          setLoadProgress(pct);
        }
      },
      onSpinCompleted: (response) => {
        spinCompletedRef.current?.(response);
      },
      onBetCommitted: (betCents, balanceAfterBetCents) => {
        updateBalanceRef.current(balanceAfterBetCents, {
          type: 'bet',
          amountCents: betCents,
          game: 'Fortune Tiger',
        });
      },
      onWinCredited: (winCents, newBalanceCents) => {
        updateBalanceRef.current(newBalanceCents, {
          type: 'win',
          amountCents: winCents,
          game: 'Fortune Tiger',
        });
      },
      onInsufficientBalance: () => {
        requireDepositRef.current?.();
      },
      onOpenDeposit: () => {
        requireDepositRef.current?.();
      },
      onToggleSound: (enabled) => {
        toggleSoundRef.current?.(enabled);
      },
      onError: (message) => {
        errorToastRef.current?.(message);
      },
      onExit: () => {
        exitRef.current?.();
      },
    });

    engineRef.current = engine;

    const watchdogId = window.setInterval(() => {
      if (cancelled) return;
      const now = Date.now();
      const stalledMs = now - lastProgressAt;
      const totalMs = now - initStartedAt;
      if (stalledMs > 20000 || totalMs > 45000) {
        cancelled = true;
        window.clearInterval(watchdogId);
        engineRef.current = null;
        engine.destroy();
        setErrorKind('network');
        setStatus('error');
      }
    }, 2000);

    engine
      .init()
      .then(() => {
        window.clearInterval(watchdogId);
        if (!cancelled) {
          setStatus('ready');
          engine.setBalanceCents(balanceRef.current);
        }
      })
      .catch((err) => {
        window.clearInterval(watchdogId);
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '';
          setErrorKind(msg.startsWith('ASSET_LOAD:') ? 'network' : 'renderer');
          setStatus('error');
        }
      });

    return () => {
      cancelled = true;
      window.clearInterval(watchdogId);
      engineRef.current = null;
      engine.destroy();
    };
  }, [retryNonce]);

  // Synchronize external wallet changes (PIX deposits, mission claims, etc.) into the PixiJS HUD
  useEffect(() => {
    engineRef.current?.setBalanceCents(player.realBalanceCents);
  }, [player.realBalanceCents]);

  // Synchronize site sound toggle into the PixiJS audio synthesizer
  useEffect(() => {
    engineRef.current?.setMuted(!player.soundEnabled);
  }, [player.soundEnabled]);

  return (
    <section
      className="relative w-full h-dvh flex items-center justify-center overflow-hidden overscroll-none select-none touch-manipulation bg-[radial-gradient(circle_at_50%_30%,#4a040b_0%,#180205_65%,#0d0103_100%)]"
      aria-label="Palco de jogo Fortune Tiger em PixiJS"
    >
      <div className="relative w-full sm:w-auto sm:max-w-[460px] h-dvh max-h-dvh sm:aspect-[9/16] mx-auto overflow-hidden sm:shadow-[0_0_70px_rgba(0,0,0,0.88)] bg-[#220206]">
        <div ref={hostRef} className="w-full h-full" />

        {status === 'loading' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#220206] text-[#ffd55a] px-8">
            <div className="w-10 h-10 rounded-full border-2 border-[#ffd55a]/30 border-t-[#ffd55a] animate-spin" />
            <p
              className="text-base sm:text-lg font-bold tracking-wide text-center"
              style={{ fontFamily: 'Cinzel, serif' }}
            >
              Carregando Fortune Tiger...
            </p>
            <div className="w-44 h-1.5 rounded-full bg-[#4a0b12] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#ffd55a] transition-all duration-200"
                style={{ width: `${Math.max(8, loadProgress)}%` }}
              />
            </div>
            <span className="text-xs font-semibold text-[#fde68a]/80">
              {loadProgress}%
            </span>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#220206] px-6 text-center text-[#fff2d6] gap-4">
            <span className="material-symbols-outlined text-[40px] text-primary">warning</span>
            <p className="text-sm sm:text-base font-semibold max-w-sm">
              {errorKind === 'network'
                ? 'O carregamento demorou mais que o esperado. Verifique sua conexão e tente novamente.'
                : 'Não foi possível inicializar o renderizador gráfico neste navegador.'}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="px-5 h-11 rounded-xl bg-[#f59e0b] text-[#1a0305] font-bold text-sm cursor-pointer active:scale-95 transition-transform"
              >
                Tentar Novamente
              </button>
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  className="px-4 h-11 rounded-xl bg-[#450a12] border border-[#ffd55a]/40 text-[#fde68a] font-semibold text-sm cursor-pointer active:scale-95 transition-transform"
                >
                  Voltar
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
