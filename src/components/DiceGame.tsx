import React, { useState } from 'react';
import { PlayerState } from '../types/casino';
import {
  DiceDirection,
  diceMultiplierBps,
  diceWinningCount,
  formatBRL,
} from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface DiceGameProps {
  player: PlayerState;
  onUpdateBalance: (
    newBalanceCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => void;
  onRequireDeposit?: () => void;
}

interface DiceHistoryItem {
  roll: number;
  win: boolean;
  target: number;
  direction: DiceDirection;
  mult: number;
  payoutCents: number;
}

export const DiceGame: React.FC<DiceGameProps> = ({
  player,
  onUpdateBalance,
  onRequireDeposit,
}) => {
  const [betCents, setBetCents] = useState<number>(1000); // R$ 10,00
  const [direction, setDirection] = useState<DiceDirection>('under');
  const [threshold, setThreshold] = useState<number>(5000); // 50.00
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [displayRoll, setDisplayRoll] = useState<number>(4950);
  const [lastWin, setLastWin] = useState<boolean | null>(true);
  const [history, setHistory] = useState<DiceHistoryItem[]>([
    { roll: 3120, win: true, target: 5000, direction: 'under', mult: 1.98, payoutCents: 1980 },
    { roll: 8840, win: false, target: 5000, direction: 'under', mult: 1.98, payoutCents: 0 },
    { roll: 2150, win: true, target: 5000, direction: 'under', mult: 1.98, payoutCents: 1980 },
    { roll: 6720, win: false, target: 5000, direction: 'under', mult: 1.98, payoutCents: 0 },
  ]);
  const [nearMissMsg, setNearMissMsg] = useState<string | null>(null);
  const [showRules, setShowRules] = useState<boolean>(false);

  const winCount = diceWinningCount(direction, threshold);
  const winChancePct = (winCount / 100).toFixed(2);
  const multBps = diceMultiplierBps(direction, threshold);
  const multiplier = multBps / 10_000;
  const potentialPayoutCents = Math.floor((betCents * multBps) / 10_000);

  const rollDice = async () => {
    if (isRolling) return;
    if (player.realBalanceCents < betCents) {
      onRequireDeposit?.();
      return;
    }

    sound.playDiceRollRattle();
    setIsRolling(true);
    setNearMissMsg(null);

    const updatedBalance = player.realBalanceCents - betCents;
    onUpdateBalance(updatedBalance, {
      type: 'bet',
      amountCents: betCents,
      game: 'Quantum Dice',
    });

    // Realistic physical deceleration loop (spins fast, then decelerates to a dramatic halt)
    let elapsed = 0;
    const duration = 1000;
    const startTime = Date.now();
    let currentSpeed = 35;

    const spinStep = () => {
      elapsed = Date.now() - startTime;
      setDisplayRoll(Math.floor(Math.random() * 10000));
      sound.playCoinClink();

      if (elapsed < duration) {
        // Decelerate interval smoothly from 35ms to 140ms
        currentSpeed = 35 + Math.pow(elapsed / duration, 1.8) * 110;
        setTimeout(spinStep, currentSpeed);
      } else {
        const finalRoll = Math.floor(Math.random() * 10000);
        const win = direction === 'under' ? finalRoll < threshold : finalRoll > threshold;
        const payout = win ? potentialPayoutCents : 0;

        setDisplayRoll(finalRoll);
        setLastWin(win);
        setIsRolling(false);

        // Near-miss check: if lost and within 3.00 of threshold
        const distance = Math.abs(finalRoll - threshold);
        if (!win && distance < 300) {
          sound.playNearMiss();
          setNearMissMsg(`😱 QUASE! Passou raspando por apenas ${(distance / 100).toFixed(2)} pontos!`);
          setTimeout(() => setNearMissMsg(null), 3000);
        } else if (win) {
          sound.playWin();
          onUpdateBalance(updatedBalance + payout, {
            type: 'win',
            amountCents: payout,
            game: 'Quantum Dice',
          });
        } else {
          sound.playClick();
        }

        setHistory((prev) => [
          {
            roll: finalRoll,
            win,
            target: threshold,
            direction,
            mult: multiplier,
            payoutCents: payout,
          },
          ...prev.slice(0, 9),
        ]);
      }
    };

    setTimeout(spinStep, currentSpeed);
  };

  const setMultiplierPreset = (targetMult: number) => {
    const targetWinCount = Math.round(9900 / targetMult);
    if (direction === 'under') {
      setThreshold(Math.max(1, Math.min(9800, targetWinCount)));
    } else {
      setThreshold(Math.max(199, Math.min(9998, 9999 - targetWinCount)));
    }
  };

  const betPresets = [200, 500, 1000, 2500, 5000];

  return (
    <div className="flex flex-col w-full px-3 gap-2 select-none pb-20 pt-1">
      {/* 1. HEADER & METADATA (COMPACT) */}
      <section className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-primary-fixed-dim to-primary-container text-surface-container-lowest flex items-center justify-center font-bold shadow-[0_0_10px_rgba(225,29,72,0.4)]">
            <span className="material-symbols-outlined text-[16px]">casino</span>
          </div>
          <div>
            <div className="flex items-center gap-1">
              <h2 className="font-sora text-[15px] font-extrabold text-on-surface leading-tight">Quantum Dice</h2>
              <span className="px-1 py-0.2 rounded text-[8px] font-space font-extrabold bg-primary-container/20 text-primary-container border border-primary/30">
                ATÉ 9.900x
              </span>
            </div>
            <span className="text-[10px] font-space text-outline block -mt-0.5">Rolagem de 0,00 a 99,99</span>
          </div>
        </div>

        <button
          onClick={() => setShowRules(true)}
          className="w-7 h-7 rounded-full bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center border border-surface-container-highest transition-colors cursor-pointer"
          type="button"
        >
          <span className="material-symbols-outlined text-[16px]">info</span>
        </button>
      </section>

      {/* 2. RECENT ROLLS HISTORY PILLS (SLIM) */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
        {history.map((h, i) => (
          <div
            key={i}
            className={`px-2 py-0.5 rounded-full font-space text-[10px] font-bold border shrink-0 ${
              h.win
                ? 'bg-primary-container/20 text-primary-container border-primary/40'
                : 'bg-surface-container-high/60 text-outline border-surface-container-highest/30'
            }`}
          >
            <span>{(h.roll / 100).toFixed(2)}</span>
          </div>
        ))}
      </div>

      {/* 3. MAIN COMPACT DICE ARENA */}
      <section className="relative w-full rounded-[22px] bg-gradient-to-b from-surface-container-low via-surface-container-lowest to-surface-container-low p-3 shadow-[0_16px_36px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,255,255,0.1)] border border-surface-container-highest/40 flex flex-col items-center">
        {/* Big Rolled Number Display */}
        <div className="flex flex-col items-center my-1">
          <div
            className={`font-sora text-[44px] font-black tracking-tight tabular-nums transition-all ${
              isRolling
                ? 'text-on-surface-variant blur-[1px]'
                : lastWin === true
                ? 'text-primary-container drop-shadow-[0_0_18px_#e11d48]'
                : 'text-error-container drop-shadow-[0_0_10px_rgba(245,158,11,0.4)]'
            }`}
          >
            {(displayRoll / 100).toFixed(2)}
          </div>

          <div className="flex items-center gap-1.5 -mt-1">
            <span className="font-space text-[11px] text-outline font-semibold">
              Alvo: {direction === 'under' ? '<' : '>'} {(threshold / 100).toFixed(2)}
            </span>
            <span
              className={`px-1.5 py-0.2 rounded-full font-space text-[9px] font-extrabold uppercase ${
                lastWin === true
                  ? 'bg-primary-container/25 text-primary-container border border-primary/40'
                  : 'bg-surface-container-highest text-outline'
              }`}
            >
              {isRolling ? 'Rolando...' : lastWin ? 'Vitória!' : 'Derrota'}
            </span>
          </div>

          {nearMissMsg && (
            <div className="mt-1 px-3 py-0.5 rounded-full bg-secondary-container/90 text-surface-container-lowest font-space text-[10px] font-black uppercase tracking-wider animate-bounce shadow-[0_0_12px_rgba(245,158,11,0.6)] border border-secondary">
              {nearMissMsg}
            </div>
          )}
        </div>

        {/* Dual Color Slider Bar Visualizer */}
        <div className="w-full px-1 my-2">
          <div className="relative w-full h-3.5 rounded-full bg-surface-container-highest overflow-hidden p-0.5 border border-surface-container-highest">
            {direction === 'under' ? (
              <>
                <div
                  className="h-full bg-gradient-to-r from-primary-fixed-dim via-primary-container to-primary-fixed rounded-l-full shadow-[0_0_8px_#e11d48]"
                  style={{ width: `${(threshold / 10000) * 100}%` }}
                ></div>
                <div
                  className="h-full bg-error-container/40 absolute top-0 right-0 rounded-r-full"
                  style={{ width: `${100 - (threshold / 10000) * 100}%` }}
                ></div>
              </>
            ) : (
              <>
                <div
                  className="h-full bg-error-container/40 rounded-l-full"
                  style={{ width: `${(threshold / 10000) * 100}%` }}
                ></div>
                <div
                  className="h-full bg-gradient-to-r from-primary-fixed via-primary-container to-primary-fixed-dim absolute top-0 right-0 rounded-r-full shadow-[0_0_8px_#e11d48]"
                  style={{ width: `${100 - (threshold / 10000) * 100}%` }}
                ></div>
              </>
            )}

            <div
              className="absolute top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-surface-container-lowest border-2 border-primary-container shadow-[0_0_10px_#e11d48] -ml-2.5 pointer-events-none flex items-center justify-center"
              style={{ left: `${(threshold / 10000) * 100}%` }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-primary-container"></span>
            </div>
          </div>

          <input
            type="range"
            min="100"
            max="9800"
            step="10"
            disabled={isRolling}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-full -mt-3 opacity-0 cursor-ew-resize h-5"
          />

          <div className="flex justify-between text-[9px] font-space text-outline font-bold px-1 mt-0.5">
            <span>0.00</span>
            <span>25.00</span>
            <span>50.00</span>
            <span>75.00</span>
            <span>99.99</span>
          </div>
        </div>

        {/* Direction, Multiplier & Chance Row */}
        <div className="grid grid-cols-3 gap-1.5 w-full pt-1">
          {/* Direction */}
          <div className="p-1.5 rounded-xl bg-surface-container/60 border border-surface-container-highest/30 flex flex-col items-center">
            <span className="text-[9px] font-space text-outline font-bold uppercase">Direção</span>
            <div className="flex gap-1 mt-0.5 w-full">
              <button
                disabled={isRolling}
                onClick={() => {
                  sound.playClick();
                  setDirection('under');
                }}
                className={`flex-1 py-0.5 rounded-lg font-space text-[10px] font-bold transition-all cursor-pointer ${
                  direction === 'under'
                    ? 'bg-primary-container text-on-primary shadow-[0_0_8px_#e11d48]'
                    : 'bg-surface-container text-outline hover:text-on-surface'
                }`}
                type="button"
              >
                Abaixo
              </button>
              <button
                disabled={isRolling}
                onClick={() => {
                  sound.playClick();
                  setDirection('over');
                }}
                className={`flex-1 py-0.5 rounded-lg font-space text-[10px] font-bold transition-all cursor-pointer ${
                  direction === 'over'
                    ? 'bg-primary-container text-on-primary shadow-[0_0_8px_#e11d48]'
                    : 'bg-surface-container text-outline hover:text-on-surface'
                }`}
                type="button"
              >
                Acima
              </button>
            </div>
          </div>

          {/* Multiplier */}
          <div className="p-1.5 rounded-xl bg-surface-container/60 border border-surface-container-highest/30 flex flex-col items-center justify-center">
            <span className="text-[9px] font-space text-outline font-bold uppercase">Multiplicador</span>
            <span className="font-sora text-[15px] font-black text-tertiary-fixed tabular-nums mt-0.5">
              {multiplier.toFixed(4)}x
            </span>
          </div>

          {/* Win Probability */}
          <div className="p-1.5 rounded-xl bg-surface-container/60 border border-surface-container-highest/30 flex flex-col items-center justify-center">
            <span className="text-[9px] font-space text-outline font-bold uppercase">Chance</span>
            <span className="font-sora text-[15px] font-black text-primary-container tabular-nums mt-0.5">
              {winChancePct}%
            </span>
          </div>
        </div>
      </section>

      {/* 4. MULTIPLIER PRESETS (SLIM) */}
      <div className="grid grid-cols-5 gap-1 px-0.5">
        {[2, 5, 10, 50, 100].map((m) => (
          <button
            key={m}
            disabled={isRolling}
            onClick={() => {
              sound.playClick();
              setMultiplierPreset(m);
            }}
            className="py-0.5 rounded-lg bg-surface-container-high/60 border border-surface-container-highest/30 text-outline hover:text-primary font-space text-[10px] font-bold transition-all cursor-pointer"
            type="button"
          >
            {m}x
          </button>
        ))}
      </div>

      {/* 5. COMPACT CONTROLS & ROLL BUTTON (ALWAYS IN VIEW WITHOUT SCROLLING!) */}
      <section className="flex flex-col gap-2 p-3 rounded-[22px] bg-surface-container-low/95 backdrop-blur-2xl shadow-[0_12px_28px_rgba(0,0,0,0.6)] border border-surface-container-highest/40">
        <div className="flex items-center justify-between gap-2">
          {/* Bet Stepper */}
          <div className="flex items-center rounded-xl bg-surface-container-lowest/90 shadow-[inset_0_2px_4px_rgba(0,0,0,0.7)] p-1 gap-1 border border-surface-container-highest/30 h-8 flex-1">
            <button
              disabled={isRolling}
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
              disabled={isRolling}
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

          {/* Quick chips */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {betPresets.map((cents) => (
              <button
                key={cents}
                disabled={isRolling}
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
        </div>

        {/* PRIMARY ROLL ACTION BUTTON (ALWAYS IN VIEW WITHOUT SCROLLING!) */}
        <button
          disabled={isRolling}
          onClick={rollDice}
          className={`w-full h-12 rounded-full font-sora text-[15px] font-black uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all shadow-[0_0_20px_rgba(225,29,72,0.45),inset_0_1px_2px_rgba(255,255,255,0.6)] cursor-pointer ${
            isRolling
              ? 'bg-surface-container-high text-on-surface-variant cursor-not-allowed'
              : 'bg-gradient-to-r from-primary-fixed-dim via-primary-container to-secondary text-surface-container-lowest'
          }`}
          type="button"
        >
          <span className={`material-symbols-outlined text-[20px] ${isRolling ? 'animate-spin' : ''}`}>
            {isRolling ? 'sync' : 'casino'}
          </span>
          <span>
            {isRolling
              ? 'ROLANDO DADOS...'
              : `ROLAR DADOS (Lucro: +${formatBRL(potentialPayoutCents)})`}
          </span>
        </button>
      </section>

      {/* 6. RULES MODAL */}
      {showRules && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-sm rounded-[24px] bg-surface-container-lowest p-4 border border-surface-container-highest/60 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-surface-container-highest/30 pb-2">
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-[18px]">casino</span>
                <h3 className="font-sora text-[15px] font-bold text-on-surface">Regras do Quantum Dice</h3>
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
              O sorteio gera um número de 0,00 a 99,99. Você define a chance e o alvo. Multiplicador de até 9.900x!
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
