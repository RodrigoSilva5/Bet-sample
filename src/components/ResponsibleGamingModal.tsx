import React, { useState } from 'react';
import { PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';

interface ResponsibleGamingModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: PlayerState;
  onUpdateLimit: (limitCents: number) => void;
}

export const ResponsibleGamingModal: React.FC<ResponsibleGamingModalProps> = ({
  isOpen,
  onClose,
  player,
  onUpdateLimit,
}) => {
  const [dailyLimit, setDailyLimit] = useState<number>(player.dailyDepositLimitCents);
  const [activePause, setActivePause] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleSave = () => {
    sound.playClick();
    onUpdateLimit(dailyLimit);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div onClick={onClose} className="fixed inset-0 bg-surface-container-lowest/80 backdrop-blur-md"></div>

      {/* Modal Dialog */}
      <div className="relative z-10 w-full max-w-md max-h-[90vh] overflow-y-auto no-scrollbar rounded-[28px] bg-surface-container/95 backdrop-blur-2xl p-5 shadow-[0_24px_48px_rgba(0,0,0,0.85)] border border-surface-container-highest/60 flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-tertiary-container/20 text-tertiary-fixed-dim flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">shield</span>
            </div>
            <div>
              <h2 className="font-sora text-[17px] font-extrabold text-on-surface">
                Jogo Responsável
              </h2>
              <span className="text-[10px] font-space text-outline">Controle de Limites & Autocuidado</span>
            </div>
          </div>
          <button
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Warning Banner */}
        <div className="p-3 rounded-2xl bg-error-container/20 border border-error/30 flex items-center gap-2.5">
          <span className="px-2 py-0.5 rounded-full bg-error-container text-error text-[10px] font-bold">
            +18
          </span>
          <span className="font-space text-[11px] text-on-surface font-medium leading-tight">
            Apostas esportivas e jogos de cassino não são investimento financeiro. Jogue com moderação.
          </span>
        </div>

        {/* Daily Deposit Limit Control */}
        <div className="p-3.5 rounded-2xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] font-space text-on-surface-variant">
            <span className="font-bold text-on-surface">Limite Diário de Depósito</span>
            <span className="text-primary font-bold">{formatBRL(dailyLimit)}</span>
          </div>
          <input
            type="range"
            min="5000"
            max="500000"
            step="5000"
            value={dailyLimit}
            onChange={(e) => setDailyLimit(parseInt(e.target.value, 10))}
            className="w-full accent-primary-container h-2 bg-surface-container rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-space text-outline">
            <span>R$ 50,00</span>
            <span>R$ 2.500,00</span>
            <span>R$ 5.000,00</span>
          </div>
        </div>

        {/* Temporary Pause / Self-Exclusion */}
        <div className="p-3.5 rounded-2xl bg-surface-container-lowest/80 border border-surface-container-highest/30 flex flex-col gap-2">
          <span className="font-space text-[12px] font-bold text-on-surface">
            Pausa de Sessão (Time-Out)
          </span>
          <p className="text-[11px] font-space text-on-surface-variant">
            Bloqueie temporariamente o acesso a depósitos e jogos para manter o autocontrole:
          </p>
          <div className="grid grid-cols-3 gap-2">
            {['24 Horas', '7 Dias', '30 Dias'].map((p) => (
              <button
                key={p}
                onClick={() => {
                  sound.playClick();
                  setActivePause(p);
                }}
                className={`py-2 rounded-xl text-[11px] font-space font-bold border transition-all ${
                  activePause === p
                    ? 'bg-secondary-container text-on-secondary-container border-secondary shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                    : 'bg-surface-container-high/60 text-on-surface-variant border-surface-container-highest/30 hover:text-on-surface'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Support Helplines */}
        <div className="p-3 rounded-2xl bg-surface-container-lowest/60 border border-surface-container-highest/20 flex flex-col gap-1 text-[11px] font-space text-on-surface-variant">
          <span className="font-bold text-on-surface">Canais Gratuitos de Apoio:</span>
          <span>· Centro de Valorização da Vida (CVV): Ligue <strong>188</strong> (24h)</span>
          <span>· Jogadores Anônimos do Brasil: www.jogadoresanonimos.com.br</span>
        </div>

        {/* Save Button */}
        <button
          onClick={handleSave}
          className={`w-full h-12 rounded-full font-space text-[13px] font-bold uppercase tracking-wider transition-all shadow-md cursor-pointer ${
            savedSuccess
              ? 'bg-tertiary-container text-on-tertiary'
              : 'bg-primary-container text-on-primary shadow-[0_0_16px_rgba(225,29,72,0.4)] active:scale-95'
          }`}
        >
          {savedSuccess ? 'Configurações Salvas!' : 'Salvar Preferências'}
        </button>
      </div>
    </div>
  );
};
