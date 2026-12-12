import React, { useState } from 'react';
import { formatBRL } from '../../utils/provablyFair';
import { sound } from '../../utils/audio';

export type ProgressionMode = 'reset' | 'increase';

export interface AutoplayConfig {
  rounds: number;
  autoCashoutEnabled: boolean;
  autoCashoutMultiplier: number;
  onWinMode: ProgressionMode;
  onWinIncreasePct: number;
  onLossMode: ProgressionMode;
  onLossIncreasePct: number;
  stopOnAnyWin: boolean;
}

interface AviatorAutoplayModalProps {
  isOpen: boolean;
  panelLabel: string;
  baseBetCents: number;
  initialConfig: AutoplayConfig;
  onClose: () => void;
  onStartAutoplay: (config: AutoplayConfig) => void;
}

const ROUND_PRESETS = [5, 10, 30, 50, 100];

export const AviatorAutoplayModal: React.FC<AviatorAutoplayModalProps> = ({
  isOpen,
  panelLabel,
  baseBetCents,
  initialConfig,
  onClose,
  onStartAutoplay,
}) => {
  const [config, setConfig] = useState<AutoplayConfig>(initialConfig);
  const [proOpen, setProOpen] = useState<boolean>(false);

  if (!isOpen) return null;

  const totalReservedCents = config.rounds * baseBetCents;

  const adjustCashout = (delta: number) => {
    sound.playClick();
    setConfig((prev) => {
      const next = Math.min(100, Math.max(1.1, Number((prev.autoCashoutMultiplier + delta).toFixed(2))));
      return { ...prev, autoCashoutMultiplier: next };
    });
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-xs"
        onClick={() => {
          sound.playClick();
          onClose();
        }}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-[#16202C] border border-white/15 p-4 pb-safe shadow-[0_20px_48px_rgba(0,0,0,0.85)] flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        {/* Header (AST-030) */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0d141f] border border-white/10 flex items-center justify-center text-emerald-400">
              <span className="material-symbols-outlined text-[20px]">flight_takeoff</span>
            </div>
            <div className="flex flex-col">
              <span className="font-space text-[11px] text-emerald-400 font-bold uppercase tracking-wider">
                {panelLabel} · Automação
              </span>
              <h2 className="font-sora text-[17px] font-extrabold text-white">
                Autoplay · Rodadas
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              onClose();
            }}
            aria-label="Fechar Autoplay"
            className="w-10 h-10 rounded-xl bg-[#0d141f] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Rounds Selection */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-[12px] font-space">
            <span className="text-on-surface-variant font-semibold">Número de Rodadas</span>
            <span className="text-primary font-bold tabular-nums">
              Valor total: {formatBRL(totalReservedCents)}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {ROUND_PRESETS.map((r) => {
              const active = config.rounds === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    sound.playClick();
                    setConfig((prev) => ({ ...prev, rounds: r }));
                  }}
                  className={`h-11 rounded-xl font-sora text-[13px] font-extrabold border tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary-container text-on-primary border-primary'
                      : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary/40'
                  }`}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto Cash Out Section */}
        <div className="rounded-xl bg-surface-container-low border border-outline-variant p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <span className="font-sora text-[13px] font-bold text-on-surface">
                Saque Automático (Auto Cash Out)
              </span>
              <span className="font-space text-[11px] text-on-surface-variant">
                Retira automaticamente ao atingir o multiplicador
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.autoCashoutEnabled}
              onClick={() => {
                sound.playClick();
                setConfig((prev) => ({
                  ...prev,
                  autoCashoutEnabled: !prev.autoCashoutEnabled,
                }));
              }}
              className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center cursor-pointer ${
                config.autoCashoutEnabled ? 'bg-emerald-500 justify-end' : 'bg-surface-container-high justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </button>
          </div>

          <div
            className={`flex flex-col gap-2.5 transition-opacity ${
              config.autoCashoutEnabled ? 'opacity-100' : 'opacity-45 pointer-events-none'
            }`}
          >
            <div className="flex items-center justify-between gap-2 bg-[#111318] border border-outline-variant rounded-xl p-1.5">
              <button
                type="button"
                onClick={() => adjustCashout(-0.25)}
                className="w-10 h-10 rounded-lg bg-surface-container-high text-on-surface flex items-center justify-center cursor-pointer active:scale-95"
              >
                <span className="material-symbols-outlined text-[18px]">remove</span>
              </button>
              <div className="flex items-baseline gap-1 font-sora text-[18px] font-extrabold text-primary tabular-nums">
                <span>x{config.autoCashoutMultiplier.toFixed(2)}</span>
              </div>
              <button
                type="button"
                onClick={() => adjustCashout(0.25)}
                className="w-10 h-10 rounded-lg bg-surface-container-high text-on-surface flex items-center justify-center cursor-pointer active:scale-95"
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
              </button>
            </div>

            <input
              type="range"
              min={1.1}
              max={100}
              step={0.1}
              value={config.autoCashoutMultiplier}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  autoCashoutMultiplier: Number(parseFloat(e.target.value).toFixed(2)),
                }))
              }
              aria-label="Multiplicador de saque automático"
              className="w-full accent-primary cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-space text-on-surface-variant tabular-nums">
              <span>1.10x</span>
              <span>25.00x</span>
              <span>50.00x</span>
              <span>100.00x</span>
            </div>
          </div>
        </div>

        {/* PRO Settings Accordion */}
        <div className="rounded-xl bg-surface-container-low border border-outline-variant overflow-hidden">
          <button
            type="button"
            onClick={() => {
              sound.playClick();
              setProOpen((o) => !o);
            }}
            className="w-full px-3.5 py-3 flex items-center justify-between text-left cursor-pointer hover:bg-surface-container transition-colors"
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-primary">tune</span>
              <span className="font-sora text-[13px] font-bold text-on-surface">
                Configurações PRO (Gestão de Banca)
              </span>
            </div>
            <span
              className={`material-symbols-outlined text-[20px] text-on-surface-variant transition-transform ${
                proOpen ? 'rotate-180' : ''
              }`}
            >
              expand_more
            </span>
          </button>

          {proOpen && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-outline-variant/60 flex flex-col gap-3">
              {/* When Winning */}
              <div className="flex flex-col gap-1.5">
                <span className="font-space text-[11px] font-bold text-on-surface-variant">
                  Ao Ganhar (When Winning)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setConfig((prev) => ({ ...prev, onWinMode: 'reset' }));
                    }}
                    className={`h-10 rounded-lg font-space text-[12px] font-bold border cursor-pointer ${
                      config.onWinMode === 'reset'
                        ? 'bg-primary/20 border-primary text-primary'
                        : 'bg-[#111318] border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    Resetar Aposta
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setConfig((prev) => ({ ...prev, onWinMode: 'increase' }));
                    }}
                    className={`h-10 rounded-lg font-space text-[12px] font-bold border cursor-pointer ${
                      config.onWinMode === 'increase'
                        ? 'bg-primary/20 border-primary text-primary'
                        : 'bg-[#111318] border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    Aumentar (%)
                  </button>
                </div>
                {config.onWinMode === 'increase' && (
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[11px] font-space text-on-surface-variant">Aumentar em:</span>
                    <input
                      type="number"
                      min={5}
                      max={500}
                      value={config.onWinIncreasePct}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          onWinIncreasePct: Math.max(1, Math.min(500, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-20 h-9 px-2.5 rounded-lg bg-[#111318] border border-outline-variant text-on-surface font-sora text-[13px] font-bold tabular-nums"
                    />
                    <span className="text-[12px] font-space font-bold text-primary">%</span>
                  </div>
                )}
              </div>

              {/* When Losing */}
              <div className="flex flex-col gap-1.5">
                <span className="font-space text-[11px] font-bold text-on-surface-variant">
                  Ao Perder (When Losing)
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setConfig((prev) => ({ ...prev, onLossMode: 'reset' }));
                    }}
                    className={`h-10 rounded-lg font-space text-[12px] font-bold border cursor-pointer ${
                      config.onLossMode === 'reset'
                        ? 'bg-primary/20 border-primary text-primary'
                        : 'bg-[#111318] border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    Resetar Aposta
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.playClick();
                      setConfig((prev) => ({ ...prev, onLossMode: 'increase' }));
                    }}
                    className={`h-10 rounded-lg font-space text-[12px] font-bold border cursor-pointer ${
                      config.onLossMode === 'increase'
                        ? 'bg-primary/20 border-primary text-primary'
                        : 'bg-[#111318] border-outline-variant text-on-surface-variant'
                    }`}
                  >
                    Aumentar (%)
                  </button>
                </div>
                {config.onLossMode === 'increase' && (
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[11px] font-space text-on-surface-variant">Aumentar em:</span>
                    <input
                      type="number"
                      min={5}
                      max={500}
                      value={config.onLossIncreasePct}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          onLossIncreasePct: Math.max(1, Math.min(500, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-20 h-9 px-2.5 rounded-lg bg-[#111318] border border-outline-variant text-on-surface font-sora text-[13px] font-bold tabular-nums"
                    />
                    <span className="text-[12px] font-space font-bold text-primary">%</span>
                  </div>
                )}
              </div>

              {/* Stop on any win */}
              <div className="flex items-center justify-between pt-1">
                <span className="font-space text-[12px] font-semibold text-on-surface">
                  Parar em qualquer vitória
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.stopOnAnyWin}
                  onClick={() => {
                    sound.playClick();
                    setConfig((prev) => ({ ...prev, stopOnAnyWin: !prev.stopOnAnyWin }));
                  }}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center cursor-pointer ${
                    config.stopOnAnyWin ? 'bg-emerald-500 justify-end' : 'bg-surface-container-high justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Start CTA */}
        <button
          type="button"
          onClick={() => {
            sound.playClick();
            onStartAutoplay(config);
          }}
          className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-sora text-[14px] font-extrabold shadow-[0_8px_22px_rgba(16,185,129,0.3)] active:scale-95 transition-all cursor-pointer"
        >
          INICIAR AUTOPLAY ({config.rounds} RODADAS)
        </button>
      </div>
    </div>
  );
};
