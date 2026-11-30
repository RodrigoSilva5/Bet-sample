import React from 'react';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface WelcomeWinModalProps {
  isOpen: boolean;
  lastWinCents: number;
  totalBonusCents: number;
  onRegisterNow: () => void;
  onContinuePlaying: () => void;
}

export const WelcomeWinModal: React.FC<WelcomeWinModalProps> = ({
  isOpen,
  lastWinCents,
  totalBonusCents,
  onRegisterNow,
  onContinuePlaying,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        onClick={onContinuePlaying}
        className="fixed inset-0 bg-surface-container-lowest/85 backdrop-blur-md"
      />

      <div className="relative z-10 w-full max-w-md rounded-t-[28px] sm:rounded-[28px] bg-surface-container p-6 border border-secondary-container/40 shadow-[0_24px_48px_rgba(0,0,0,0.85)] flex flex-col items-center text-center gap-4">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-primary-container to-secondary-container text-on-primary flex items-center justify-center shadow-[0_12px_28px_rgba(225,29,72,0.4)]">
          <span className="material-symbols-outlined text-[34px] font-bold">emoji_events</span>
        </div>

        <div className="flex flex-col gap-1">
          <span className="font-space text-[12px] font-bold text-secondary">
            Primeira Vitória no Bônus de Boas-Vindas
          </span>
          <h2 className="font-sora text-[22px] font-extrabold text-on-surface leading-tight">
            Parabéns! Você ganhou +{formatBRL(lastWinCents)}
          </h2>
          <p className="font-space text-[13px] text-on-surface-variant leading-relaxed mt-1">
            Seu saldo promocional acumulado agora é{' '}
            <strong className="text-secondary tabular-nums">{formatBRL(totalBonusCents)}</strong>.
            Crie sua conta gratuita em 15 segundos para salvar esse bônus, avançar na Trilha de 7 Dias e liberar a conversão via rollover.
          </p>
        </div>

        <div className="w-full p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant text-left flex flex-col gap-1.5 text-[12px] font-space text-on-surface-variant">
          <div className="flex items-center justify-between">
            <span>Bônus Acumulado:</span>
            <strong className="text-secondary tabular-nums">{formatBRL(totalBonusCents)}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span>Liberação para Saque:</span>
            <strong className="text-on-surface">Via Rollover + Trilha 7 Dias</strong>
          </div>
        </div>

        <div className="w-full flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onRegisterNow();
            }}
            className="w-full h-12 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[14px] font-bold shadow-[0_8px_24px_rgba(225,29,72,0.4)] active:scale-95 transition-all cursor-pointer"
          >
            Salvar Bônus & Criar Conta Grátis
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onContinuePlaying();
            }}
            className="w-full h-11 rounded-xl bg-surface-container-high text-on-surface font-space text-[13px] font-semibold hover:bg-surface-bright transition-colors cursor-pointer"
          >
            Continuar Jogando Agora
          </button>
        </div>
      </div>
    </div>
  );
};
