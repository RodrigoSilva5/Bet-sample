import React from 'react';
import { PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import {
  getDistinctDaysPlayed,
  getMissionProgress,
  normalizeStreakForToday,
  REQUIRED_DAYS_FOR_WITHDRAWAL,
  WARMUP_7_DAYS,
} from '../services/warmupService';
import { sound } from '../utils/audio';

interface WarmupTrailProps {
  player: PlayerState;
  isAuthenticated: boolean;
  onClaimDay: () => void;
  onOpenDeposit: () => void;
  onOpenAuth: () => void;
  compact?: boolean;
}

export const WarmupTrail: React.FC<WarmupTrailProps> = ({
  player,
  isAuthenticated,
  onClaimDay,
  onOpenDeposit,
  onOpenAuth,
  compact = false,
}) => {
  const streak = normalizeStreakForToday(player.warmupStreak);
  const { mission, currentValue, pct, isGoalMet, isClaimedToday } = getMissionProgress(streak);
  const distinctDaysPlayed = getDistinctDaysPlayed(streak);

  const hideExactWagerAmount = !isAuthenticated && mission.metric === 'wager';

  const displayMissionDescription = hideExactWagerAmount
    ? mission.day === 7
      ? 'Complete o volume de apostas do Dia 7 para liberar boost máximo'
      : 'Complete o volume diário de apostas nos jogos'
    : mission.description;

  const progressLabel =
    mission.metric === 'rounds'
      ? `${Math.min(currentValue, mission.targetValue)}/${mission.targetValue} rodadas`
      : hideExactWagerAmount
        ? `${pct}% concluído`
        : `${formatBRL(Math.min(currentValue, mission.targetValue))} / ${formatBRL(mission.targetValue)}`;

  return (
    <section className="w-full rounded-2xl bg-surface-container-low border border-outline-variant p-3.5 sm:p-4 flex flex-col gap-3 overflow-hidden min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-surface-container-high border border-primary/35 text-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]">local_fire_department</span>
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <h3 className="font-sora text-[13.5px] sm:text-[15px] font-bold text-on-surface leading-tight break-words">
              Trilha de 7 Dias · {distinctDaysPlayed}/{REQUIRED_DAYS_FOR_WITHDRAWAL} dias jogados
            </h3>
            <span className="font-space text-[11px] sm:text-[12px] text-on-surface-variant leading-snug break-words">
              {player.firstDepositClaimed
                ? `Acelerador ativo: -${streak.rolloverDiscountPct}% no rollover · Dia ${mission.day} de 7`
                : 'Jogue em 7 dias distintos + 100% do rollover para liberar o saque do bônus'}
            </span>
          </div>
        </div>

        <span className="font-space text-[11px] sm:text-[12px] font-bold text-primary tabular-nums break-words max-w-full">
          +{formatBRL(mission.bonusRewardCents)} · -{mission.rolloverBoostPct}% Rollover
        </span>
      </div>

      {/* 7-Day Horizontal Stepper */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 w-full">
        {WARMUP_7_DAYS.map((item) => {
          const isClaimed = streak.claimedDays.includes(item.day);
          const isCurrent = item.day === streak.currentDay;

          return (
            <div
              key={item.day}
              className={`rounded-lg sm:rounded-xl py-1.5 sm:py-2 px-0.5 sm:px-1 flex flex-col items-center justify-center text-center border transition-colors min-w-0 overflow-hidden ${
                isClaimed
                  ? 'bg-primary-container/20 border-primary text-primary'
                  : isCurrent
                    ? 'bg-primary-container/10 border-primary/70 text-primary'
                    : 'bg-surface-container-lowest border-outline-variant/80 text-on-surface-variant'
              }`}
            >
              <span className="font-space text-[8px] sm:text-[10px] font-bold leading-tight truncate max-w-full">
                Dia {item.day}
              </span>
              <span className="material-symbols-outlined text-[13px] sm:text-[15px] mt-0.5">
                {isClaimed ? 'check_circle' : isCurrent ? 'bolt' : 'lock'}
              </span>
              <span className="font-space text-[7.5px] sm:text-[9px] font-semibold tabular-nums mt-0.5 leading-tight truncate max-w-full">
                -{item.rolloverBoostPct}%
              </span>
            </div>
          );
        })}
      </div>

      {/* Current Day Mission Bar & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1.5 border-t border-outline-variant/60 min-w-0">
        <div className="flex flex-col gap-1.5 flex-1 min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[11.5px] sm:text-[12px] font-space min-w-0">
            <span className="font-semibold text-on-surface break-words min-w-0 flex-1">
              Missão: {displayMissionDescription}
            </span>
            <span className="font-bold text-primary tabular-nums shrink-0">{progressLabel}</span>
          </div>
          <div className="w-full h-2 rounded-full bg-surface-container-lowest overflow-hidden border border-outline-variant/50">
            <div
              className="h-full bg-gradient-to-r from-secondary-fixed-dim via-primary-container to-primary rounded-full transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          {isClaimedToday ? (
            !player.firstDepositClaimed ? (
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  if (!isAuthenticated) {
                    onOpenAuth();
                  } else {
                    onOpenDeposit();
                  }
                }}
                className="w-full sm:w-auto h-11 px-4 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-extrabold flex items-center justify-center whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer"
              >
                {isAuthenticated ? 'Depositar p/ Acelerar' : 'Salvar & Depositar'}
              </button>
            ) : (
              <span className="w-full sm:w-auto h-11 px-4 rounded-xl bg-surface-container-high border border-primary/30 text-primary font-space text-[12px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0">
                <span className="material-symbols-outlined text-[16px]">verified</span>
                Dia {mission.day} Resgatado
              </span>
            )
          ) : (
            <button
              type="button"
              disabled={!isGoalMet}
              onClick={() => {
                sound.playClick();
                onClaimDay();
              }}
              className={`w-full sm:w-auto h-11 px-4 rounded-xl font-space text-[12px] font-extrabold flex items-center justify-center whitespace-nowrap shrink-0 transition-all ${
                isGoalMet
                  ? 'bg-primary-container hover:bg-primary-fixed-dim text-on-primary cursor-pointer active:scale-95 shadow-[0_8px_20px_rgba(245,185,56,0.28)]'
                  : 'bg-surface-container-high text-on-surface-variant border border-outline-variant/60 cursor-not-allowed'
              }`}
            >
              {isGoalMet ? `Resgatar Dia ${mission.day}` : compact ? 'Em Progresso' : 'Jogue para Desbloquear'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
