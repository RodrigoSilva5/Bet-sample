import React, { useState, useEffect, useRef } from 'react';
import { PlayerState } from '../types/casino';
import {
  PlinkoRisk,
  PlinkoRows,
  PLINKO_PAYOUT_TABLES,
  playPlinkoBall,
  formatBRL,
} from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface PlinkoGameProps {
  player: PlayerState;
  onUpdateBalance: (
    newBalanceCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => void;
  onRequireDeposit?: () => void;
}

interface ActiveBall {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  currentRow: number;
  path: number[];
  targetSlot: number;
  multiplier: number;
  payoutCents: number;
  betCents: number;
  radius: number;
  color: string;
  hasFinished: boolean;
}

export const PlinkoGame: React.FC<PlinkoGameProps> = ({
  player,
  onUpdateBalance,
  onRequireDeposit,
}) => {
  const [betCents, setBetCents] = useState<number>(1000); // R$ 10,00
  const [rows, setRows] = useState<PlinkoRows>(8);
  const [risk, setRisk] = useState<PlinkoRisk>('medium');
  const [activeBalls, setActiveBalls] = useState<ActiveBall[]>([]);
  const [recentHits, setRecentHits] = useState<{ mult: number; payoutCents: number }[]>([
    { mult: 3.7, payoutCents: 3700 },
    { mult: 1.13, payoutCents: 1130 },
    { mult: 0.55, payoutCents: 550 },
  ]);
  const [showRules, setShowRules] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<ActiveBall[]>([]);
  ballsRef.current = activeBalls;

  const currentTable = PLINKO_PAYOUT_TABLES[rows][risk];

  const handleDropBall = async () => {
    if (player.realBalanceCents < betCents) {
      onRequireDeposit?.();
      return;
    }

    sound.playBet();

    onUpdateBalance(player.realBalanceCents - betCents, {
      type: 'bet',
      amountCents: betCents,
      game: 'Plinko Cyber',
    });

    const outcome = playPlinkoBall(rows, risk, betCents);
    const canvas = canvasRef.current;
    const width = canvas ? canvas.width : 320;
    const startX = width / 2 + (Math.random() * 4 - 2);

    const colors = ['#e11d48', '#ffb703', '#fbbf24', '#a259ff'];
    const ballColor = colors[Math.floor(Math.random() * colors.length)];

    const newBall: ActiveBall = {
      id: outcome.id,
      x: startX,
      y: 12,
      vx: (Math.random() - 0.5) * 0.6,
      vy: 1.4,
      currentRow: 0,
      path: outcome.path,
      targetSlot: outcome.slotIndex,
      multiplier: outcome.multiplier,
      payoutCents: outcome.payoutCents,
      betCents,
      radius: 5.5,
      color: ballColor,
      hasFinished: false,
    };

    setActiveBalls((prev) => [...prev, newBall]);
  };

  useEffect(() => {
    let animId: number;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const gravity = 0.22;
    const bounce = 0.55;

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;

      ctx.clearRect(0, 0, width, height);

      // Draw Pegs Matrix
      const startY = 28;
      const endY = height - 32;
      const rowSpacing = (endY - startY) / rows;

      ctx.shadowBlur = 6;
      ctx.shadowColor = '#e11d48';
      ctx.fillStyle = '#e2e8f0';

      for (let r = 0; r <= rows; r++) {
        const count = r + 3;
        const y = startY + r * rowSpacing;
        const totalRowWidth = (count - 1) * (width / (rows + 3));
        const startX = (width - totalRowWidth) / 2;

        for (let c = 0; c < count; c++) {
          const x = startX + c * (width / (rows + 3));
          ctx.beginPath();
          ctx.arc(x, y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.shadowBlur = 0;

      // Update & Draw Balls
      const currentList = ballsRef.current;
      const updatedList: ActiveBall[] = [];

      for (const ball of currentList) {
        if (ball.hasFinished) continue;

        ball.vy += gravity;
        ball.x += ball.vx;
        ball.y += ball.vy;

        const rowEstimate = Math.floor((ball.y - startY) / rowSpacing);
        if (rowEstimate >= 0 && rowEstimate <= rows) {
          const r = rowEstimate;
          const count = r + 3;
          const y = startY + r * rowSpacing;
          const totalRowWidth = (count - 1) * (width / (rows + 3));
          const startX = (width - totalRowWidth) / 2;
          const pegSpacing = width / (rows + 3);

          for (let c = 0; c < count; c++) {
            const px = startX + c * pegSpacing;
            const py = y;
            const dx = ball.x - px;
            const dy = ball.y - py;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < ball.radius + 3) {
              sound.playPlinkoPeg(r);
              const targetDir = ball.path[r] ?? (dx > 0 ? 1 : 0);
              const pushX = targetDir === 1 ? 1.5 : -1.5;

              ball.vx = pushX + (Math.random() - 0.5) * 0.3;
              ball.vy = -Math.abs(ball.vy) * bounce;
              ball.y = py - (ball.radius + 3);
              break;
            }
          }
        }

        if (ball.y >= height - 24) {
          ball.hasFinished = true;
          sound.playPlinkoBucket(ball.multiplier);

          if (ball.payoutCents > 0) {
            onUpdateBalance(player.realBalanceCents + ball.payoutCents, {
              type: 'win',
              amountCents: ball.payoutCents,
              game: 'Plinko Cyber',
            });
          }

          setRecentHits((prev) => [
            { mult: ball.multiplier, payoutCents: ball.payoutCents },
            ...prev.slice(0, 7),
          ]);
        } else {
          updatedList.push(ball);

          ctx.shadowBlur = 10;
          ctx.shadowColor = ball.color;
          ctx.fillStyle = ball.color;
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }

      if (updatedList.length !== currentList.length) {
        setActiveBalls(updatedList);
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [rows, risk, player.realBalanceCents]);

  const betPresets = [200, 500, 1000, 2500, 5000];

  return (
    <div className="flex flex-col w-full px-3 gap-2 select-none pb-20 pt-1">
      {/* 1. HEADER (COMPACT) */}
      <section className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-secondary-container via-primary-container to-tertiary-fixed text-surface-container-lowest flex items-center justify-center font-bold shadow-[0_0_10px_rgba(225,29,72,0.4)]">
            <span className="material-symbols-outlined text-[16px]">grain</span>
          </div>
          <div>
            <div className="flex items-center gap-1">
              <h2 className="font-sora text-[15px] font-extrabold text-on-surface leading-tight">Plinko Cyber</h2>
              <span className="px-1 py-0.2 rounded text-[8px] font-space font-extrabold bg-tertiary-container/30 text-tertiary-fixed border border-tertiary/30">
                ATÉ {Math.max(...currentTable).toFixed(1)}x
              </span>
            </div>
            <span className="text-[10px] font-space text-outline block -mt-0.5">{rows} Fileiras • Risco {risk.toUpperCase()}</span>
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

      {/* 2. RECENT HITS (SLIM) */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
        {recentHits.map((hit, idx) => (
          <div
            key={idx}
            className={`px-2 py-0.5 rounded-full font-space text-[10px] font-bold border shrink-0 ${
              hit.mult >= 10.0
                ? 'bg-secondary-container/25 text-secondary border-secondary/40'
                : hit.mult >= 2.0
                ? 'bg-primary-container/20 text-primary-container border-primary/40'
                : 'bg-surface-container-high/60 text-outline border-surface-container-highest/30'
            }`}
          >
            <span>{hit.mult.toFixed(2)}x</span>
          </div>
        ))}
      </div>

      {/* 3. PLINKO CANVAS PYRAMID (COMPACT TO FIT VIEWPORT) */}
      <section className="relative w-full rounded-[22px] bg-gradient-to-b from-surface-container-low via-surface-container-lowest to-surface-container-low p-2 shadow-[0_16px_36px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,255,255,0.1)] border border-surface-container-highest/40 flex flex-col items-center overflow-hidden">
        <canvas
          ref={canvasRef}
          width={320}
          height={230}
          className="w-full max-w-[320px] h-[230px] rounded-xl block"
        />

        {/* Multiplier Buckets Ribbon */}
        <div className="w-full flex items-center justify-between gap-0.5 px-0.5 -mt-4 z-10">
          {currentTable.map((mult, idx) => {
            const isHigh = mult >= 10.0;
            const isMid = mult >= 2.0 && mult < 10.0;
            return (
              <div
                key={idx}
                className={`flex-1 py-0.5 rounded text-center font-space text-[8px] font-black border transition-all ${
                  isHigh
                    ? 'bg-secondary-container/85 text-on-secondary-container border-secondary shadow-[0_0_8px_rgba(245,158,11,0.5)]'
                    : isMid
                    ? 'bg-tertiary-container/85 text-on-tertiary-container border-tertiary'
                    : 'bg-surface-container-high/85 text-primary-container border-surface-container-highest/50'
                }`}
              >
                {mult < 1 ? mult.toFixed(2) : `${Math.floor(mult)}x`}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. CONFIG ROWS & RISK ROW (SLIM) */}
      <div className="grid grid-cols-2 gap-1.5">
        <div className="p-1.5 rounded-xl bg-surface-container-low/90 border border-surface-container-highest/30 flex items-center justify-between gap-1">
          <span className="font-space text-[9px] uppercase font-bold text-outline">Fileiras</span>
          <div className="flex gap-1">
            {[8, 12, 16].map((r) => (
              <button
                key={r}
                onClick={() => {
                  sound.playClick();
                  setRows(r as PlinkoRows);
                }}
                className={`px-2 py-0.5 rounded-lg font-space text-[10px] font-bold transition-all cursor-pointer ${
                  rows === r
                    ? 'bg-primary-container text-on-primary shadow-[0_0_8px_#e11d48]'
                    : 'bg-surface-container text-outline hover:text-on-surface'
                }`}
                type="button"
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="p-1.5 rounded-xl bg-surface-container-low/90 border border-surface-container-highest/30 flex items-center justify-between gap-1">
          <span className="font-space text-[9px] uppercase font-bold text-outline">Risco</span>
          <div className="flex gap-1">
            {(['low', 'medium', 'high'] as PlinkoRisk[]).map((rk) => (
              <button
                key={rk}
                onClick={() => {
                  sound.playClick();
                  setRisk(rk);
                }}
                className={`px-1.5 py-0.5 rounded-lg font-space text-[9px] font-extrabold uppercase transition-all cursor-pointer ${
                  risk === rk
                    ? rk === 'high'
                      ? 'bg-secondary-container text-on-secondary shadow-[0_0_8px_#fbbf24]'
                      : 'bg-tertiary-fixed text-surface-container-lowest'
                    : 'bg-surface-container text-outline hover:text-on-surface'
                }`}
                type="button"
              >
                {rk === 'low' ? 'B' : rk === 'medium' ? 'M' : 'A'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 5. COMPACT CONTROLS & DROP BALL BUTTON (ALWAYS IN VIEW WITHOUT SCROLLING!) */}
      <section className="flex flex-col gap-2 p-3 rounded-[22px] bg-surface-container-low/95 backdrop-blur-2xl shadow-[0_12px_28px_rgba(0,0,0,0.6)] border border-surface-container-highest/40">
        <div className="flex items-center justify-between gap-2">
          {/* Bet Stepper */}
          <div className="flex items-center rounded-xl bg-surface-container-lowest/90 shadow-[inset_0_2px_4px_rgba(0,0,0,0.7)] p-1 gap-1 border border-surface-container-highest/30 h-8 flex-1">
            <button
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

        {/* PRIMARY DROP ACTION BUTTON (ALWAYS IN VIEW WITHOUT SCROLLING!) */}
        <button
          onClick={handleDropBall}
          className="w-full h-12 rounded-full bg-gradient-to-r from-primary-fixed-dim via-primary-container to-secondary-container text-surface-container-lowest font-sora text-[15px] font-black uppercase tracking-wider flex items-center justify-center gap-2 active:scale-95 transition-all shadow-[0_0_20px_rgba(225,29,72,0.45),inset_0_1px_2px_rgba(255,255,255,0.6)] cursor-pointer"
          type="button"
        >
          <span className="material-symbols-outlined text-[20px]">grain</span>
          <span>SOLTAR BOLA ({formatBRL(betCents)})</span>
        </button>
      </section>

      {/* 6. RULES MODAL */}
      {showRules && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-sm rounded-[24px] bg-surface-container-lowest p-4 border border-surface-container-highest/60 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-surface-container-highest/30 pb-2">
              <div className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-primary text-[18px]">grain</span>
                <h3 className="font-sora text-[15px] font-bold text-on-surface">Regras do Plinko Cyber</h3>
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
              A bola cai pelos pinos desviando aleatoriamente. Quanto mais nas pontas a bola cair, maior o multiplicador (até 93.37x)!
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
