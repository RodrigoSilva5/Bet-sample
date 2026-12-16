import React from 'react';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { REGISTRATION_BONUS_CENTS } from '../services/warmupService';
import {
  useOfferCountdown,
  useRotatingSocialProof,
} from '../services/guestConversion';

interface GuestConversionModalProps {
  isOpen: boolean;
  mode: 'three_rounds' | 'zero_balance';
  currentBonusCents: number;
  roundsPlayed: number;
  offerExpiresAtMs: number;
  onRegisterNow: (openDepositAfter?: boolean) => void;
  onContinuePlaying: () => void;
  onClose: () => void;
}

export const GuestConversionModal: React.FC<GuestConversionModalProps> = ({
  isOpen,
  mode,
  currentBonusCents,
  roundsPlayed,
  offerExpiresAtMs,
  onRegisterNow,
  onContinuePlaying,
  onClose,
}) => {
  const { formattedTime } = useOfferCountdown(offerExpiresAtMs);
  const socialProof = useRotatingSocialProof();

  if (!isOpen) return null;

  const isZeroBalance = mode === 'zero_balance';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-conversion-title"
    >
      <div
        onClick={() => {
          sound.playClick();
          onClose();
        }}
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
      />

      <div className="relative z-10 w-full max-w-md rounded-t-[28px] sm:rounded-[28px] bg-surface-container border border-primary/45 p-5 sm:p-6 shadow-[0_24px_60px_rgba(0,0,0,0.9)] overflow-x-hidden overflow-y-auto no-scrollbar flex flex-col gap-3.5 max-h-[92dvh]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 inset-x-0 h-44 bg-[radial-gradient(circle_at_50%_0%,rgba(225,29,72,0.22),transparent_70%)]"
        />

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onClose();
          }}
          aria-label="Fechar convite"
          className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-surface-container-high hover:bg-surface-bright text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer transition-colors"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>

        <div className="relative z-10 flex flex-col items-center text-center gap-2 pt-0.5">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-[0_12px_28px_rgba(245,185,56,0.32)] ${
              isZeroBalance
                ? 'bg-gradient-to-tr from-[#be123c] via-[#e11d48] to-primary-container text-white'
                : 'bg-gradient-to-tr from-primary-container to-[#d97706] text-on-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[30px] font-bold">
              {isZeroBalance ? 'bolt' : 'workspace_premium'}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 font-space text-[11px] font-bold uppercase tracking-wider text-primary">
            <span>
              {isZeroBalance
                ? 'Resgate Imediato · Sem Depósito'
                : `${Math.max(3, roundsPlayed)} Rodadas Concluídas`}
            </span>
            <span className="text-on-surface-variant/60">·</span>
            <span className="inline-flex items-center gap-1 text-secondary tabular-nums">
              <span className="material-symbols-outlined text-[13px]">timer</span>
              <span>Expira em {formattedTime}</span>
            </span>
          </div>

          <h2
            id="guest-conversion-title"
            className="font-sora text-[20px] sm:text-[22px] font-extrabold text-on-surface leading-[1.2] text-balance"
          >
            {isZeroBalance ? (
              <>
                Seu saldo de teste acabou — libere{' '}
                <span className="text-primary tabular-nums">
                  +{formatBRL(REGISTRATION_BONUS_CENTS)}
                </span>{' '}
                grátis agora!
              </>
            ) : (
              <>
                Você está mandando bem! Desbloqueie{' '}
                <span className="text-primary tabular-nums">
                  +{formatBRL(REGISTRATION_BONUS_CENTS)}
                </span>{' '}
                agora
              </>
            )}
          </h2>

          <p className="font-space text-[12.5px] sm:text-[13px] text-on-surface-variant leading-relaxed">
            {isZeroBalance ? (
              <>
                Crie sua conta gratuita em segundos para continuar jogando imediatamente no Fortune
                Tiger e Aviator com{' '}
                <strong className="text-primary tabular-nums">
                  +{formatBRL(REGISTRATION_BONUS_CENTS)} de bônus
                </strong>{' '}
                creditados na hora.
              </>
            ) : (
              <>
                Sua banca atual de{' '}
                <strong className="text-secondary tabular-nums">
                  {formatBRL(currentBonusCents)}
                </strong>{' '}
                está apenas no modo visitante. Salve sua conta agora e receba{' '}
                <strong className="text-primary tabular-nums">
                  +{formatBRL(REGISTRATION_BONUS_CENTS)} extras
                </strong>{' '}
                para continuar multiplicando.
              </>
            )}
          </p>
        </div>

        <div className="relative z-10 w-full p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant text-left flex flex-col gap-1.5 text-[12px] font-space text-on-surface-variant">
          <div className="flex items-center justify-between">
            <span>Saldo Atual em Banca:</span>
            <strong className="text-on-surface tabular-nums">
              {formatBRL(currentBonusCents)}
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span>Bônus Imediato ao Cadastrar:</span>
            <strong className="text-primary tabular-nums">
              +{formatBRL(REGISTRATION_BONUS_CENTS)}
            </strong>
          </div>
          <div className="flex items-center justify-between pt-1 border-t border-outline-variant/60">
            <span className="text-on-surface font-semibold">Novo Saldo Total:</span>
            <strong className="text-emerald-400 tabular-nums text-[14px]">
              {formatBRL(currentBonusCents + REGISTRATION_BONUS_CENTS)}
            </strong>
          </div>
        </div>

        <div className="relative z-10 w-full flex flex-col gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onRegisterNow(false);
            }}
            className="w-full min-h-[48px] px-4 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[13.5px] sm:text-[14px] font-extrabold shadow-[0_8px_24px_rgba(245,185,56,0.34)] active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[18px]">person_add</span>
            <span>
              {isZeroBalance
                ? `Desbloquear +${formatBRL(REGISTRATION_BONUS_CENTS)} Grátis`
                : `Salvar Banca & Ganhar +${formatBRL(REGISTRATION_BONUS_CENTS)}`}
            </span>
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

          {isZeroBalance ? (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onRegisterNow(true);
              }}
              className="w-full min-h-[44px] px-4 rounded-xl bg-surface-container-high hover:bg-surface-bright border border-primary/40 text-primary font-space text-[12.5px] font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Cadastrar &amp; Depositar PIX (5X)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onContinuePlaying();
              }}
              className="w-full min-h-[44px] px-4 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface font-space text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Continuar Jogando Agora
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
