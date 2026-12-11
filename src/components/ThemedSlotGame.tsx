import React, { useEffect, useRef, useState } from 'react';
import { PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import fortuneRabbitBanner from '../assets/images/card_fortune_rabbit_1796953655406.jpg';
import gatesOlympusBanner from '../assets/images/card_gates_olympus_1796953655344.jpg';

export type ThemedSlotMode = 'fortune-rabbit' | 'gates-olympus';

interface ThemedSlotGameProps {
  theme: ThemedSlotMode;
  player: PlayerState;
  onUpdateBalance: (
    newBalanceCents: number,
    logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }
  ) => void;
  onRequireDeposit?: () => void;
}

interface SlotSymbol {
  id: string;
  label: string;
  emoji: string;
  mult: number;
  weight: number;
  tint: string;
}

interface ThemeConfig {
  gameName: string;
  provider: string;
  subtitle: string;
  bannerImg: string;
  cols: number;
  rows: number;
  bonusLabel: string;
  accentCardBorder: string;
  accentBadge: string;
  cellGlow: string;
  symbols: SlotSymbol[];
}

const THEME_CONFIGS: Record<ThemedSlotMode, ThemeConfig> = {
  'fortune-rabbit': {
    gameName: 'Fortune Rabbit',
    provider: 'PG SOFT',
    subtitle: '3×3 · 5 Linhas · Multiplicador Coelho da Fortuna até 10x',
    bannerImg: fortuneRabbitBanner,
    cols: 3,
    rows: 3,
    bonusLabel: 'Coelho da Fortuna',
    accentCardBorder: 'border-[#ec4899]/50',
    accentBadge: 'bg-[#be185d]/90 text-white border-[#f472b6]/50',
    cellGlow: 'border-primary bg-primary/15 shadow-[0_0_16px_rgba(245,185,56,0.35)]',
    symbols: [
      { id: 'rabbit', label: 'Coelho Wild', emoji: '🐰', mult: 12, weight: 8, tint: 'from-[#be185d]/35 to-[#f5b938]/20' },
      { id: 'ingot', label: 'Lingote', emoji: '🪙', mult: 8, weight: 12, tint: 'from-[#d97706]/30 to-[#fde047]/15' },
      { id: 'bag', label: 'Saco de Ouro', emoji: '💰', mult: 5, weight: 16, tint: 'from-[#b45309]/30 to-[#f59e0b]/15' },
      { id: 'envelope', label: 'Envelope', emoji: '🧧', mult: 3, weight: 22, tint: 'from-[#dc2626]/25 to-[#f59e0b]/10' },
      { id: 'carrot', label: 'Cenoura Dourada', emoji: '🥕', mult: 2.2, weight: 28, tint: 'from-[#ea580c]/25 to-[#facc15]/10' },
      { id: 'firecracker', label: 'Fogos', emoji: '🧨', mult: 1.5, weight: 32, tint: 'from-[#9333ea]/25 to-[#ec4899]/10' },
    ],
  },
  'gates-olympus': {
    gameName: 'Gates of Olympus Super Scatter',
    provider: 'PRAGMATIC PLAY',
    subtitle: '5×3 · Paga em Qualquer Posição · Raios Multiplicadores até 15x',
    bannerImg: gatesOlympusBanner,
    cols: 5,
    rows: 3,
    bonusLabel: 'Raio de Zeus',
    accentCardBorder: 'border-primary/50',
    accentBadge: 'bg-[#b45309]/90 text-white border-primary/60',
    cellGlow: 'border-primary bg-primary/18 shadow-[0_0_16px_rgba(245,185,56,0.4)]',
    symbols: [
      { id: 'zeus', label: 'Zeus Scatter', emoji: '⚡', mult: 15, weight: 8, tint: 'from-[#f59e0b]/35 to-[#fef08a]/15' },
      { id: 'crown', label: 'Coroa Real', emoji: '👑', mult: 8, weight: 12, tint: 'from-[#d97706]/30 to-[#fde047]/15' },
      { id: 'hourglass', label: 'Ampulheta', emoji: '⏳', mult: 5, weight: 16, tint: 'from-[#0284c7]/25 to-[#38bdf8]/10' },
      { id: 'ring', label: 'Anel Dourado', emoji: '💍', mult: 3, weight: 22, tint: 'from-[#7c3aed]/25 to-[#f5b938]/10' },
      { id: 'chalice', label: 'Cálice', emoji: '🏆', mult: 2.2, weight: 26, tint: 'from-[#b45309]/25 to-[#fbbf24]/10' },
      { id: 'gem', label: 'Gema Olímpica', emoji: '💎', mult: 1.5, weight: 34, tint: 'from-[#0ea5e9]/25 to-[#6366f1]/10' },
    ],
  },
};

