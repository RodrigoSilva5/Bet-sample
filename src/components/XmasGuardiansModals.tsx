import React from 'react';
import { formatBRL } from '../utils/provablyFair';
import {
  ANTE_BET_1_MULT,
  ANTE_BET_2_MULT,
  BUY_FREE_SPINS_MULT,
  BUY_SUPER_FREE_SPINS_MULT,
  XMAS_BASE_BETS_CENTS,
  XMAS_MAX_WIN_MULTIPLIER,
  XMAS_SYMBOLS,
} from '../games/xmas-guardians/mathEngine';
import {
  BonusPurchaseKind,
  MegawaysColumns,
  SpecialBetMode,
  XmasSymbolId,
} from '../games/xmas-guardians/types';
import {
  GuardiansTopScene,
  MegawaysRibbon,
  XMAS_ASSET_PATHS,
  XmasLogo,
  XmasSymbolArt,
} from '../games/xmas-guardians/XmasArtwork';

const INTRO_PREVIEW_COLS: MegawaysColumns = [
  [
    { uid: 'i0_0', symbol: 'WOLF', rowSpan: 1 },
    { uid: 'i0_1', symbol: 'ROCKET', rowSpan: 1 },
    { uid: 'i0_2', symbol: 'CRACKER', rowSpan: 1 },
    { uid: 'i0_3', symbol: 'SCATTER', rowSpan: 2 },
    { uid: 'i0_4', symbol: 'CANDY_CANE', rowSpan: 1 },
    { uid: 'i0_5', symbol: 'STAR', rowSpan: 1 },
    { uid: 'i0_6', symbol: 'WREATH', rowSpan: 1 },
  ],
  [
    { uid: 'i1_0', symbol: 'ELF', rowSpan: 2 },
    { uid: 'i1_1', symbol: 'STAR', rowSpan: 2 },
    { uid: 'i1_2', symbol: 'SCATTER', rowSpan: 2 },
  ],
  [
    { uid: 'i2_0', symbol: 'BAUBLE', rowSpan: 1 },
    { uid: 'i2_1', symbol: 'ROCKET', rowSpan: 1 },
    { uid: 'i2_2', symbol: 'SCATTER', rowSpan: 1 },
    { uid: 'i2_3', symbol: 'CANDY_CANE', rowSpan: 1 },
    { uid: 'i2_4', symbol: 'CRACKER', rowSpan: 1 },
    { uid: 'i2_5', symbol: 'WREATH', rowSpan: 1 },
    { uid: 'i2_6', symbol: 'ICE_GIRL', rowSpan: 1 },
  ],
  [
    { uid: 'i3_0', symbol: 'SUPER_SCATTER', rowSpan: 2 },
    { uid: 'i3_1', symbol: 'STAR', rowSpan: 1 },
    { uid: 'i3_2', symbol: 'BAUBLE', rowSpan: 2 },
  ],
  [
    { uid: 'i4_0', symbol: 'WOLF', rowSpan: 2 },
    { uid: 'i4_1', symbol: 'STAR', rowSpan: 1 },
    { uid: 'i4_2', symbol: 'SCATTER', rowSpan: 2 },
  ],
  [
    { uid: 'i5_0', symbol: 'STAR', rowSpan: 2 },
    { uid: 'i5_1', symbol: 'SCATTER', rowSpan: 2 },
    { uid: 'i5_2', symbol: 'ROCKET', rowSpan: 1 },
  ],
];

const PAYING_SYMBOL_ORDER: XmasSymbolId[] = [
  'SANTA',
  'ICE_GIRL',
  'ELF',
  'WOLF',
  'WREATH',
  'ROCKET',
  'BAUBLE',
  'STAR',
  'CANDY_CANE',
  'CRACKER',
];

const FairyLightsRim: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none absolute inset-[3px] rounded-[14px] border-[2px] border-dotted border-amber-200/80 shadow-[inset_0_0_18px_rgba(255,255,255,0.2)]"
  />
);

