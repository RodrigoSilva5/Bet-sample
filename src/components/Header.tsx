import React from 'react';
import { ActiveTab, PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface HeaderProps {
  isAuthenticated: boolean;
  activeTab: ActiveTab;
  player: PlayerState;
  balanceHighlight?: {
    amountCents: number;
    label: string;
  } | null;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenProfile: () => void;
  onOpenDeposit: () => void;
  onToggleSound: () => void;
  onGoHome: () => void;
  onExplore?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isAuthenticated,
  activeTab,
  player,
  balanceHighlight = null,
  onSelectTab,
  onOpenAuth,
  onOpenProfile,
  onOpenDeposit,
  onToggleSound,
  onGoHome,
  onExplore,
}) => {
  const playableBalanceCents = player.realBalanceCents + player.bonusBalanceCents;

  const navItems: { id: string; label: string; isActive: boolean; onClick: () => void }[] = [
    {
      id: 'home',
      label: 'Cassino',
      isActive: activeTab === 'home',
      onClick: () => onSelectTab('home'),
    },
    {
      id: 'explore',
      label: 'Explorar',
      isActive: false,
      onClick: () => (onExplore ? onExplore() : onSelectTab('home')),
    },
    {
      id: 'slots',
      label: 'Slots',
      isActive: activeTab === 'slots',
      onClick: () => onSelectTab('slots'),
    },
    {
      id: 'crash',
      label: 'Crash',
      isActive: activeTab === 'crash',
      onClick: () => onSelectTab('crash'),
    },
    {
      id: 'wallet',
      label: 'Carteira',
      isActive: activeTab === 'wallet',
      onClick: () => onSelectTab('wallet'),
    },
  ];

  return (
    <header className="fixed top-0 inset-x-0 z-50 pt-safe bg-[#0d0e12]/95 backdrop-blur-xl border-b border-outline-variant/70">
      <div className="max-w-6xl mx-auto h-14 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-8 overflow-hidden">
        {/* Zone 1: Brand Emblem + Wordmark */}
        <button
          onClick={() => {
            sound.playClick();
            onGoHome();
          }}
          className="flex items-center gap-2 sm:gap-2.5 text-left active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
          type="button"
        >
          <img
            src="/assets/aistudio/IMG-20261205-WA0088_19867343.jpg"
            alt="89R"
            referrerPolicy="no-referrer"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-primary/50 shadow-[0_4px_14px_rgba(245,185,56,0.25)] shrink-0"
          />
          <span className="font-sora font-extrabold text-[17px] sm:text-[19px] tracking-tight text-on-surface whitespace-nowrap shrink-0">
            89<span className="text-primary">R</span>
          </span>
        </button>

        {/* Zone 2: Clean Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-[13px] font-space font-semibold">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                sound.playClick();
                item.onClick();
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                item.isActive
                  ? 'text-primary border-primary-container'
                  : 'text-on-surface-variant border-transparent hover:text-on-surface'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Auth & Wallet Actions */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 flex-1 min-w-0">
          {isAuthenticated ? (
            <>
              <div
                onClick={() => {
                  sound.playClick();
                  onOpenDeposit();
                }}
                className={`relative flex items-center gap-1.5 sm:gap-2 bg-surface-container-low rounded-xl py-1 pl-2 sm:pl-3 pr-1 border cursor-pointer transition-all min-w-0 max-w-full ${
                  balanceHighlight
                    ? 'border-emerald-400/80 shadow-[0_0_18px_rgba(16,185,129,0.35)]'
                    : 'border-outline-variant hover:border-primary/50'
                }`}
                title="Depositar via PIX"
              >
                {balanceHighlight && (
                  <span
                    role="status"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500 text-[#09120d] font-space text-[9.5px] sm:text-[10px] font-extrabold tabular-nums whitespace-nowrap shadow-[0_4px_12px_rgba(16,185,129,0.45)] animate-bounce shrink-0"
                  >
                    +{formatBRL(balanceHighlight.amountCents)}
                  </span>
                )}
                <div className="flex flex-col text-left leading-none min-w-0">
                  <span className="text-[9px] sm:text-[10px] font-space text-on-surface-variant truncate">
                    {player.bonusBalanceCents > 0 ? 'Saldo + Bônus' : 'Saldo'}
                  </span>
                  <span className="text-[11px] sm:text-[13px] font-sora font-bold text-primary tabular-nums truncate mt-0.5">
                    {formatBRL(playableBalanceCents)}
                  </span>
                </div>
                <button
                  aria-label="Depositar PIX"
                  onClick={(e) => {
                    e.stopPropagation();
                    sound.playClick();
                    onOpenDeposit();
                  }}
                  className="h-7 sm:h-8 px-1.5 sm:px-2.5 rounded-lg bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[14px] sm:text-[15px]">add</span>
                  <span className="hidden sm:inline">PIX</span>
                </button>
              </div>

              <button
                onClick={() => {
                  onToggleSound();
                  sound.playClick();
                }}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title={player.soundEnabled ? 'Silenciar Áudio' : 'Ativar Sons'}
                type="button"
              >
                <span className="material-symbols-outlined text-[17px] sm:text-[18px]">
                  {player.soundEnabled ? 'volume_up' : 'volume_off'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenProfile();
                }}
                title={`Minha Conta (${player.name})`}
                className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl p-0.5 border border-primary/60 bg-surface-container-low active:scale-95 transition-transform cursor-pointer shrink-0"
              >
                <img
                  alt={`Perfil de ${player.name}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-[9px] object-cover"
                  src={player.avatarUrl}
                />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectTab('wallet');
                }}
                className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 h-9 sm:h-10 rounded-xl bg-surface-container-low border cursor-pointer transition-all shrink-0 ${
                  balanceHighlight
                    ? 'border-primary shadow-[0_0_16px_rgba(245,185,56,0.35)]'
                    : 'border-outline-variant hover:border-primary/40'
                }`}
                title="Seu Bônus de Link Especial"
              >
                {balanceHighlight && (
                  <span
                    role="status"
                    className="px-1.5 py-0.5 rounded bg-emerald-500 text-[#09120d] font-space text-[9px] font-extrabold uppercase tracking-wide animate-pulse shrink-0"
                  >
                    {balanceHighlight.label}
                  </span>
                )}
                <span className="hidden sm:inline text-[11px] font-space text-on-surface-variant whitespace-nowrap">
                  Bônus:
                </span>
                <span className="text-[11.5px] sm:text-[13px] font-sora font-bold text-primary tabular-nums whitespace-nowrap">
                  {formatBRL(playableBalanceCents)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenAuth('login');
                }}
                className="h-9 sm:h-10 px-2.5 sm:px-4 rounded-xl bg-surface-container-low border border-primary/40 text-primary hover:bg-surface-container hover:border-primary/70 font-space text-[11px] sm:text-[13px] font-bold active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                Entrar
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenAuth('register');
                }}
                className="h-9 sm:h-10 px-2.5 sm:px-4 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[11px] sm:text-[13px] font-extrabold shadow-[0_4px_16px_rgba(245,185,56,0.28)] active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                Registrar
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
