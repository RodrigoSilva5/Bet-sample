import React, { useState } from 'react';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { REGISTRATION_BONUS_CENTS } from '../services/warmupService';
import {
  getOrInitSpecialOfferExpiresAt,
  useOfferCountdown,
  useRotatingSocialProof,
} from '../services/guestConversion';

interface WelcomeWinModalProps {
  isOpen: boolean;
  lastWinCents: number;
  totalBonusCents: number;
  offerExpiresAtMs?: number;
  onRegisterNow: () => void;
  onContinuePlaying: () => void;
}

export const WelcomeWinModal: React.FC<WelcomeWinModalProps> = ({
  isOpen,
  lastWinCents,
  totalBonusCents,
  offerExpiresAtMs,
  onRegisterNow,
  onContinuePlaying,
}) => {
  const [fallbackExpiry] = useState<number>(() => getOrInitSpecialOfferExpiresAt());
  const { formattedTime } = useOfferCountdown(offerExpiresAtMs || fallbackExpiry);
  const socialProof = useRotatingSocialProof();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        onClick={onContinuePlaying}
        className="fixed inset-0 bg-surface-container-lowest/85 backdrop-blur-md"
      />

      <div className="relative z-10 w-full max-w-md rounded-t-[28px] sm:rounded-[28px] bg-surface-container p-5 sm:p-6 border border-secondary-container/45 shadow-[0_24px_48px_rgba(0,0,0,0.85)] flex flex-col items-center text-center gap-3.5 max-h-[92dvh] overflow-x-hidden overflow-y-auto no-scrollbar">
        <div className="w-15 h-15 rounded-2xl bg-gradient-to-tr from-primary-container to-secondary-container text-on-primary flex items-center justify-center shadow-[0_12px_28px_rgba(225,29,72,0.4)]">
          <span className="material-symbols-outlined text-[32px] font-bold">emoji_events</span>
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 font-space text-[11px] font-bold uppercase tracking-wider text-secondary">
            <span>1ª Vitória de Boas-Vindas</span>
            <span className="text-on-surface-variant/60">·</span>
            <span className="inline-flex items-center gap-1 text-primary tabular-nums">
              <span className="material-symbols-outlined text-[13px]">timer</span>
              <span>Expira em {formattedTime}</span>
            </span>
          </div>

          <h2 className="font-sora text-[21px] sm:text-[22px] font-extrabold text-on-surface leading-tight mt-0.5">
            Parabéns! Você ganhou +{formatBRL(lastWinCents)}
          </h2>
          <p className="font-space text-[12.5px] sm:text-[13px] text-on-surface-variant leading-relaxed mt-1">
            Seu saldo acumulado agora é{' '}
            <strong className="text-secondary tabular-nums">{formatBRL(totalBonusCents)}</strong>.
            Crie sua conta gratuita em segundos para garantir esse prêmio e somar{' '}
            <strong className="text-primary tabular-nums">
              +{formatBRL(REGISTRATION_BONUS_CENTS)} extras
            </strong>{' '}
            na hora!
          </p>
        </div>

        <div className="w-full p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant text-left flex flex-col gap-1.5 text-[12px] font-space text-on-surface-variant">
          <div className="flex items-center justify-between">
            <span>Saldo Atual:</span>
            <strong className="text-secondary tabular-nums">{formatBRL(totalBonusCents)}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span>Bônus ao Criar Conta:</span>
            <strong className="text-primary tabular-nums">
              +{formatBRL(REGISTRATION_BONUS_CENTS)} extras
            </strong>
          </div>
        </div>

        <div className="w-full flex flex-col gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onRegisterNow();
            }}
            className="w-full min-h-[48px] px-4 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[13.5px] sm:text-[14px] font-extrabold shadow-[0_8px_24px_rgba(245,185,56,0.35)] active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]">redeem</span>
            <span>Salvar Saldo &amp; Ganhar +{formatBRL(REGISTRATION_BONUS_CENTS)}</span>
          </button>

          <div className="flex items-center justify-center gap-1.5 text-center px-1 font-space text-[11px] text-on-surface-variant min-w-0">
            <span className="material-symbols-outlined text-[14px] text-primary shrink-0">
              workspace_premium
            </span>
            <p className="truncate">
              <strong className="text-on-surface">{socialProof.name}</strong> ganhou{' '}
              <strong className="text-primary tabular-nums">{socialProof.amount}</strong> no{' '}
              {socialProof.game} · {socialProof.ago}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onContinuePlaying();
            }}
            className="w-full min-h-[44px] rounded-xl bg-surface-container-high text-on-surface font-space text-[13px] font-semibold hover:bg-surface-bright transition-colors cursor-pointer whitespace-nowrap"
          >
            Continuar Jogando Agora
          </button>
        </div>
      </div>
    </div>
  );
};
