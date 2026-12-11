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
  const [status, setStatus] = useState<'loading' | 'ready_to_start' | 'ready' | 'error'>('loading');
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
          setLoadProgress(100);
          setStatus('ready_to_start');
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

  const handleStartGame = () => {
    engineRef.current?.unlockAudio();
    setStatus('ready');
    window.requestAnimationFrame(() => {
      engineRef.current?.refreshViewport();
    });
  };

  return (
    <section
      className="fixed inset-0 z-30 w-full h-full flex items-center justify-center overflow-hidden overscroll-none select-none touch-manipulation bg-[#09020f]"
      aria-label="Palco de jogo Fortune Tiger em PixiJS"
    >
      <div className="relative w-full h-full overflow-hidden bg-[#09020f]">
        <div ref={hostRef} className="w-full h-full" />

        {(status === 'loading' || status === 'ready_to_start') && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#09020f] overflow-hidden [container-type:size]">
            {/* Ambient blurred extension for ultrawide/landscape screens */}
            <img
              src="/assets/aistudio/1796951485377_26247bb1.jpg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 brightness-90 pointer-events-none select-none"
            />

            {/* Active 672x1370 artwork frame (clips baked black bottom strip) filling 100% screen on portrait/mobile */}
            <div className="relative w-[min(100cqw,calc(100cqh*672/1370))] [@media(max-aspect-ratio:78/100)]:w-[max(100cqw,calc(100cqh*672/1370))] [@media(min-aspect-ratio:78/100)]:[mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)] aspect-[672/1370] overflow-hidden select-none">
              <img
                src="/assets/aistudio/1796951485377_26247bb1.jpg"
                alt="Fortune Tiger"
                className="absolute top-0 left-0 w-full h-[108.98%] max-w-none object-fill pointer-events-none select-none"
              />

              {status === 'loading' && (
                <>
                  {/* Loading track & animated progress fill seated cleanly between tagline and footer notice */}
                  <div className="absolute top-[74.82%] left-[20.68%] w-[58.48%] h-[1.61%] rounded-full bg-[#16051c]/90 border border-[#ffd55a]/35 p-[2px] shadow-[0_2px_10px_rgba(0,0,0,0.75)] overflow-hidden pointer-events-none">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#f59e0b] via-[#fde047] to-[#4ade80] shadow-[0_0_10px_rgba(253,224,71,0.85)] transition-[width] duration-200"
                      style={{ width: `${Math.max(4, loadProgress)}%` }}
                    />
                  </div>

                  {/* Dynamic percentage readout */}
                  <div className="absolute top-[77.23%] left-1/2 -translate-x-1/2 flex items-center justify-center pointer-events-none">
                    <span className="text-[clamp(11px,3.2cqw,14px)] font-semibold text-white tracking-tight leading-none whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                      Carregando [{loadProgress}%]
                    </span>
                  </div>
                </>
              )}

              {status === 'ready_to_start' && (
                <button
                  type="button"
                  onClick={handleStartGame}
                  aria-label="Começar Fortune Tiger"
                  className="absolute top-[73.14%] left-1/2 -translate-x-1/2 w-[56%] aspect-[896/209] overflow-hidden cursor-pointer active:scale-95 hover:brightness-110 transition-all drop-shadow-[0_8px_18px_rgba(168,26,184,0.55)] focus:outline-none"
                >
                  <img
                    src="/assets/aistudio/1000379650_0102b603.png"
                    alt="Começar"
                    className="absolute w-[228.57%] h-[244.98%] -left-[64.29%] -top-[72.25%] max-w-none pointer-events-none select-none"
                  />
                </button>
              )}
            </div>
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