export const XmasSplashScreen: React.FC<{ progressPct: number }> = ({ progressPct }) => {
  return (
    <div className="w-full h-full bg-[#000000] flex flex-col items-center justify-between px-6 py-12 text-center select-none">
      <div className="pt-6">
        <XmasLogo size="lg" />
      </div>

      <div className="flex flex-col items-center gap-5 w-full max-w-[250px]">
        <div className="flex items-center gap-2 font-sora tracking-wider text-white">
          <span className="text-[22px] font-extrabold tracking-wide">89R</span>
          <span className="w-14 h-14 rounded-full border-[2.5px] border-[#f59e0b] flex items-center justify-center text-[13px] font-black text-white shadow-[0_0_20px_rgba(245,158,11,0.45)] relative">
            <span className="absolute -top-2.5 right-1 w-2 h-2 bg-[#f59e0b] rounded-full" />
            PLAY
          </span>
        </div>

        <div className="w-full h-[3px] rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#d97706] via-[#fbbf24] to-[#f59e0b] transition-all duration-150"
            style={{ width: `${Math.max(8, Math.min(100, progressPct))}%` }}
          />
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 text-[10.5px] font-space font-semibold tracking-wider text-white/85 uppercase">
        <span className="font-['Barlow_Condensed',sans-serif] text-[15px] font-black bg-gradient-to-b from-[#fef08a] to-[#d97706] bg-clip-text text-transparent">
          MEGAWAYS™
        </span>
        <span className="text-white/75">· LICENCIADO</span>
      </div>
    </div>
  );
};

