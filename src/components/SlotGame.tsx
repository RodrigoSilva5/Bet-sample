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

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    setStatus('loading');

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
    });

    engineRef.current = engine;

    engine
      .init()
      .then(() => {
        if (!cancelled) {
          setStatus('ready');
          engine.setBalanceCents(balanceRef.current);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('error');
        }
      });

    return () => {
      cancelled = true;
      engineRef.current = null;
      engine.destroy();
    };
  }, []);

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
      className="relative w-full h-dvh flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_30%,#4a040b_0%,#180205_65%,#0d0103_100%)]"
      aria-label="Palco de jogo Fortune Tiger em PixiJS"
    >
      <div className="relative w-full max-w-[430px] h-dvh max-h-dvh aspect-[9/16] mx-auto overflow-hidden shadow-[0_0_70px_rgba(0,0,0,0.88)] bg-[#220206]">
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            aria-label="Voltar ao Lobby"
            className="absolute top-2.5 left-2.5 z-30 min-h-[40px] px-3 rounded-xl bg-[#2b0408]/85 hover:bg-[#3f060d] border border-[#d4a037]/75 text-[#ffd55a] text-[12px] font-space font-bold flex items-center gap-1 backdrop-blur-sm transition-transform active:scale-95 cursor-pointer shadow-md"
          >
            <span className="material-symbols-outlined text-[17px]">arrow_back</span>
            <span>Voltar</span>
          </button>
        )}

        <div ref={hostRef} className="w-full h-full" />

        {status === 'loading' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#220206] text-[#ffd55a]">
            <div className="w-10 h-10 rounded-full border-2 border-[#ffd55a]/30 border-t-[#ffd55a] animate-spin" />
            <p
              className="text-base sm:text-lg font-bold tracking-wide"
              style={{ fontFamily: 'Cinzel, serif' }}
            >
              Carregando Fortune Tiger...
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#220206] px-6 text-center text-[#fff2d6] gap-3">
            <span className="material-symbols-outlined text-[40px] text-primary">warning</span>
            <p className="text-sm sm:text-base font-semibold max-w-sm">
              Não foi possível inicializar o renderizador WebGL neste navegador.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
