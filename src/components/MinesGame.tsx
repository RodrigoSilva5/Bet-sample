import React, { useState } from 'react';
import { PlayerState } from '../types/casino';
import {
  MINES_TOTAL_TILES,
  generateMinePositions,
  minesMultiplierBps,
  formatBRL,
  sha256,
} from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface MinesGameProps {
  player: PlayerState;
  onUpdateBalance: (
    newBalanceCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => void;
  onRequireDeposit?: () => void;
}

export const MinesGame: React.FC<MinesGameProps> = ({
  player,
  onUpdateBalance,
  onRequireDeposit,
}) => {
  const [betCents, setBetCents] = useState<number>(1000); // R$ 10,00
  const [minesCount, setMinesCount] = useState<number>(3);
  const [gameState, setGameState] = useState<'idle' | 'playing' | 'busted' | 'cashed'>('idle');
  const [minePositions, setMinePositions] = useState<number[]>([]);
  const [revealedTiles, setRevealedTiles] = useState<number[]>([]);
  const [showRules, setShowRules] = useState<boolean>(false);

  // Screen shake on explosion
  const [isShaking, setIsShaking] = useState<boolean>(false);

  const currentMultiplierBps =
    gameState === 'playing' || gameState === 'cashed'
      ? minesMultiplierBps(minesCount, revealedTiles.length)
      : 10_000;

  const currentMultiplier = currentMultiplierBps / 10_000;
  const currentPayoutCents = Math.floor((betCents * currentMultiplierBps) / 10_000);

  const startNewGame = async () => {
    if (player.realBalanceCents < betCents) {
      onRequireDeposit?.();
      return;
    }

    sound.playBet();
    const bombs = generateMinePositions(minesCount);
    setMinePositions(bombs);
    setRevealedTiles([]);
    setIsShaking(false);

    onUpdateBalance(player.realBalanceCents - betCents, {
      type: 'bet',
      amountCents: betCents,
      game: 'Mines Cyber',
    });

    setGameState('playing');
  };

  const handleTileClick = (index: number) => {
    if (gameState !== 'playing' || revealedTiles.includes(index)) return;

    if (minePositions.includes(index)) {
      // BUSTED / BOMB HIT
      sound.playCrashBoom();
      setIsShaking(true);
      setTimeout(() => setIsShaking(false), 500);

      setRevealedTiles((prev) => [...prev, index]);
      setGameState('busted');
    } else {
      // SAFE TILE
      const nextRevealed = [...revealedTiles, index];
      setRevealedTiles(nextRevealed);
      sound.playGemStep(nextRevealed.length);

      // Check if all safe tiles cleared (auto-cashout)
      if (nextRevealed.length === MINES_TOTAL_TILES - minesCount) {
        const finalMultBps = minesMultiplierBps(minesCount, nextRevealed.length);
        const winAmount = Math.floor((betCents * finalMultBps) / 10_000);
        sound.playBigWinFanfare();
        setGameState('cashed');
        onUpdateBalance(player.realBalanceCents + winAmount, {
          type: 'win',
          amountCents: winAmount,
          game: 'Mines Cyber',
        });
      }
    }
  };

  // Quick Pick
  const handleRandomPick = () => {
    if (gameState !== 'playing') return;
    const available = Array.from({ length: MINES_TOTAL_TILES }, (_, i) => i).filter(
      (idx) => !revealedTiles.includes(idx)
    );
    if (available.length === 0) return;
    const randomTile = available[Math.floor(Math.random() * available.length)];
    handleTileClick(randomTile);
  };

  const handleCashout = () => {
    if (gameState !== 'playing' || revealedTiles.length === 0) return;

    sound.playCashout();
    setGameState('cashed');
    onUpdateBalance(player.realBalanceCents + currentPayoutCents, {
      type: 'win',
      amountCents: currentPayoutCents,
      game: 'Mines Cyber',
    });
  };

  // Upcoming multiplier preview
  const upcomingLadder = Array.from({ length: 4 }, (_, i) => {
    const step = revealedTiles.length + i;
    if (step >= MINES_TOTAL_TILES - minesCount) return null;
    const multBps = minesMultiplierBps(minesCount, step + 1);
    return {
      step: step + 1,
      multiplier: multBps / 10_000,
    };
  }).filter(Boolean);

  const betPresets = [200, 500, 1000, 2500, 5000];

  return (
    <div className={`flex flex-col w-full px-3 gap-2 select-none pb-20 pt-1 ${isShaking ? 'animate-shake' : ''}`}>
      {/* 1. HEADER HUD (COMPACT) */}
      <section className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-primary-fixed-dim to-primary-container text-surface-container-lowest flex items-center justify-center font-bold shadow-[0_0_10px_rgba(225,29,72,0.4)]">
            <span className="material-symbols-outlined text-[16px]">diamond</span>
          </div>
          <div>
            <h2 className="font-sora text-[15px] font-extrabold text-on-surface leading-tight">Mines Cyber</h2>
            <span className="text-[10px] font-space text-outline block -mt-0.5">Gemas Turbinadas</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {gameState === 'playing' && revealedTiles.length > 0 && (
            <div className="px-2.5 py-0.5 rounded-full bg-tertiary-container/30 border border-tertiary/40 text-tertiary-fixed text-[11px] font-space font-extrabold tabular-nums animate-pulse">
              {currentMultiplier.toFixed(2)}x (+{formatBRL(currentPayoutCents)})
            </div>
          )}
          <button
            onClick={() => setShowRules(true)}
            className="w-7 h-7 rounded-full bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center border border-surface-container-highest transition-colors cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[16px]">info</span>
          </button>
        </div>
      </section>

      {/* 2. PROGRESSIVE MULTIPLIER LADDER (COMPACT) */}
      {gameState === 'playing' && upcomingLadder.length > 0 && (
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 px-0.5">
          {upcomingLadder.map((item, idx) => (
            <div
              key={idx}
              className={`flex-1 py-0.5 px-1.5 rounded-lg text-center font-space text-[10px] transition-all ${
                idx === 0
                  ? 'bg-gradient-to-r from-primary-container/30 to-tertiary-container/30 border border-primary text-primary-container font-extrabold shadow-[0_0_8px_rgba(225,29,72,0.3)]'
                  : 'bg-surface-container-high/60 text-outline border border-surface-container-highest/30'
              }`}
            >
              <span className="block text-[8px] text-outline opacity-80">{item!.step} Gemas</span>
              <span className="font-bold tabular-nums">{item!.multiplier.toFixed(2)}x</span>
            </div>
          ))}
        </div>
      )}

      {/* 3. 5x5 MINES GRID ARENA (COMPACT & VIEWPORT-OPTIMIZED) */}
      <section className="relative w-full rounded-[22px] bg-gradient-to-b from-surface-container-low via-surface-container-lowest to-surface-container-low p-2.5 shadow-[0_16px_36px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,255,255,0.1)] border border-surface-container-highest/40 flex flex-col items-center">
        {/* Current Multiplier Status Pill */}
        <div className="w-full flex items-center justify-between mb-2 px-1">
          <div className="flex items-center gap-1 text-[11px] font-space text-on-surface-variant font-semibold">
            <span>Casas:</span>
            <span className="font-sora text-primary font-bold">
              {revealedTiles.length} / {MINES_TOTAL_TILES - minesCount}
            </span>
          </div>

          <div className="flex items-center gap-1 text-[11px] font-space text-on-surface-variant font-semibold">
            <span>Lucro:</span>
            <span className="font-sora text-tertiary-fixed font-extrabold tabular-nums">
              {currentMultiplier.toFixed(2)}x
            </span>
          </div>
        </div>

        {/* 5x5 Compact Grid (Fits completely in mobile viewport without scrolling) */}
        <div className="grid grid-cols-5 gap-1.5 w-full max-w-[270px] aspect-square">
          {Array.from({ length: MINES_TOTAL_TILES }).map((_, index) => {
            const isRevealed = revealedTiles.includes(index);
            const isBomb = minePositions.includes(index);
            const showBombOnEnd = (gameState === 'busted' || gameState === 'cashed') && isBomb;
            const showUnrevealedGem = (gameState === 'busted' || gameState === 'cashed') && !isBomb && !isRevealed;

            return (
              <button
                key={index}
                disabled={gameState !== 'playing' || isRevealed}
                onClick={() => handleTileClick(index)}
                className={`relative rounded-xl aspect-square flex items-center justify-center transition-all duration-200 active:scale-95 shadow-[0_2px_8px_rgba(0,0,0,0.5)] cursor-pointer ${
                  isRevealed && !isBomb
                    ? 'bg-gradient-to-br from-primary-container/35 to-surface-container-high border-2 border-primary shadow-[0_0_16px_rgba(225,29,72,0.5)] scale-100'
                    : isRevealed && isBomb
                    ? 'bg-gradient-to-br from-error-container to-secondary-container border-2 border-error animate-pulse scale-105 z-10'
                    : showBombOnEnd
                    ? 'bg-surface-container-high/40 border border-error/50 opacity-80'
                    : showUnrevealedGem
                    ? 'bg-surface-container-high/40 border border-primary/30 opacity-60'
                    : gameState === 'playing'
                    ? 'bg-surface-container hover:bg-surface-container-high border border-surface-container-highest/70 hover:border-primary-container/70 shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)] hover:scale-[1.03]'
                    : 'bg-surface-container/60 border border-surface-container-highest/30 cursor-not-allowed opacity-80'
                }`}
                type="button"
              >
                {isRevealed && !isBomb ? (
                  <span className="material-symbols-outlined text-primary-container text-[22px] drop-shadow-[0_0_8px_#e11d48] animate-bounce">
                    diamond
                  </span>
                ) : (isRevealed && isBomb) || showBombOnEnd ? (
                  <span className="text-[18px]">💣</span>
                ) : showUnrevealedGem ? (
                  <span className="material-symbols-outlined text-outline text-[15px] opacity-40">
                    diamond
                  </span>
                ) : (
                  <span className="w-2 h-2 rounded-full bg-surface-container-highest/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)]"></span>
                )}
              </button>
            );
          })}
        </div>

        {/* State Banner Feedback */}
        {gameState === 'busted' && (
          <div className="mt-2 px-3.5 py-1.5 rounded-xl bg-error-container/85 text-on-error-container font-space text-[11px] font-bold flex flex-col items-center text-center gap-0.5 border border-error/50 animate-pulse shadow-[0_0_15px_rgba(245,158,11,0.4)]">
            <div className="flex items-center gap-1">
              <span className="material-symbols-outlined text-[16px]">cancel</span>
              <span>EXPLOSÃO! Você perdeu {formatBRL(betCents)}</span>
            </div>
            <span className="text-[10px] text-amber-300 font-extrabold">
              💥 BATEU NA TRAVE! Os diamantes não revelados estão marcados no grid!
            </span>
          </div>
        )}
        {gameState === 'cashed' && (
          <div className="mt-2 px-3 py-1.5 rounded-xl bg-primary-container/20 text-primary-container font-space text-[12px] font-bold flex items-center gap-1.5 border border-primary/40 shadow-[0_0_12px_rgba(225,29,72,0.3)] animate-pulse">
            <span className="material-symbols-outlined text-[16px]">check_circle</span>
            <span>VITÓRIA! Saque de {formatBRL(currentPayoutCents)} creditado no saldo!</span>
          </div>
        )}
      </section>

      {/* 4. COMPACT INTEGRATED BETTING COCKPIT (ALWAYS VISIBLE WITHOUT SCROLLING) */}
      <section className="flex flex-col gap-2 p-3 rounded-[22px] bg-surface-container-low/95 backdrop-blur-2xl shadow-[0_12px_28px_rgba(0,0,0,0.6)] border border-surface-container-highest/40">
        {/* Mine Count & Bet Amount Row */}
        <div className="grid grid-cols-2 gap-2">
          {/* Mine Selector */}
          <div className="flex flex-col gap-1">
            <span className="font-space text-[9px] uppercase font-bold text-outline">
              Minas: <strong className="text-tertiary-fixed">{minesCount}</strong>
            </span>
            <div className="grid grid-cols-5 gap-0.5">
              {[1, 3, 5, 10, 24].map((m) => (
                <button
                  key={m}
                  disabled={gameState === 'playing'}
                  onClick={() => {
                    sound.playClick();
                    setMinesCount(m);
                  }}
                  className={`py-1 rounded-lg font-space text-[11px] font-bold transition-all cursor-pointer ${
                    minesCount === m
                      ? 'bg-primary-container text-on-primary shadow-[0_0_8px_rgba(225,29,72,0.4)]'
                      : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
                  }`}
                  type="button"
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Bet Stepper */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[9px] font-space text-outline font-bold uppercase">
              <span>Aposta</span>
              <span className="text-primary-fixed-dim">Saldo: {formatBRL(player.realBalanceCents)}</span>
            </div>
            <div className="flex items-center rounded-xl bg-surface-container-lowest/90 shadow-[inset_0_2px_4px_rgba(0,0,0,0.7)] p-1 gap-1 border border-surface-container-highest/30 h-8">
              <button
                disabled={gameState === 'playing'}
                onClick={() => {
                  sound.playClick();
                  setBetCents(Math.max(100, betCents - 500));
                }}
                className="w-7 h-6 rounded-lg bg-surface-container-high text-on-surface flex items-center justify-center active:scale-95 cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined text-[14px]">remove</span>
              </button>

              <div className="flex-1 text-center font-sora text-[13px] font-extrabold text-on-surface tabular-nums">
                {formatBRL(betCents)}
              </div>

              <button
                disabled={gameState === 'playing'}
                onClick={() => {
                  sound.playClick();
                  setBetCents(Math.min(player.realBalanceCents || 100000, betCents + 500));
                }}
                className="w-7 h-6 rounded-lg bg-surface-container-high text-on-surface flex items-center justify-center active:scale-95 cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined text-[14px]">add</span>
              </button>
            </div>
          </div>
        </div>

        {/* Quick Chips & Quick Pick */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1">
            {betPresets.map((cents) => (
              <button
                key={cents}
                disabled={gameState === 'playing'}
                onClick={() => {
                  sound.playClick();
                  setBetCents(cents);
                }}
                className={`py-0.5 px-2 rounded-lg font-space text-[10px] font-bold transition-all shrink-0 cursor-pointer ${
                  betCents === cents
                    ? 'bg-primary-container text-on-primary shadow-[0_0_6px_rgba(225,29,72,0.4)]'
                    : 'bg-surface-container text-outline hover:text-on-surface'
                }`}
                type="button"
              >
                R${cents / 100}
              </button>
            ))}
          </div>

          {gameState === 'playing' && (
            <button
              onClick={handleRandomPick}
              className="py-0.5 px-2.5 rounded-lg bg-surface-container text-primary font-space text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 border border-primary/30 shrink-0 cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-[13px]">shuffle</span>
              <span>Aleatório</span>
            </button>
          )}
        </div>

        {/* PRIMARY ACTION BUTTON (ALWAYS IN VIEW WITHOUT SCROLLING!) */}
        {gameState === 'playing' ? (
          <button
            disabled={revealedTiles.length === 0}
            onClick={handleCashout}
            className={`w-full h-12 rounded-full font-sora text-[15px] font-black uppercase tracking-wider flex items-center justify-between px-5 active:scale-95 transition-all shadow-[0_0_20px_rgba(225,29,72,0.45),inset_0_1px_2px_rgba(255,255,255,0.6)] cursor-pointer ${
              revealedTiles.length > 0
                ? 'bg-gradient-to-r from-primary-fixed-dim via-primary-container to-tertiary-fixed text-surface-container-lowest animate-pulse'
                : 'bg-surface-container-high text-on-surface-variant cursor-not-allowed opacity-60'
            }`}
            type="button"
          >
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[20px]">payments</span>
              <span>RETIRAR</span>
            </div>
            <div className="text-right">
              <span className="font-extrabold text-[15px] tabular-nums">
                {formatBRL(currentPayoutCents)}
              </span>
              <span className="block text-[9px] font-space text-surface-container-lowest/90 font-medium">
                {currentMultiplier.toFixed(2)}x
              </span>
            </div>
          </button>
        ) : (
          <button
            onClick={startNewGame}
            className="w-full h-12 rounded-full bg-gradient-to-r from-primary-fixed-dim via-primary-container to-secondary-container text-surface-container-lowest font-sora text-[15px] font-black uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all shadow-[0_0_20px_rgba(225,29,72,0.4),inset_0_1px_2px_rgba(255,255,255,0.6)] cursor-pointer"
            type="button"
          >
            <span className="material-symbols-outlined text-[22px]">play_arrow</span>
            <span>INICIAR RODADA ({formatBRL(betCents)})</span>
          </button>
        )}
      </section>

      {/* 5. RULES MODAL */}
      {showRules && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-sm rounded-[24px] bg-surface-container-lowest p-4 border border-surface-container-highest/60 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-surface-container-highest/30 pb-2">
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-[18px]">diamond</span>
                <h3 className="font-sora text-[15px] font-bold text-on-surface">Regras do Mines Cyber</h3>
              </div>
              <button
                onClick={() => setShowRules(false)}
                className="w-7 h-7 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
            <p className="font-space text-[11px] text-on-surface-variant leading-relaxed">
              O tabuleiro possui 25 casas e de 1 a 24 minas. A cada gema segura aberta, o multiplicador aumenta. Você pode retirar seu saldo a qualquer momento ou tentar limpar todas as casas seguras para vitória automática!
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
