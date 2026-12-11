import React from 'react';
import { ActiveTab } from '../types/casino';
import { sound } from '../utils/audio';

export type BottomNavKey = 'menu' | 'explore' | 'cassino' | 'promos';

interface BottomNavProps {
  activeKey: BottomNavKey;
  onOpenMenu: () => void;
  onExplore: () => void;
  onSelectTab: (tab: ActiveTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeKey,
  onOpenMenu,
  onExplore,
  onSelectTab,
}) => {
  const tabs: { key: BottomNavKey; label: string; icon: string; onClick: () => void }[] = [
    { key: 'menu', label: 'Menu', icon: 'menu', onClick: onOpenMenu },
    { key: 'explore', label: 'Explorar', icon: 'manage_search', onClick: onExplore },
    { key: 'cassino', label: 'Cassino', icon: 'playing_cards', onClick: () => onSelectTab('home') },
    { key: 'promos', label: 'Promoções', icon: 'campaign', onClick: () => onSelectTab('wallet') },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 pb-safe bg-[#121318]/95 backdrop-blur-xl border-t border-outline-variant/70">
      <div className="mx-auto max-w-md h-14 px-2 grid grid-cols-4 items-center">
        {tabs.map((tab) => {
          const isActive = activeKey === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => {
                sound.playClick();
                tab.onClick();
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl transition-colors active:scale-95 gap-0.5 cursor-pointer ${
                isActive ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
              }`}
              type="button"
            >
              <span
                className="material-symbols-outlined text-[21px]"
                style={{ fontVariationSettings: isActive ? "'FILL' 1" : "'FILL' 0" }}
              >
                {tab.icon}
              </span>
              <span className="text-[10px] font-space font-semibold tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
