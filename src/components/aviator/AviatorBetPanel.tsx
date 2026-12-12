import React from 'react';
import { formatBRL } from '../../utils/provablyFair';
import { sound } from '../../utils/audio';
import { AviatorPhase } from './AviatorCanvas';
import { AutoplayConfig } from './AviatorAutoplayModal';

export interface PanelBetState {
  id: 'A' | 'B';
  label: string;
  betCents: number;
  baseAutoBetCents: number;
  queuedForRound: boolean;
  activeInRound: boolean;
  roundBetCents: number;
  cashedOut: boolean;
  cashedOutMult: number;
  wonCents: number;
  autoplayActive: boolean;
  remainingRounds: number;
  autoplayConfig: AutoplayConfig;
}

interface AviatorBetPanelProps {
  panel: PanelBetState;
  phase: AviatorPhase;
  currentMultiplier: number;
  maxAffordableCents: number;
  onChangeBetCents: (nextCents: number) => void;
  onPlaceOrCancelBet: () => void;
  onCashout: () => void;
  onToggleAutoplay: () => void;
  onEditAutoplay: () => void;
}

// BRL quick chips matching print1 (1, 2, 5, 10 reais)
const QUICK_CHIPS_CENTS = [100, 200, 500, 1000];

export const AviatorBetPanel: React.FC<AviatorBetPanelProps> = ({
  panel,
  phase,
  currentMultiplier,
  maxAffordableCents,
  onChangeBetCents,
  onPlaceOrCancelBet,
  onCashout,
  onToggleAutoplay,
  onEditAutoplay,
}) => {
  const isLockedBetAmount =
    panel.queuedForRound || panel.activeInRound || panel.autoplayActive;

  const canCashoutNow =
    phase === 'flying' && panel.activeInRound && !panel.cashedOut;

  const liveReturnCents = Math.floor(panel.roundBetCents * currentMultiplier);

  const adjustBet = (direction: -1 | 1) => {
    if (isLockedBetAmount) return;
    sound.playClick();
    const minBet = 100;
    const cap = Math.max(minBet, Math.min(100000, maxAffordableCents || 100000));
    const step =
      direction > 0
        ? panel.betCents >= 2000
          ? 500
          : 100
        : panel.betCents > 2000
          ? 500
          : 100;
    const next = Math.min(cap, Math.max(minBet, panel.betCents + direction * step));
    onChangeBetCents(next);
  };

  return (
    <div className="rounded-xl bg-[#16202C] border border-white/[0.07] px-2.5 py-1.5 sm:py-2 flex flex-col gap-1 sm:gap-1.5 shadow-[0_8px_20px_rgba(0,0,0,0.45)]">
      {/* Row 1: Amount Stepper + Primary Glossy Action Button */}
      <div className="grid grid-cols-[1fr_1.06fr] gap-2 items-center">
        <div
          className={`h-10 sm:h-11 rounded-xl bg-[#0e151f] border border-white/[0.06] px-1.5 flex items-center justify-between gap-1 ${
            isLockedBetAmount ? 'opacity-60' : ''
          }`}
        >
          <button
            type="button"
            disabled={isLockedBetAmount}
            onClick={() => adjustBet(-1)}
            aria-label={`Diminuir aposta ${panel.label}`}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#1d2a3a] hover:bg-[#27374b] disabled:opacity-45 text-white flex items-center justify-center cursor-pointer active:scale-95 shrink-0 transition-colors"
          >
            <span className="material-symbols-outlined text-[17px] sm:text-[18px] font-bold">remove</span>
          </button>

          <span className="font-sora text-[13px] sm:text-[14px] font-extrabold text-white tabular-nums truncate px-1">
            {panel.betCents % 100 === 0
              ? `R$ ${(panel.betCents / 100).toFixed(0)}`
              : formatBRL(panel.betCents)}
          </span>

          <button
            type="button"
            disabled={isLockedBetAmount}
            onClick={() => adjustBet(1)}
            aria-label={`Aumentar aposta ${panel.label}`}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#1d2a3a] hover:bg-[#27374b] disabled:opacity-45 text-white flex items-center justify-center cursor-pointer active:scale-95 shrink-0 transition-colors"
          >
            <span className="material-symbols-outlined text-[17px] sm:text-[18px] font-bold">add</span>
          </button>
        </div>

        {canCashoutNow ? (
          <button
            type="button"
            onClick={onCashout}
            className="h-10 sm:h-11 rounded-xl bg-gradient-to-b from-[#fbbf24] via-[#f59e0b] to-[#d97706] hover:brightness-105 text-[#111827] border-t border-amber-200/70 font-sora shadow-[0_6px_18px_rgba(245,158,11,0.4)] active:scale-[0.98] transition-all flex flex-col items-center justify-center px-2 cursor-pointer leading-none"
          >
            <span className="text-[10px] font-extrabold uppercase tracking-wider">
              SACAR
            </span>
            <span className="text-[13px] sm:text-[14px] font-black tabular-nums mt-0.5">
              {formatBRL(liveReturnCents)}
            </span>
          </button>
        ) : panel.queuedForRound || (phase === 'waiting' && panel.activeInRound) ? (
          <button
            type="button"
            onClick={() => {
              if (panel.autoplayActive) {
                onToggleAutoplay();
              } else {
                onPlaceOrCancelBet();
              }
            }}
            className="h-10 sm:h-11 rounded-xl bg-gradient-to-b from-[#f87171] via-[#ef4444] to-[#b91c1c] hover:brightness-105 text-white border-t border-red-200/45 font-sora shadow-[0_6px_18px_rgba(220,38,38,0.35)] active:scale-[0.98] transition-all flex flex-col items-center justify-center px-2 cursor-pointer leading-none"
          >
            <span className="text-[12px] sm:text-[13px] font-black uppercase tracking-wide">
              {panel.autoplayActive ? 'PARAR AUTO' : 'CANCELAR'}
            </span>
            <span className="text-[10px] font-space font-semibold text-red-100 mt-0.5 tabular-nums">
              {panel.autoplayActive
                ? `${panel.remainingRounds}x · ${panel.autoplayConfig.autoCashoutEnabled ? `${panel.autoplayConfig.autoCashoutMultiplier.toFixed(2)}x` : 'Manual'}`
                : phase === 'flying'
                  ? 'Próxima rodada'
                  : formatBRL(panel.betCents)}
            </span>
          </button>
        ) : panel.autoplayActive ? (
          <button
            type="button"
            onClick={onToggleAutoplay}
            className="h-10 sm:h-11 rounded-xl bg-gradient-to-b from-[#f87171] via-[#ef4444] to-[#b91c1c] hover:brightness-105 text-white border-t border-red-200/45 font-sora shadow-[0_6px_18px_rgba(220,38,38,0.35)] active:scale-[0.98] transition-all flex flex-col items-center justify-center px-2 cursor-pointer leading-none"
          >
            <span className="text-[11px] sm:text-[12px] font-black uppercase tracking-wide">
              PARAR AUTOPLAY
            </span>
            <span className="text-[10px] font-space font-semibold text-red-100 mt-0.5 tabular-nums">
              Restam {panel.remainingRounds} ·{' '}
              {panel.autoplayConfig.autoCashoutEnabled
                ? `${panel.autoplayConfig.autoCashoutMultiplier.toFixed(2)}x`
                : 'Manual'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onPlaceOrCancelBet}
            className="h-10 sm:h-11 rounded-xl bg-gradient-to-b from-[#34d049] via-[#24b53a] to-[#17912a] hover:brightness-105 text-white border-t border-emerald-200/45 font-sora shadow-[0_6px_18px_rgba(36,181,58,0.32)] active:scale-[0.98] transition-all flex flex-col items-center justify-center px-2 cursor-pointer leading-none"
          >
            <span className="text-[13px] sm:text-[14px] font-black uppercase tracking-wide drop-shadow-xs">
              APOSTAR
            </span>
            {phase === 'flying' && (
              <span className="text-[9px] font-space font-semibold text-emerald-100/90 mt-0.5 uppercase tracking-wider">
                Próxima rodada
              </span>
            )}
          </button>
        )}
      </div>

      {/* Row 2: 4 Quick Chips (1, 2, 5, 10) + Autoplay Badge & Toggle Switch */}
      <div className="flex items-center justify-between gap-2">
        <div className="grid grid-cols-4 gap-1.5 flex-1">
          {QUICK_CHIPS_CENTS.map((chip) => {
            const active = panel.betCents === chip;
            return (
              <button
                key={chip}
                type="button"
                disabled={isLockedBetAmount}
                onClick={() => {
                  if (isLockedBetAmount) return;
                  sound.playClick();
                  onChangeBetCents(chip);
                }}
                className={`h-7 rounded-lg font-space text-[12px] font-bold tabular-nums border transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'bg-[#2c3f54] border-sky-400/50 text-white'
                    : 'bg-[#22303f] border-white/[0.06] text-slate-300 hover:text-white hover:bg-[#2a3b4e]'
                }`}
              >
                {(chip / 100).toFixed(0)}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 pl-1">
          {panel.cashedOut && phase === 'flying' && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-space text-[10px] font-bold tabular-nums">
              +{formatBRL(panel.wonCents)}
            </span>
          )}

          {panel.autoplayActive && (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onEditAutoplay();
              }}
              title="Editar Autoplay"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#22303f] border border-emerald-400/40 text-emerald-300 hover:border-emerald-300 cursor-pointer"
            >
              <span className="text-[10px] font-space font-extrabold tabular-nums">
                {panel.autoplayConfig.autoCashoutEnabled
                  ? `${panel.autoplayConfig.autoCashoutMultiplier.toFixed(2)}x`
                  : 'PRO'}
              </span>
              <span className="material-symbols-outlined text-[12px]">build</span>
            </button>
          )}

          <span
            className={`font-space text-[12px] font-semibold ${
              panel.autoplayActive ? 'text-emerald-300' : 'text-slate-300'
            }`}
          >
            Autoplay
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={panel.autoplayActive}
            aria-label={`Alternar Autoplay ${panel.label}`}
            onClick={() => {
              sound.playClick();
              onToggleAutoplay();
            }}
            className={`w-10 h-5 rounded-full p-0.5 flex items-center transition-colors cursor-pointer ${
              panel.autoplayActive
                ? 'bg-[#24b53a] justify-end'
                : 'bg-[#2a384a] justify-start'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full shadow transition-transform ${
                panel.autoplayActive ? 'bg-white' : 'bg-[#64748b]'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
};