function pickWeightedSymbol(symbols: SlotSymbol[]): SlotSymbol {
  const total = symbols.reduce((sum, s) => sum + s.weight, 0);
  let r = Math.random() * total;
  for (const s of symbols) {
    r -= s.weight;
    if (r <= 0) return s;
  }
  return symbols[symbols.length - 1];
}

function buildInitialGrid(cfg: ThemeConfig): SlotSymbol[][] {
  return Array.from({ length: cfg.rows }, (_, r) =>
    Array.from({ length: cfg.cols }, (_, c) => cfg.symbols[(r + c) % cfg.symbols.length])
  );
}

const BET_PRESETS = [200, 500, 1000, 2500, 5000];

export const ThemedSlotGame: React.FC<ThemedSlotGameProps> = ({
  theme,
  player,
  onUpdateBalance,
  onRequireDeposit,
}) => {
  const cfg = THEME_CONFIGS[theme];
  const [grid, setGrid] = useState<SlotSymbol[][]>(() => buildInitialGrid(cfg));
  const [spinningCols, setSpinningCols] = useState<boolean[]>(() =>
    Array.from({ length: cfg.cols }, () => false)
  );
  const [winningCells, setWinningCells] = useState<Set<string>>(new Set());
  const [betCents, setBetCents] = useState<number>(1000);
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [turbo, setTurbo] = useState<boolean>(false);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);
  const [lastWinCents, setLastWinCents] = useState<number>(0);
  const [activeMultiplier, setActiveMultiplier] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>(cfg.subtitle);

  const balanceRef = useRef<number>(player.realBalanceCents);
  balanceRef.current = player.realBalanceCents;
  const timersRef = useRef<number[]>([]);
  const spinIntervalRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  const clearSpinInterval = () => {
    if (spinIntervalRef.current !== null) {
      window.clearInterval(spinIntervalRef.current);
      spinIntervalRef.current = null;
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    setIsSpinning(false);
    setGrid(buildInitialGrid(cfg));
    setSpinningCols(Array.from({ length: cfg.cols }, () => false));
    setWinningCells(new Set());
    setLastWinCents(0);
    setActiveMultiplier(null);
    setStatusMessage(cfg.subtitle);
    return () => {
      mountedRef.current = false;
      clearSpinInterval();
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [theme, cfg]);

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  const evaluateOutcome = (finalGrid: SlotSymbol[][], currentBetCents: number) => {
    const winSet = new Set<string>();
    let baseMult = 0;

    if (theme === 'fortune-rabbit') {
      const wildId = 'rabbit';
      const lines: [number, number][][] = [
        [[0, 0], [0, 1], [0, 2]],
        [[1, 0], [1, 1], [1, 2]],
        [[2, 0], [2, 1], [2, 2]],
        [[0, 0], [1, 1], [2, 2]],
        [[2, 0], [1, 1], [0, 2]],
      ];
      for (const line of lines) {
        const items = line.map(([r, c]) => finalGrid[r][c]);
        const nonWild = items.find((s) => s.id !== wildId) ?? items[0];
        if (items.every((s) => s.id === nonWild.id || s.id === wildId)) {
          baseMult += nonWild.mult;
          line.forEach(([r, c]) => winSet.add(`${r}:${c}`));
        }
      }
    } else {
      // Gates of Olympus Super Scatter: 5+ matching symbols anywhere or 3+ Zeus Scatter
      const counts = new Map<string, { sym: SlotSymbol; coords: [number, number][] }>();
      for (let r = 0; r < cfg.rows; r++) {
        for (let c = 0; c < cfg.cols; c++) {
          const sym = finalGrid[r][c];
          const entry = counts.get(sym.id) ?? { sym, coords: [] };
          entry.coords.push([r, c]);
          counts.set(sym.id, entry);
        }
      }
      for (const { sym, coords } of counts.values()) {
        const threshold = sym.id === 'zeus' ? 3 : 5;
        if (coords.length >= threshold) {
          const factor = sym.id === 'zeus' ? 1 : (coords.length - threshold + 1) * 0.45;
          baseMult += sym.mult * factor;
          coords.forEach(([r, c]) => winSet.add(`${r}:${c}`));
        }
      }
    }

    const bonusMult =
      baseMult > 0 && Math.random() < 0.35
        ? theme === 'fortune-rabbit'
          ? [2, 5, 10][Math.floor(Math.random() * 3)]
          : [2, 4, 8, 12, 15][Math.floor(Math.random() * 5)]
        : null;

    const totalMult = baseMult * (bonusMult ?? 1);
    const payoutCents = totalMult > 0 ? Math.round(currentBetCents * totalMult) : 0;
    return { winSet, payoutCents, bonusMult };
  };

  const handleSpin = () => {
    if (isSpinning) return;
    if (balanceRef.current < betCents) {
      setAutoSpin(false);
      onRequireDeposit?.();
      return;
    }

    sound.playClick();
    setIsSpinning(true);
    setWinningCells(new Set());
    setLastWinCents(0);
    setActiveMultiplier(null);
    setStatusMessage('Girando os rolos...');

    const afterBetBalance = balanceRef.current - betCents;
    onUpdateBalance(afterBetBalance, {
      type: 'bet',
      amountCents: betCents,
      game: cfg.gameName,
    });

    setSpinningCols(Array.from({ length: cfg.cols }, () => true));

    // Pre-generate final outcome grid (with controlled entertainment win cadence)
    const targetGrid: SlotSymbol[][] = Array.from({ length: cfg.rows }, () =>
      Array.from({ length: cfg.cols }, () => pickWeightedSymbol(cfg.symbols))
    );

    // Ensure crisp fun win frequency ~34%
    if (Math.random() < 0.34) {
      const chosen = pickWeightedSymbol(cfg.symbols.slice(1));
      if (theme === 'fortune-rabbit') {
        const row = Math.floor(Math.random() * cfg.rows);
        targetGrid[row] = [chosen, chosen, chosen];
      } else {
        for (let i = 0; i < 5; i++) {
          const r = i % cfg.rows;
          const c = i % cfg.cols;
          targetGrid[r][c] = chosen;
        }
      }
    }

    const stepDelay = turbo ? 90 : 180;
    const baseStopMs = turbo ? 260 : 520;

    // Flicker columns while spinning
    clearSpinInterval();
    spinIntervalRef.current = window.setInterval(() => {
      if (!mountedRef.current) return;
      setGrid((prev) =>
        prev.map((row) =>
          row.map(() => pickWeightedSymbol(cfg.symbols))
        )
      );
    }, 85);

    for (let c = 0; c < cfg.cols; c++) {
      schedule(() => {
        if (!mountedRef.current) return;
        sound.playCoinClink();
        setSpinningCols((prev) => prev.map((v, idx) => (idx === c ? false : v)));

        if (c === cfg.cols - 1) {
          clearSpinInterval();
          setGrid(targetGrid);
          const { winSet, payoutCents, bonusMult } = evaluateOutcome(targetGrid, betCents);
          setWinningCells(winSet);
          setLastWinCents(payoutCents);
          setActiveMultiplier(bonusMult);
          setIsSpinning(false);

          if (payoutCents > 0) {
            sound.playWin();
            setStatusMessage(
              bonusMult
                ? `${cfg.bonusLabel} ${bonusMult}x! Ganhou ${formatBRL(payoutCents)}`
                : `Prêmio confirmado: ${formatBRL(payoutCents)}!`
            );
            onUpdateBalance(afterBetBalance + payoutCents, {
              type: 'win',
              amountCents: payoutCents,
              game: cfg.gameName,
            });
          } else {
            setStatusMessage(cfg.subtitle);
          }
        }
      }, baseStopMs + c * stepDelay);
    }
  };

  useEffect(() => {
    if (!autoSpin || isSpinning) return;
    const id = window.setTimeout(() => {
      if (mountedRef.current && autoSpin && !isSpinning) {
        handleSpin();
      }
    }, turbo ? 260 : 550);
    return () => window.clearTimeout(id);
  }, [autoSpin, isSpinning, turbo]);

  return (
    <div className="flex flex-col w-full gap-3.5 px-3 pb-10 pt-1 select-none">
      {/* Themed Hero Header */}
      <div className={`relative w-full h-36 rounded-2xl overflow-hidden border ${cfg.accentCardBorder} bg-surface-container-low`}>
        <img
          src={cfg.bannerImg}
          alt={cfg.gameName}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-85"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d0e12] via-[#0d0e12]/55 to-transparent" />
        <div className="absolute top-2.5 left-3 flex items-center gap-2">
          <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-space font-extrabold uppercase tracking-wider ${cfg.accentBadge}`}>
            {cfg.provider}
          </span>
        </div>
        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <div className="flex flex-col">
            <h1 className="font-sora text-[19px] font-extrabold text-white leading-tight">
              {cfg.gameName}
            </h1>
            <span className="font-space text-[11px] text-primary font-semibold">
              {statusMessage}
            </span>
          </div>
          {activeMultiplier && (
            <span className="px-2.5 py-1 rounded-xl bg-primary-container text-on-primary font-sora text-[12px] font-extrabold shadow-lg shrink-0">
              {activeMultiplier}x
            </span>
          )}
        </div>
      </div>

      {/* Interactive Slot Grid */}
      <div className="rounded-2xl bg-[#15171e] border border-primary/35 p-3 shadow-[0_12px_32px_rgba(0,0,0,0.5)]">
        <div
          className={`grid gap-2 ${
            cfg.cols === 5 ? 'grid-cols-5' : 'grid-cols-3'
          }`}
        >
          {grid.map((row, rIdx) =>
            row.map((sym, cIdx) => {
              const key = `${rIdx}:${cIdx}`;
              const isWin = winningCells.has(key);
              const isColSpinning = spinningCols[cIdx];
              return (
                <div
                  key={key}
                  className={`aspect-square rounded-xl border flex flex-col items-center justify-center bg-gradient-to-br ${sym.tint} transition-all duration-200 ${
                    isWin
                      ? cfg.cellGlow
                      : 'border-outline-variant/80 bg-surface-container-low/80'
                  } ${isColSpinning ? 'blur-[1px] scale-95 opacity-80' : 'scale-100 opacity-100'}`}
                >
                  <span
                    className={`${
                      cfg.cols === 5 ? 'text-[26px] sm:text-[32px]' : 'text-[36px] sm:text-[42px]'
                    } leading-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]`}
                  >
                    {sym.emoji}
                  </span>
                  <span className="text-[9px] font-space font-bold text-on-surface-variant mt-1 truncate max-w-[90%] text-center">
                    {sym.mult}x
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Balance & Win Strip */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-surface-container-low border border-outline-variant px-3 py-2.5 flex flex-col">
          <span className="text-[10px] font-space text-on-surface-variant">Saldo Disponível</span>
          <span className="font-sora text-[15px] font-extrabold text-primary tabular-nums">
            {formatBRL(player.realBalanceCents)}
          </span>
        </div>
        <div className="rounded-xl bg-surface-container-low border border-outline-variant px-3 py-2.5 flex flex-col text-right">
          <span className="text-[10px] font-space text-on-surface-variant">Último Ganho</span>
          <span className={`font-sora text-[15px] font-extrabold tabular-nums ${lastWinCents > 0 ? 'text-emerald-400' : 'text-on-surface'}`}>
            {formatBRL(lastWinCents)}
          </span>
        </div>
      </div>

      {/* Bet Size Selector */}
      <div className="flex items-center justify-between gap-1.5">
        {BET_PRESETS.map((preset) => {
          const active = betCents === preset;
          return (
            <button
              key={preset}
              type="button"
              disabled={isSpinning}
              onClick={() => {
                sound.playClick();
                setBetCents(preset);
              }}
              className={`flex-1 h-10 rounded-xl font-space text-[12px] font-bold tabular-nums border transition-all cursor-pointer ${
                active
                  ? 'bg-primary-container text-on-primary border-primary'
                  : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary/40'
              }`}
            >
              {formatBRL(preset).replace(',00', '')}
            </button>
          );
        })}
      </div>

      {/* Main Controls (Turbo · GIRAR · Auto) */}
      <div className="grid grid-cols-[1fr_2fr_1fr] gap-2.5">
        <button
          type="button"
          onClick={() => {
            sound.playClick();
            setTurbo((t) => !t);
          }}
          className={`h-12 rounded-xl border font-space text-[12px] font-bold flex flex-col items-center justify-center cursor-pointer transition-colors ${
            turbo
              ? 'bg-primary/20 border-primary text-primary'
              : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">bolt</span>
          <span className="text-[10px]">Turbo</span>
        </button>

        <button
          type="button"
          disabled={isSpinning}
          onClick={handleSpin}
          className="h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim disabled:opacity-70 text-on-primary font-sora text-[15px] font-extrabold shadow-[0_8px_22px_rgba(245,185,56,0.3)] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px]">
            {isSpinning ? 'autorenew' : 'play_arrow'}
          </span>
          <span>{isSpinning ? 'Girando...' : `GIRAR (${formatBRL(betCents).replace(',00', '')})`}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            setAutoSpin((a) => !a);
          }}
          className={`h-12 rounded-xl border font-space text-[12px] font-bold flex flex-col items-center justify-center cursor-pointer transition-colors ${
            autoSpin
              ? 'bg-primary/20 border-primary text-primary'
              : 'bg-surface-container-low border-outline-variant text-on-surface-variant'
          }`}
        >
          <span className="material-symbols-outlined text-[18px]">sync</span>
          <span className="text-[10px]">{autoSpin ? 'Parar' : 'Auto'}</span>
        </button>
      </div>
    </div>
  );
};
