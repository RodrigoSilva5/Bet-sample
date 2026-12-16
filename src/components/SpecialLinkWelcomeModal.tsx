import React, { useState } from 'react';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import {
  GUEST_ENTRY_BONUS_CENTS,
  GUEST_FLASH_FIRST_BET_BONUS_CENTS,
  REGISTRATION_BONUS_CENTS,
} from '../services/warmupService';
import {
  useOfferCountdown,
  useRotatingSocialProof,
} from '../services/guestConversion';
import specialLinkGoldBgImg from '../assets/images/special_link_gold_bg_1797443638875.jpg';

interface SpecialLinkWelcomeModalProps {
  isOpen: boolean;
  currentBonusCents: number;
  offerExpiresAtMs: number;
  flashMissionDone?: boolean;
  onSelectGame: (gameId: 'slot' | 'crash') => void;
  onRegisterNow: () => void;
  onClose: () => void;
}

export const SpecialLinkWelcomeModal: React.FC<SpecialLinkWelcomeModalProps> = ({
  isOpen,
  currentBonusCents,
  offerExpiresAtMs,
  flashMissionDone = false,
  onSelectGame,
  onRegisterNow,
  onClose,
}) => {
  const { formattedTime } = useOfferCountdown(offerExpiresAtMs);
  const socialProof = useRotatingSocialProof();
  const [imgErr, setImgErr] = useState<Record<string, boolean>>({});

  if (!isOpen) return null;

  const entryBonusDisplay = currentBonusCents > 0 ? currentBonusCents : GUEST_ENTRY_BONUS_CENTS;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="special-link-welcome-title"
    >
      <div
        onClick={() => {
          sound.playClick();
          onClose();
        }}
        className="fixed inset-0 bg-black/82 backdrop-blur-md"
      />

      <div className="relative z-10 w-full max-w-[460px] rounded-t-[28px] sm:rounded-[28px] bg-[radial-gradient(120%_85%_at_50%_0%,rgba(250,204,21,0.18)_0%,rgba(225,29,72,0.08)_42%,#16181f_78%)] border border-primary/45 shadow-[0_28px_70px_rgba(0,0,0,0.92)] overflow-hidden max-h-[94dvh] flex flex-col">
        {!imgErr.bg && (
          <img
            src={specialLinkGoldBgImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            onError={() => setImgErr((p) => ({ ...p, bg: true }))}
            className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-right-top opacity-60"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#121318]/55 via-[#16181f]/86 to-[#16181f]/98"
        />
        {/* Top metallic sheen hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-8 h-px bg-gradient-to-r from-transparent via-primary/80 to-transparent"
        />

        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onClose();
          }}
          aria-label="Fechar boas-vindas"
          className="absolute top-3.5 right-3.5 z-20 w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer transition-colors"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </button>

        <div className="relative z-10 p-5 flex flex-col gap-3.5 overflow-y-auto no-scrollbar">
          {/* Hero Value & Countdown Header */}
          <div className="flex flex-col items-center text-center gap-2 pt-1">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 font-space text-[11px] font-bold tracking-wide text-primary pr-6 sm:pr-0">
            <span>Link Especial Ativado</span>
            <span aria-hidden="true" className="text-on-surface-variant/50">
              ·
            </span>
            <span className="inline-flex items-center gap-1 text-[#fda4af] tabular-nums">
              <span className="material-symbols-outlined text-[14px]">timer</span>
              <span>Expira em {formattedTime}</span>
            </span>
          </div>

          <div className="flex flex-col items-center gap-1 mt-0.5">
            <span className="font-sora text-[40px] sm:text-[46px] font-extrabold leading-none tracking-tight tabular-nums bg-gradient-to-b from-[#fef08a] via-[#facc15] to-[#ca8a04] bg-clip-text text-transparent drop-shadow-[0_6px_22px_rgba(250,204,21,0.22)]">
              {formatBRL(entryBonusDisplay)}
            </span>
            <h2
              id="special-link-welcome-title"
              className="font-sora text-[19px] sm:text-[21px] font-extrabold text-on-surface leading-[1.2] tracking-tight text-balance"
            >
              Liberados para você jogar grátis agora
            </h2>
          </div>

          <p className="font-space text-[12px] sm:text-[13px] text-on-surface-variant leading-relaxed max-w-sm">
            Seu acesso especial já ativou sua banca inicial. Jogue em um toque e salve sua conta
            depois para somar{' '}
            <strong className="text-primary tabular-nums">
              +{formatBRL(REGISTRATION_BONUS_CENTS)} extras
            </strong>
            .
          </p>
        </div>

        {/* Hairline 3-Stage Bonus Progression Strip (zero nested cards) */}
        <div className="relative z-10 w-full border-y border-white/10 py-3 grid grid-cols-3 divide-x divide-white/10 text-center">
          <div className="flex flex-col items-center gap-0.5 px-1.5 min-w-0">
            <span className="font-space text-[10px] font-semibold text-emerald-400 truncate">
              Link ativo
            </span>
            <strong className="font-sora text-[14px] sm:text-[15px] font-extrabold text-on-surface tabular-nums">
              {formatBRL(GUEST_ENTRY_BONUS_CENTS)}
            </strong>
            <span className="font-space text-[10px] text-on-surface-variant truncate">
              No saldo
            </span>
          </div>

          <div className="flex flex-col items-center gap-0.5 px-1.5 min-w-0">
            <span className="font-space text-[10px] font-semibold text-primary truncate">
              {flashMissionDone ? 'Concluída' : '1ª Jogada'}
            </span>
            <strong className="font-sora text-[14px] sm:text-[15px] font-extrabold text-primary tabular-nums">
              +{formatBRL(GUEST_FLASH_FIRST_BET_BONUS_CENTS)}
            </strong>
            <span className="font-space text-[10px] text-on-surface-variant truncate">
              Relâmpago
            </span>
          </div>

          <div className="flex flex-col items-center gap-0.5 px-1.5 min-w-0">
            <span className="font-space text-[10px] font-semibold text-[#fda4af] truncate">
              Ao cadastrar
            </span>
            <strong className="font-sora text-[14px] sm:text-[15px] font-extrabold text-on-surface tabular-nums">
              +{formatBRL(REGISTRATION_BONUS_CENTS)}
            </strong>
            <span className="font-space text-[10px] text-on-surface-variant truncate">
              Bônus extra
            </span>
          </div>
        </div>

        {/* Tactile Direct Game Launch Cards */}
        <div className="relative z-10 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onSelectGame('slot');
              }}
              className="group relative min-h-[72px] p-2.5 sm:p-3 rounded-2xl bg-[radial-gradient(circle_at_18%_25%,rgba(250,204,21,0.22),transparent_68%),linear-gradient(155deg,#271c0a_0%,#15171e_100%)] border border-primary/50 hover:border-primary shadow-[0_10px_26px_rgba(245,185,56,0.18)] active:scale-[0.98] transition-all flex items-center gap-2.5 text-left cursor-pointer min-w-0 overflow-hidden"
            >
              <div className="w-11 h-11 rounded-xl bg-[#2f1d09] border border-primary/40 flex items-center justify-center shrink-0 overflow-hidden">
                {!imgErr.tiger ? (
                  <img
                    src="/assets/aistudio/1796952902726_fc99cee7.png"
                    alt="Fortune Tiger"
                    referrerPolicy="no-referrer"
                    onError={() => setImgErr((p) => ({ ...p, tiger: true }))}
                    className="w-10 h-10 object-contain group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <span className="material-symbols-outlined text-[22px] text-primary">casino</span>
                )}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-sora text-[12.5px] sm:text-[13px] font-extrabold text-on-surface truncate leading-tight">
                  Fortune Tiger
                </span>
                <span className="font-space text-[11px] font-bold text-primary flex items-center gap-0.5 whitespace-nowrap mt-0.5">
                  <span>Jogar agora</span>
                  <span className="material-symbols-outlined text-[13px] group-hover:translate-x-0.5 transition-transform">
                    arrow_forward
                  </span>
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onSelectGame('crash');
              }}
              className="group relative min-h-[72px] p-2.5 sm:p-3 rounded-2xl bg-[radial-gradient(circle_at_18%_25%,rgba(225,29,72,0.28),transparent_68%),linear-gradient(155deg,#2c0c16_0%,#15171e_100%)] border border-[#f43f5e]/55 hover:border-[#fb7185] shadow-[0_10px_26px_rgba(225,29,72,0.2)] active:scale-[0.98] transition-all flex items-center gap-2.5 text-left cursor-pointer min-w-0 overflow-hidden"
            >
              <div className="w-11 h-11 rounded-xl bg-[#2a0c15] border border-[#f43f5e]/45 flex items-center justify-center shrink-0 overflow-hidden p-1">
                {!imgErr.aviator ? (
                  <img
                    src="/assets/aistudio/aviator_logo_transparent.png"
                    alt="Aviator"
                    referrerPolicy="no-referrer"
                    onError={() => setImgErr((p) => ({ ...p, aviator: true }))}
                    className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <span className="material-symbols-outlined text-[22px] text-[#fda4af]">
                    flight_takeoff
                  </span>
                )}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="font-sora text-[12.5px] sm:text-[13px] font-extrabold text-white truncate leading-tight">
                  Aviator
                </span>
                <span className="font-space text-[11px] font-bold text-[#fda4af] flex items-center gap-0.5 whitespace-nowrap mt-0.5">
                  <span>Voar agora</span>
                  <span className="material-symbols-outlined text-[13px] group-hover:translate-x-0.5 transition-transform">
                    arrow_forward
                  </span>
                </span>
              </div>
            </button>
          </div>

          {/* Adjacent Social Proof */}
          <div className="flex items-center justify-center gap-1.5 text-center px-1 pt-0.5 font-space text-[11px] text-on-surface-variant min-w-0">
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
              onRegisterNow();
            }}
            className="w-full min-h-[46px] px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-primary/40 hover:border-primary text-primary font-sora text-[12.5px] sm:text-[13px] font-bold active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap mt-0.5"
          >
            <span className="material-symbols-outlined text-[17px]">person_add</span>
            <span>Cadastrar Agora &amp; Somar +{formatBRL(REGISTRATION_BONUS_CENTS)}</span>
          </button>
        </div>
        </div>
      </div>
    </div>
  );
};