export const XmasIntroScreen: React.FC<{
  dontShowNextTime: boolean;
  onToggleDontShow: () => void;
  onStart: () => void;
  onExit: () => void;
}> = ({ dontShowNextTime, onToggleDontShow, onStart, onExit }) => {
  return (
    <div className="relative w-full h-full flex flex-col justify-between overflow-hidden select-none bg-[#060b16]">
      {/* Full City Winter Street Backdrop */}
      <img
        src={XMAS_ASSET_PATHS.bgBaseStreet}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/25 via-transparent to-slate-950/60"
      />

      {/* Top Exit Button matching green X corner */}
      <button
        type="button"
        onClick={onExit}
        aria-label="Voltar ao lobby"
        className="absolute top-2.5 right-2.5 z-40 w-9 h-9 rounded-lg bg-slate-950/75 border border-lime-400/70 text-lime-400 hover:bg-slate-900 flex items-center justify-center shadow-lg cursor-pointer"
      >
        <span className="material-symbols-outlined text-[20px] font-bold">close</span>
      </button>

      {/* Top Guardians Intro Header (Ice Girl + Fox + Santa + Elf + Clean Xmas Logo) */}
      <div className="relative z-10 w-full shrink-0">
        <GuardiansTopScene variant="intro" />
      </div>

      {/* Megaways Ribbon + Preview Grid */}
      <div className="relative z-20 px-2 -mt-5 flex flex-col items-center shrink-0">
        <MegawaysRibbon count={3969} className="-mb-2 z-30" />

        <div className="relative w-full h-[258px] sm:h-[284px] rounded-xl border-[3px] border-[#facc15] bg-[#450a0a] p-[3px] shadow-[0_0_0_1.5px_#78350f,0_14px_34px_rgba(0,0,0,0.88)] overflow-visible">
          {/* Crimson 6-column Grid Backing Behind Symbols (z-0) */}
          <img
            src={XMAS_ASSET_PATHS.gridFrame}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-fill z-0 rounded-[9px]"
          />

          {/* Snowy Icicle Trim on Top Corners */}
          <img
            src={XMAS_ASSET_PATHS.icicleStrip}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute -top-2 left-0 w-[33%] h-4 object-cover object-left z-20"
          />
          <img
            src={XMAS_ASSET_PATHS.icicleStrip}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute -top-2 right-0 w-[33%] h-4 object-cover object-right z-20"
          />

          <div className="relative z-10 w-full h-full grid grid-cols-6 gap-[2.5px] overflow-hidden rounded-[6px]">
            {INTRO_PREVIEW_COLS.map((col, colIdx) => (
              <div key={colIdx} className="flex flex-col gap-[2.5px] h-full min-h-0 overflow-hidden">
                {col.map((cell) => {
                  const meta = XMAS_SYMBOLS[cell.symbol];
                  return (
                    <div
                      key={cell.uid}
                      style={{
                        flex: `${cell.rowSpan} 1 0%`,
                        background: meta.bgGradient,
                      }}
                      className="rounded-[3px] border border-amber-300/45 flex items-center justify-center overflow-hidden min-h-0"
                    >
                      <XmasSymbolArt
                        symbol={cell.symbol}
                        rowSpan={cell.rowSpan}
                        compact={col.length >= 6}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Clean frosted snow mound under reels */}
        <img
          src={XMAS_ASSET_PATHS.snowMound}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none w-[99%] h-8 object-contain -mt-2.5 z-20 drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)]"
        />

        {/* 3 Slide Dots */}
        <div className="flex items-center justify-center gap-2 mt-1.5">
          <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-b from-[#fef08a] to-[#d97706] border border-white/80 shadow" />
          <span className="w-3.5 h-3.5 rounded-full bg-slate-900/90 border border-amber-300/70" />
          <span className="w-3.5 h-3.5 rounded-full bg-slate-900/90 border border-amber-300/70" />
        </div>
      </div>

      {/* Snow Mound Headline + Spin Play Button + Footer Checkbox (No High Volatility Notice) */}
      <div className="relative z-20 flex-1 flex flex-col items-center justify-between pt-2 pb-4 px-4">
        <p
          className="font-['Barlow_Condensed',sans-serif] text-[22px] sm:text-[25px] font-black tracking-wide text-[#facc15] uppercase text-center leading-none"
          style={{
            textShadow: '0 2px 0 #78350f, 0 4px 12px rgba(0,0,0,0.95)',
          }}
        >
          GANHE ATÉ 10.000X A APOSTA
        </p>

        <button
          type="button"
          onClick={onStart}
          className="group relative w-[88px] h-[88px] rounded-full bg-slate-950/70 border-[3.5px] border-white shadow-[0_0_32px_rgba(255,255,255,0.4)] hover:scale-105 active:scale-95 transition-transform flex items-center justify-center cursor-pointer"
          aria-label="Começar a jogar"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-3 -left-2 text-white font-black text-[18px] rotate-[-35deg] drop-shadow"
          >
            ╲│╱
          </span>
          <img
            src={XMAS_ASSET_PATHS.uiSpinArrows}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-[74px] h-[74px] object-contain group-hover:rotate-90 transition-transform duration-300"
          />
        </button>

        <label className="inline-flex items-center gap-2 text-[12px] font-space font-bold text-white cursor-pointer py-1 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
          <input
            type="checkbox"
            checked={dontShowNextTime}
            onChange={onToggleDontShow}
            className="w-4 h-4 rounded accent-amber-400 cursor-pointer"
          />
          <span>Não mostrar na próxima vez</span>
        </label>
      </div>
    </div>
  );
};

export const XmasPaytableModal: React.FC<{
  isOpen: boolean;
  baseBetCents: number;
  onClose: () => void;
}> = ({ isOpen, baseBetCents, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3">
      <div className="fixed inset-0 bg-black/80 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[390px] max-h-[88vh] flex flex-col rounded-2xl border-[3px] border-amber-300 bg-gradient-to-b from-[#3b0764] via-[#1e1b4b] to-[#0f172a] shadow-[0_20px_55px_rgba(0,0,0,0.95)] overflow-hidden">
        <FairyLightsRim />

        {/* Header */}
        <div className="relative flex items-center justify-between px-4 py-3 border-b border-amber-300/30 bg-black/35 shrink-0">
          <div>
            <h3 className="font-['Barlow_Condensed',sans-serif] text-[21px] font-black tracking-wide text-amber-300 uppercase leading-none">
              TABELA DE PAGAMENTOS
            </h3>
            <p className="text-[11px] font-space text-sky-200/85 mt-0.5 tabular-nums">
              Valores para aposta base atual:{' '}
              <strong className="text-white">{formatBRL(baseBetCents)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar tabela de pagamentos"
            className="w-8 h-8 rounded-full bg-slate-900/90 border border-white/25 hover:border-amber-300 flex items-center justify-center cursor-pointer active:scale-95"
          >
            <img
              src={XMAS_ASSET_PATHS.uiClose}
              alt="Fechar"
              className="w-6 h-6 object-contain"
            />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
          {/* Paying Symbols Grid */}
          <div>
            <div className="text-[10.5px] font-space font-bold uppercase tracking-wider text-amber-200/90 mb-2">
              Símbolos Regulares (3 a 6 rolos consecutivos)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {PAYING_SYMBOL_ORDER.map((symId) => {
                const meta = XMAS_SYMBOLS[symId];
                const [p3, p4, p5, p6] = meta.pays;
                const rows: [string, number][] = [
                  ['6x', p6],
                  ['5x', p5],
                  ['4x', p4],
                  ['3x', p3],
                ];
                return (
                  <div
                    key={symId}
                    className="rounded-xl bg-slate-950/70 border border-white/12 p-2 flex items-center gap-2"
                  >
                    <div
                      className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-amber-300/40"
                      style={{ background: meta.bgGradient }}
                    >
                      <XmasSymbolArt symbol={symId} rowSpan={1} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-['Barlow_Condensed',sans-serif] text-[13px] font-black text-white uppercase leading-tight truncate mb-1">
                        {meta.namePt}
                      </div>
                      <div className="space-y-0.5">
                        {rows.map(([lbl, mult]) => (
                          <div
                            key={lbl}
                            className="flex items-center justify-between text-[10px] font-space leading-none tabular-nums"
                          >
                            <span className="text-amber-300 font-bold">{lbl}</span>
                            <span className="text-white font-semibold">
                              {formatBRL(Math.max(1, Math.round(baseBetCents * mult)))}
                              <span className="text-white/50 ml-1">({mult}x)</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Special Symbols */}
          <div className="space-y-2">
            <div className="text-[10.5px] font-space font-bold uppercase tracking-wider text-amber-200/90">
              Símbolos Especiais e Bônus
            </div>

            <div className="rounded-xl bg-amber-950/40 border border-amber-300/40 p-2.5 flex items-center gap-2.5">
              <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-amber-300/60">
                <XmasSymbolArt symbol="WILD" wildMult={3} rowSpan={1} />
              </div>
              <div className="text-[11px] font-space text-white/90 leading-snug">
                <div className="font-['Barlow_Condensed',sans-serif] text-[14px] font-black text-amber-300 uppercase">
                  PRESENTE WILD (MULTIPLICADOR)
                </div>
                Substitui todos os símbolos regulares nos rolos 2 a 6 e pode trazer multiplicadores de{' '}
                <strong className="text-amber-200">2x, 3x ou 5x</strong>.
              </div>
            </div>

            <div className="rounded-xl bg-purple-950/45 border border-fuchsia-400/40 p-2.5 flex items-center gap-2.5">
              <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-fuchsia-300/60">
                <XmasSymbolArt symbol="SCATTER" rowSpan={1} />
              </div>
              <div className="text-[11px] font-space text-white/90 leading-snug">
                <div className="font-['Barlow_Condensed',sans-serif] text-[14px] font-black text-fuchsia-300 uppercase">
                  BONECO SCATTER (RODADAS GRÁTIS)
                </div>
                <strong className="text-white">4, 5 ou 6 Scatters</strong> ativam{' '}
                <strong className="text-amber-200">10, 12 ou 14 Rodadas Grátis</strong>. Cada vitória em cascata aumenta o multiplicador total em{' '}
                <strong className="text-amber-200">+1x</strong>.
              </div>
            </div>

            <div className="rounded-xl bg-emerald-950/45 border border-emerald-400/40 p-2.5 flex items-center gap-2.5">
              <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-emerald-300/60">
                <XmasSymbolArt symbol="SUPER_SCATTER" rowSpan={1} />
              </div>
              <div className="text-[11px] font-space text-white/90 leading-snug">
                <div className="font-['Barlow_Condensed',sans-serif] text-[14px] font-black text-emerald-300 uppercase">
                  SUPER SCATTER (SUPER RODADAS)
                </div>
                Ao aparecer junto com Scatters ativadores, libera as{' '}
                <strong className="text-amber-200">Super Rodadas Grátis</strong> começando em{' '}
                <strong className="text-amber-200">5x</strong> e subindo{' '}
                <strong className="text-amber-200">+2x</strong> por cascata!
              </div>
            </div>
          </div>

          {/* Megaways & Max Win Summary */}
          <div className="rounded-xl bg-slate-950/80 border border-white/12 p-3 text-[11px] font-space text-white/85 leading-relaxed space-y-1">
            <div>
              • <strong className="text-amber-300">Megaways™:</strong> Até{' '}
              <strong>117.649 formas de ganhar</strong> pagando em rolos adjacentes da esquerda para a direita.
            </div>
            <div>
              • <strong className="text-amber-300">Cascatas:</strong> Símbolos vencedores somem e novos caem no mesmo giro multiplicando o prêmio.
            </div>
            <div>
              • <strong className="text-amber-300">Ganho Máximo:</strong>{' '}
              {XMAS_MAX_WIN_MULTIPLIER.toLocaleString('pt-BR')}x a aposta base ({formatBRL(baseBetCents * XMAS_MAX_WIN_MULTIPLIER)}).
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BuyFeatureModal: React.FC<{
  isOpen: boolean;
  baseBetCents: number;
  balanceCents: number;
  onChangeBaseBet: (nextCents: number) => void;
  onBuy: (kind: BonusPurchaseKind) => void;
  onClose: () => void;
}> = ({ isOpen, baseBetCents, balanceCents, onChangeBaseBet, onBuy, onClose }) => {
  if (!isOpen) return null;

  const idx = XMAS_BASE_BETS_CENTS.indexOf(
    baseBetCents as (typeof XMAS_BASE_BETS_CENTS)[number]
  );
  const currentIdx = idx >= 0 ? idx : 0;
  const canDec = currentIdx > 0;
  const canInc = currentIdx < XMAS_BASE_BETS_CENTS.length - 1;

  const freeSpinsPrice = baseBetCents * BUY_FREE_SPINS_MULT;
  const superPrice = baseBetCents * BUY_SUPER_FREE_SPINS_MULT;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[356px] px-5 pt-7 pb-6 shadow-[0_20px_50px_rgba(0,0,0,0.9)]">
        <img
          src={XMAS_ASSET_PATHS.modalBuyBg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-fill drop-shadow-[0_14px_34px_rgba(0,0,0,0.9)]"
        />

        <div className="relative z-10 flex items-center justify-center mb-3">
          <h3 className="font-['Barlow_Condensed',sans-serif] text-[22px] font-black tracking-wide text-white uppercase drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
            COMPRAR BÔNUS
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute right-0 w-8 h-8 rounded-md bg-gradient-to-b from-[#ef4444] to-[#991b1b] border-2 border-amber-300 text-white flex items-center justify-center cursor-pointer active:scale-95 shadow"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="relative z-10 flex flex-col gap-3">
          {/* Option 1: Candy-cane frame */}
          <div
            className="p-[5px] rounded-xl shadow-lg"
            style={{
              background:
                'repeating-linear-gradient(135deg, #ffffff 0px, #ffffff 7px, #dc2626 7px, #dc2626 14px)',
            }}
          >
            <button
              type="button"
              onClick={() => onBuy('free_spins')}
              className="w-full rounded-[9px] border border-white/60 bg-gradient-to-b from-[#d946ef] via-[#a21caf] to-[#86198f] p-3 text-center hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
            >
              <div className="font-['Barlow_Condensed',sans-serif] text-[18px] font-black text-white uppercase tracking-wide drop-shadow">
                RODADAS GRÁTIS
              </div>
              <div
                className="font-['Barlow_Condensed',sans-serif] text-[31px] font-black text-[#fef08a] leading-tight tabular-nums"
                style={{ textShadow: '0 2px 0 #78350f, 0 4px 10px rgba(0,0,0,0.75)' }}
              >
                {formatBRL(freeSpinsPrice)}
              </div>
              <div className="font-space text-[10px] font-bold text-white/95 uppercase mt-0.5 leading-snug">
                120X APOSTA BASE · MULTIPLICADOR PROGRESSIVO (+1X)
              </div>
              {balanceCents < freeSpinsPrice && (
                <div className="mt-1 text-[10px] font-space font-bold text-amber-200">
                  Toque para completar saldo e liberar
                </div>
              )}
            </button>
          </div>

          {/* Option 2: Golden candy frame */}
          <div
            className="p-[5px] rounded-xl shadow-lg"
            style={{
              background:
                'repeating-linear-gradient(135deg, #fef08a 0px, #fef08a 7px, #d97706 7px, #d97706 14px)',
            }}
          >
            <button
              type="button"
              onClick={() => onBuy('super_free_spins')}
              className="w-full rounded-[9px] border border-amber-200/70 bg-gradient-to-b from-[#f0abfc] via-[#d946ef] to-[#a21caf] p-3 text-center hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
            >
              <div className="font-['Barlow_Condensed',sans-serif] text-[18px] font-black text-white uppercase tracking-wide drop-shadow">
                SUPER RODADAS GRÁTIS
              </div>
              <div
                className="font-['Barlow_Condensed',sans-serif] text-[31px] font-black text-[#fef08a] leading-tight tabular-nums"
                style={{ textShadow: '0 2px 0 #78350f, 0 4px 10px rgba(0,0,0,0.75)' }}
              >
                {formatBRL(superPrice)}
              </div>
              <div className="font-space text-[10px] font-bold text-white/95 uppercase mt-0.5 leading-snug">
                400X APOSTA BASE · INICIA EM 5X E SOBE +2X POR QUEDA
              </div>
            </button>
          </div>
        </div>

        {/* Base Bet Adjuster */}
        <div className="relative z-10 mt-3.5 flex flex-col items-center gap-1.5">
          <span className="font-['Barlow_Condensed',sans-serif] text-[14px] font-black tracking-wider text-white uppercase drop-shadow">
            APOSTA BASE
          </span>
          <div className="flex items-center justify-between w-full gap-3">
            <button
              type="button"
              disabled={!canDec}
              onClick={() => canDec && onChangeBaseBet(XMAS_BASE_BETS_CENTS[currentIdx - 1])}
              className="w-12 h-12 rounded-full bg-gradient-to-b from-[#f87171] via-[#dc2626] to-[#7f1d1d] border-[2.5px] border-amber-300 text-white font-black text-[24px] shadow-md disabled:opacity-40 cursor-pointer flex items-center justify-center"
            >
              −
            </button>
            <div className="flex-1 h-12 rounded-xl bg-[#450a0a] border-2 border-amber-300 flex items-center justify-center font-['Barlow_Condensed',sans-serif] text-[25px] font-black text-[#fef08a] tabular-nums shadow-inner">
              {formatBRL(baseBetCents)}
            </div>
            <button
              type="button"
              disabled={!canInc}
              onClick={() => canInc && onChangeBaseBet(XMAS_BASE_BETS_CENTS[currentIdx + 1])}
              className="w-12 h-12 rounded-full bg-gradient-to-b from-[#f87171] via-[#dc2626] to-[#7f1d1d] border-[2.5px] border-amber-300 text-white font-black text-[24px] shadow-md disabled:opacity-40 cursor-pointer flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SpecialBetsModal: React.FC<{
  isOpen: boolean;
  baseBetCents: number;
  activeMode: SpecialBetMode;
  onChangeBaseBet: (nextCents: number) => void;
  onSelectMode: (mode: SpecialBetMode) => void;
  onClose: () => void;
}> = ({ isOpen, baseBetCents, activeMode, onChangeBaseBet, onSelectMode, onClose }) => {
  if (!isOpen) return null;

  const idx = XMAS_BASE_BETS_CENTS.indexOf(
    baseBetCents as (typeof XMAS_BASE_BETS_CENTS)[number]
  );
  const currentIdx = idx >= 0 ? idx : 0;
  const canDec = currentIdx > 0;
  const canInc = currentIdx < XMAS_BASE_BETS_CENTS.length - 1;

  const ante1Cost = baseBetCents * ANTE_BET_1_MULT;
  const ante2Cost = baseBetCents * ANTE_BET_2_MULT;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/75 backdrop-blur-xs" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[356px] px-5 pt-7 pb-6 shadow-[0_20px_50px_rgba(0,0,0,0.9)]">
        <img
          src={XMAS_ASSET_PATHS.modalSpecialBg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-fill drop-shadow-[0_14px_34px_rgba(0,0,0,0.9)]"
        />

        <div className="relative z-10 flex items-center justify-center mb-3">
          <h3 className="font-['Barlow_Condensed',sans-serif] text-[22px] font-black tracking-wide text-white uppercase drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
            APOSTAS ESPECIAIS
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute right-0 w-8 h-8 rounded-md bg-gradient-to-b from-[#ef4444] to-[#991b1b] border-2 border-amber-300 text-white flex items-center justify-center cursor-pointer active:scale-95 shadow"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <div className="relative z-10 flex flex-col gap-3">
          {/* Ante Bet 1 */}
          <div
            className="p-[5px] rounded-xl shadow-lg"
            style={{
              background:
                'repeating-linear-gradient(135deg, #ffffff 0px, #ffffff 7px, #dc2626 7px, #dc2626 14px)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                onSelectMode(activeMode === 'ante1' ? 'normal' : 'ante1');
                onClose();
              }}
              className={`w-full rounded-[9px] border p-3 text-center transition-all cursor-pointer active:scale-[0.98] ${
                activeMode === 'ante1'
                  ? 'border-emerald-300 bg-gradient-to-b from-[#f43f5e] to-[#9f1239] ring-2 ring-emerald-300/70'
                  : 'border-white/60 bg-gradient-to-b from-[#e11d48] to-[#9f1239]'
              }`}
            >
              <div className="font-['Barlow_Condensed',sans-serif] text-[18px] font-black text-white uppercase drop-shadow">
                ANTE BET 1 {activeMode === 'ante1' ? '· ATIVO' : ''}
              </div>
              <div
                className="font-['Barlow_Condensed',sans-serif] text-[31px] font-black text-[#fef08a] leading-tight tabular-nums"
                style={{ textShadow: '0 2px 0 #78350f, 0 4px 10px rgba(0,0,0,0.75)' }}
              >
                {formatBRL(ante1Cost)}
              </div>
              <div className="font-space text-[10px] font-bold text-white/95 uppercase mt-0.5 leading-snug">
                3X APOSTA BASE · MAIOR FREQUÊNCIA DE RODADAS GRÁTIS
              </div>
            </button>
          </div>

          {/* Ante Bet 2 */}
          <div
            className="p-[5px] rounded-xl shadow-lg"
            style={{
              background:
                'repeating-linear-gradient(135deg, #fef08a 0px, #fef08a 7px, #d97706 7px, #d97706 14px)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                onSelectMode(activeMode === 'ante2' ? 'normal' : 'ante2');
                onClose();
              }}
              className={`w-full rounded-[9px] border p-3 text-center transition-all cursor-pointer active:scale-[0.98] ${
                activeMode === 'ante2'
                  ? 'border-emerald-300 bg-gradient-to-b from-[#f472b6] to-[#be185d] ring-2 ring-emerald-300/70'
                  : 'border-amber-200/70 bg-gradient-to-b from-[#f472b6] via-[#db2777] to-[#9d174d]'
              }`}
            >
              <div className="font-['Barlow_Condensed',sans-serif] text-[18px] font-black text-white uppercase drop-shadow">
                ANTE BET 2 {activeMode === 'ante2' ? '· ATIVO' : ''}
              </div>
              <div
                className="font-['Barlow_Condensed',sans-serif] text-[31px] font-black text-[#fef08a] leading-tight tabular-nums"
                style={{ textShadow: '0 2px 0 #78350f, 0 4px 10px rgba(0,0,0,0.75)' }}
              >
                {formatBRL(ante2Cost)}
              </div>
              <div className="font-space text-[10px] font-bold text-white/95 uppercase mt-0.5 leading-snug">
                7X APOSTA BASE · ATIVA SOMENTE SUPER RODADAS GRÁTIS
              </div>
            </button>
          </div>
        </div>

        {activeMode !== 'normal' && (
          <button
            type="button"
            onClick={() => {
              onSelectMode('normal');
              onClose();
            }}
            className="relative z-10 w-full mt-2.5 h-9 rounded-xl bg-black/45 border border-amber-200/40 text-white font-space text-[11.5px] font-bold cursor-pointer hover:bg-black/60"
          >
            Voltar para Aposta Normal ({formatBRL(baseBetCents)})
          </button>
        )}

        {/* Base Bet Adjuster */}
        <div className="relative z-10 mt-3.5 flex flex-col items-center gap-1.5">
          <span className="font-['Barlow_Condensed',sans-serif] text-[14px] font-black tracking-wider text-white uppercase drop-shadow">
            APOSTA BASE
          </span>
          <div className="flex items-center justify-between w-full gap-3">
            <button
              type="button"
              disabled={!canDec}
              onClick={() => canDec && onChangeBaseBet(XMAS_BASE_BETS_CENTS[currentIdx - 1])}
              className="w-12 h-12 rounded-full bg-gradient-to-b from-[#f87171] via-[#dc2626] to-[#7f1d1d] border-[2.5px] border-amber-300 text-white font-black text-[24px] shadow-md disabled:opacity-40 cursor-pointer flex items-center justify-center"
            >
              −
            </button>
            <div className="flex-1 h-12 rounded-xl bg-[#450a0a] border-2 border-amber-300 flex items-center justify-center font-['Barlow_Condensed',sans-serif] text-[25px] font-black text-[#fef08a] tabular-nums shadow-inner">
              {formatBRL(baseBetCents)}
            </div>
            <button
              type="button"
              disabled={!canInc}
              onClick={() => canInc && onChangeBaseBet(XMAS_BASE_BETS_CENTS[currentIdx + 1])}
              className="w-12 h-12 rounded-full bg-gradient-to-b from-[#f87171] via-[#dc2626] to-[#7f1d1d] border-[2.5px] border-amber-300 text-white font-black text-[24px] shadow-md disabled:opacity-40 cursor-pointer flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BonusBannerOverlay: React.FC<{
  mode: 'intro' | 'summary' | null;
  isSuper: boolean;
  spinsAwarded: number;
  totalBonusWinCents: number;
  onContinue: () => void;
}> = ({ mode, isSuper, spinsAwarded, totalBonusWinCents, onContinue }) => {
  if (!mode) return null;

  const winGraphic =
    totalBonusWinCents >= 15000
      ? XMAS_ASSET_PATHS.winSensational
      : totalBonusWinCents >= 5000
        ? XMAS_ASSET_PATHS.winSuperb
        : totalBonusWinCents > 0
          ? XMAS_ASSET_PATHS.winMega
          : XMAS_ASSET_PATHS.winNice;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/80 backdrop-blur-xs" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-[348px] px-5 pt-8 pb-7 text-center flex flex-col items-center gap-3">
        <img
          src={XMAS_ASSET_PATHS.modalBuyBg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-fill drop-shadow-[0_0_50px_rgba(250,204,21,0.45)]"
        />

        {mode === 'intro' ? (
          <>
            <img
              src={XMAS_ASSET_PATHS.christmasTree}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="relative z-10 w-14 h-16 object-contain drop-shadow-[0_4px_12px_rgba(250,204,21,0.45)]"
            />
            <span className="relative z-10 font-['Barlow_Condensed',sans-serif] text-[27px] font-black text-amber-300 uppercase leading-none drop-shadow">
              {isSuper ? 'SUPER RODADAS GRÁTIS!' : 'RODADAS GRÁTIS!'}
            </span>
            <p className="relative z-10 font-sora text-[15px] font-bold text-white">
              Você ganhou{' '}
              <strong className="text-amber-300 tabular-nums">{spinsAwarded}</strong> rodadas grátis!
            </p>
            <img
              src={XMAS_ASSET_PATHS.goldDivider}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="relative z-10 w-48 h-auto object-contain opacity-90"
            />
            <p className="relative z-10 font-space text-[12px] text-white/95">
              {isSuper
                ? 'Multiplicador inicial 5x e aumenta +2x a cada combinação em cascata!'
                : 'O multiplicador total aumenta +1x a cada combinação em cascata!'}
            </p>
            <button
              type="button"
              onClick={onContinue}
              className="relative z-10 mt-1 w-full h-12 rounded-xl bg-gradient-to-b from-[#fef08a] to-[#f59e0b] text-slate-950 font-sora text-[14px] font-extrabold shadow-lg active:scale-95 transition-transform cursor-pointer"
            >
              Começar Rodadas
            </button>
          </>
        ) : (
          <>
            <img
              src={winGraphic}
              alt="Vitória"
              referrerPolicy="no-referrer"
              className="relative z-10 w-[82%] max-w-[230px] h-auto object-contain drop-shadow-[0_4px_14px_rgba(250,204,21,0.55)]"
            />
            <span className="relative z-10 font-space text-[11.5px] font-bold uppercase tracking-wider text-white/95">
              {isSuper ? 'Ganho Total · Super Rodadas' : 'Ganho Total · Rodadas Grátis'}
            </span>
            <img
              src={XMAS_ASSET_PATHS.coinsCluster}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="relative z-10 w-36 h-20 object-contain -my-1 drop-shadow"
            />
            <div className="relative z-10 w-full py-2.5 rounded-xl bg-[#090d1a]/85 border-2 border-amber-300 font-['Barlow_Condensed',sans-serif] text-[36px] font-black text-amber-300 tabular-nums shadow-inner">
              {formatBRL(totalBonusWinCents)}
            </div>
            <button
              type="button"
              onClick={onContinue}
              className="relative z-10 mt-1 w-full h-12 rounded-xl bg-gradient-to-b from-[#fef08a] to-[#f59e0b] text-slate-950 font-sora text-[14px] font-extrabold shadow-lg active:scale-95 transition-transform cursor-pointer"
            >
              Continuar Jogando
            </button>
          </>
        )}
      </div>
    </div>
  );
};
