import React from 'react';
import { ActiveTab } from '../types/casino';
import { sound } from '../utils/audio';

interface BottomNavProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab }) => {
  const tabs: { id: ActiveTab; label: string; icon: string }[] = [
    { id: 'home', label: 'Cassino', icon: 'explore' },
    { id: 'slots', label: 'Slots', icon: 'casino' },
    { id: 'crash', label: 'Crash', icon: 'rocket_launch' },
    { id: 'live', label: 'Ao Vivo', icon: 'videocam' },
    { id: 'wallet', label: 'Carteira', icon: 'account_balance_wallet' },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 pb-safe bg-surface-dim/95 backdrop-blur-xl border-t border-outline-variant/60">
      <div className="mx-auto max-w-md h-14 px-2 grid grid-cols-5 items-center">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                sound.playClick();
                onSelectTab(tab.id);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl transition-colors active:scale-95 gap-0.5 cursor-pointer ${
                isActive
                  ? 'text-secondary bg-primary-container/15'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              type="button"
            >
              <span
                className="material-symbols-outlined text-[20px]"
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
