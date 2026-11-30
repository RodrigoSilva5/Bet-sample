import React from 'react';
import { ActiveTab, PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface HeaderProps {
  isAuthenticated: boolean;
  activeTab: ActiveTab;
  player: PlayerState;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenProfile: () => void;
  onOpenDeposit: () => void;
  onToggleSound: () => void;
  onGoHome: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isAuthenticated,
  activeTab,
  player,
  onSelectTab,
  onOpenAuth,
  onOpenProfile,
  onOpenDeposit,
  onToggleSound,
  onGoHome,
}) => {
  const playableBalanceCents = player.realBalanceCents + player.bonusBalanceCents;

  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'home', label: 'Cassino' },
    { id: 'slots', label: 'Slots' },
    { id: 'crash', label: 'Crash' },
    { id: 'live', label: 'Ao Vivo' },
    { id: 'wallet', label: 'Carteira' },
  ];

  return (
    <header className="fixed top-0 inset-x-0 z-50 pt-safe bg-surface-dim/90 backdrop-blur-xl border-b border-outline-variant/60">
      <div className="max-w-6xl mx-auto h-14 px-4 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          onClick={() => {
            sound.playClick();
            onGoHome();
          }}
          className="flex items-center gap-2 text-left active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
          type="button"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-primary-fixed-dim via-primary-container to-secondary-container flex items-center justify-center shadow-[0_4px_14px_rgba(225,29,72,0.45)]">
            <span className="material-symbols-outlined text-on-primary text-[19px] font-bold">
              casino
            </span>
          </div>
          <span className="font-sora font-extrabold text-[16px] tracking-tight text-on-surface whitespace-nowrap shrink-0">
            Vortex <span className="text-secondary">Bet</span>
          </span>
        </button>

        {/* Zone 2: Clean Desktop Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-[13px] font-space font-semibold">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectTab(item.id);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-secondary border-primary-container'
                    : 'text-on-surface-variant border-transparent hover:text-on-surface'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Balance & Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          {isAuthenticated ? (
            <>
              <div
                onClick={() => {
                  sound.playClick();
                  onOpenDeposit();
                }}
                className="flex items-center gap-2 bg-surface-container-low rounded-xl py-1 pl-3 pr-1 border border-outline-variant cursor-pointer hover:border-secondary-container/60 transition-colors"
                title="Depositar via PIX"
              >
                <div className="flex flex-col text-left leading-none">
                  <span className="text-[10px] font-space text-on-surface-variant whitespace-nowrap">
                    {player.bonusBalanceCents > 0 ? 'Saldo + Bônus' : 'Saldo'}
                  </span>
                  <span className="text-[13px] font-sora font-bold text-secondary tabular-nums whitespace-nowrap mt-0.5">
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
                  className="h-8 px-2.5 rounded-lg bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  type="button"
                >
                  <span className="material-symbols-outlined text-[15px]">add</span>
                  <span className="hidden sm:inline">PIX</span>
                </button>
              </div>

              <button
                onClick={() => {
                  onToggleSound();
                  sound.playClick();
                }}
                className="w-10 h-10 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title={player.soundEnabled ? 'Silenciar Áudio' : 'Ativar Sons'}
                type="button"
              >
                <span className="material-symbols-outlined text-[18px]">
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
                className="w-10 h-10 rounded-xl p-0.5 border border-secondary-container/60 bg-surface-container-low active:scale-95 transition-transform cursor-pointer shrink-0"
              >
                <img
                  alt={`Perfil de ${player.name}`}
                  className="w-full h-full rounded-[10px] object-cover"
                  src={player.avatarUrl}
                />
              </button>
            </>
          ) : (
            <>
              <div
                onClick={() => {
                  sound.playClick();
                  onSelectTab('wallet');
                }}
                className="hidden sm:flex items-center gap-1.5 px-3 h-10 rounded-xl bg-surface-container-low border border-outline-variant cursor-pointer"
                title="Seu Bônus Inicial de Boas-Vindas"
              >
                <span className="text-[11px] font-space text-on-surface-variant whitespace-nowrap">
                  Bônus:
                </span>
                <span className="text-[13px] font-sora font-bold text-secondary tabular-nums whitespace-nowrap">
                  {formatBRL(playableBalanceCents)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenAuth('login');
                }}
                className="h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface font-space text-[12px] font-bold hover:border-on-surface-variant active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                Entrar
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenAuth('register');
                }}
                className="h-10 px-4 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-bold shadow-[0_4px_14px_rgba(225,29,72,0.4)] active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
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
