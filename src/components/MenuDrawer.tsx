import React from 'react';
import { ActiveTab, GameId, PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface MenuDrawerProps {
  isOpen: boolean;
  isAuthenticated: boolean;
  player: PlayerState;
  onClose: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  onSelectGame: (gameId: GameId) => void;
  onExplore: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenDeposit: () => void;
  onOpenInstall: () => void;
  onToggleSound: () => void;
}

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  isOpen,
  isAuthenticated,
  player,
  onClose,
  onSelectTab,
  onSelectGame,
  onExplore,
  onOpenAuth,
  onOpenDeposit,
  onOpenInstall,
  onToggleSound,
}) => {
  if (!isOpen) return null;

  const playableBalance = player.realBalanceCents + player.bonusBalanceCents;

  const navActions: { label: string; icon: string; badge?: string; onClick: () => void }[] = [
    {
      label: 'Cassino',
      icon: 'playing_cards',
      onClick: () => onSelectTab('home'),
    },
    {
      label: 'Explorar Jogos',
      icon: 'manage_search',
      onClick: onExplore,
    },
    {
      label: 'Fortune Tiger',
      icon: 'casino',
      badge: '1º',
      onClick: () => onSelectGame('slot'),
    },
    {
      label: 'Xmas Guardians',
      icon: 'ac_unit',
      badge: 'Novo',
      onClick: () => onSelectGame('xmas-guardians'),
    },
    {
      label: 'Fortune Rabbit',
      icon: 'cruelty_free',
      badge: 'Em Breve',
      onClick: () => onSelectGame('fortune-rabbit'),
    },
    {
      label: 'Gates of Olympus',
      icon: 'bolt',
      badge: 'Em Breve',
      onClick: () => onSelectGame('gates-olympus'),
    },
    {
      label: 'Aviator',
      icon: 'flight_takeoff',
      onClick: () => onSelectGame('crash'),
    },
    {
      label: 'Mines Ouro',
      icon: 'diamond',
      badge: 'Em Breve',
      onClick: () => onSelectGame('mines'),
    },
    {
      label: 'Carteira',
      icon: 'wallet',
      badge: '5X PIX',
      onClick: () => onSelectTab('wallet'),
    },
  ];

  return (
    <div className="fixed inset-0 z-[70] flex">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-[82%] max-w-[320px] h-full bg-[#111318] border-r border-outline-variant flex flex-col justify-between p-4 pb-safe overflow-y-auto">
        <div className="flex flex-col gap-4">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/aistudio/IMG-20261205-WA0088_19867343.jpg"
                alt="89R"
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-xl object-cover border border-primary/50"
              />
              <span className="font-sora font-extrabold text-[18px] text-on-surface">
                89<span className="text-primary">R</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onClose();
              }}
              aria-label="Fechar Menu"
              className="w-10 h-10 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {/* Account / Balance Card */}
          <div className="rounded-2xl bg-surface-container-low border border-outline-variant p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col">
                <span className="text-[11px] font-space text-on-surface-variant">
                  {isAuthenticated ? `Olá, ${player.name}` : 'Bônus Inicial Disponível'}
                </span>
                <span className="font-sora text-[18px] font-extrabold text-primary tabular-nums">
                  {formatBRL(playableBalance)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onClose();
                  onOpenDeposit();
                }}
                className="h-10 px-3.5 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-extrabold cursor-pointer whitespace-nowrap"
              >
                Depositar PIX
              </button>
            </div>

            {!isAuthenticated && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onClose();
                    onOpenAuth('login');
                  }}
                  className="h-10 rounded-xl bg-surface-container border border-primary/40 text-primary font-space text-[12px] font-bold cursor-pointer"
                >
                  Entrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    onClose();
                    onOpenAuth('register');
                  }}
                  className="h-10 rounded-xl bg-primary-container text-on-primary font-space text-[12px] font-extrabold cursor-pointer"
                >
                  Registrar
                </button>
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <div className="flex flex-col gap-1">
            {navActions.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  sound.playClick();
                  onClose();
                  item.onClick();
                }}
                className="w-full min-h-[44px] px-3 rounded-xl hover:bg-surface-container-low text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 text-[13px] font-space font-semibold text-on-surface">
                  <span className="material-symbols-outlined text-[20px] text-primary">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="text-[11px] font-space font-bold text-primary">
                    {item.badge}
                  </span>
                ) : (
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                    chevron_right
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Footer Utilities */}
        <div className="flex flex-col gap-2 pt-4 border-t border-outline-variant/70">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onToggleSound();
            }}
            className="w-full min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between text-[13px] font-space font-semibold text-on-surface cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-[19px] text-primary">
                {player.soundEnabled ? 'volume_up' : 'volume_off'}
              </span>
              <span>{player.soundEnabled ? 'Sons Ativados' : 'Sons Silenciados'}</span>
            </span>
            <span className="text-[11px] text-on-surface-variant">
              {player.soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
              onOpenInstall();
            }}
            className="w-full min-h-[44px] px-3 rounded-xl bg-surface-container-low border border-outline-variant flex items-center gap-2.5 text-[13px] font-space font-semibold text-on-surface cursor-pointer"
          >
            <span className="material-symbols-outlined text-[19px] text-primary">
              install_mobile
            </span>
            <span>Instalar Aplicativo</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
