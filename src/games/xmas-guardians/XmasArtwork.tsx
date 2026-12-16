import React, { useState } from 'react';
import { XmasSymbolId } from './types';

export const XMAS_ASSET_PATHS = {
  // Street backdrops (Base, Frozen Ice Free Spins, Portals Super Free Spins, Coins Summary)
  bgBaseStreet: '/assets/aistudio/2860b1fdca61af442856d381874d1312_089e4cf8.jpg',
  bgBonusIce: '/assets/aistudio/main_resources055_01_676ba03e.jpg',
  bgBonusPortals: '/assets/aistudio/00afd0d938eef2f46a46cd6d4cea2b6e_c7f06828.jpg',
  bgBonusCoins: '/assets/aistudio/main_resources056_01_af23a301.jpg',
  bgDesktopAurora: '/assets/aistudio/55ce1303708f3784989d5a3cc7a50f65_d0f9ed71.jpg',
  sparkleSheet: '/assets/aistudio/027096a14dc614047b872203bd38a989_0b66f2e3.png',

  // Extracted clean transparent atlas sprites
  logo: '/assets/xmas-guardians/xmas_logo.png',
  gridFrame: '/assets/xmas-guardians/grid_frame.png',
  snowMound: '/assets/xmas-guardians/snow_mound.png',
  guardiansMainHeader: '/assets/xmas-guardians/guardians_header.jpg',
  guardiansIntroHeader: '/assets/xmas-guardians/guardians_intro_header.jpg',
  totalMultChest: '/assets/xmas-guardians/total_mult_chest.jpg',
  megawaysRibbon: '/assets/xmas-guardians/megaways_ribbon.png',
  garlandBells: '/assets/xmas-guardians/garland_bells.jpg',
  icicleStrip: '/assets/xmas-guardians/icicle_strip.png',
  christmasTree: '/assets/xmas-guardians/christmas_tree.png',

  // Festive banners & modal backgrounds from atlases
  bannerBuyPanel: '/assets/xmas-guardians/banner_buy_panel.png',
  bannerSpecialPanel: '/assets/xmas-guardians/banner_special_panel.png',
  modalBuyBg: '/assets/xmas-guardians/modal_buy_bg.png',
  modalSpecialBg: '/assets/xmas-guardians/modal_special_bg.png',
  cardBuy1: '/assets/xmas-guardians/card_buy_1.png',
  cardBuy2: '/assets/xmas-guardians/card_buy_2.png',
  cardSpecial1: '/assets/xmas-guardians/card_special_1.png',
  cardSpecial2: '/assets/xmas-guardians/card_special_2.png',

  // GUI icons
  uiInfo: '/assets/xmas-guardians/ui_info.png',
  uiMinus: '/assets/xmas-guardians/ui_minus.png',
  uiPlus: '/assets/xmas-guardians/ui_plus.png',
  uiClose: '/assets/xmas-guardians/ui_close.png',
  uiSoundOn: '/assets/xmas-guardians/ui_sound_on.png',
  uiSoundOff: '/assets/xmas-guardians/ui_sound_off.png',
  uiSpinArrows: '/assets/xmas-guardians/ui_spin_arrows.png',

  // Win celebrations & coins
  winNice: '/assets/xmas-guardians/win_nice.png',
  winMega: '/assets/xmas-guardians/win_mega.png',
  winSuperb: '/assets/xmas-guardians/win_superb.png',
  winSensational: '/assets/xmas-guardians/win_sensational.png',
  coinsCluster: '/assets/xmas-guardians/coins_cluster.png',
  goldCoinsPile: '/assets/xmas-guardians/gold_coins_pile.png',
  goldDivider: '/assets/xmas-guardians/gold_divider.png',
} as const;

const SYMBOL_IMG_MAP: Record<XmasSymbolId, { square: string; tall: string }> = {
  SANTA: {
    square: '/assets/xmas-guardians/sym_santa.png',
    tall: '/assets/xmas-guardians/sym_santa_tall.png',
  },
  ICE_GIRL: {
    square: '/assets/xmas-guardians/sym_ice_girl.png',
    tall: '/assets/xmas-guardians/sym_ice_girl_tall.png',
  },
  ELF: {
    square: '/assets/xmas-guardians/sym_elf.png',
    tall: '/assets/xmas-guardians/sym_elf_tall.png',
  },
  WOLF: {
    square: '/assets/xmas-guardians/sym_wolf.png',
    tall: '/assets/xmas-guardians/sym_wolf_tall.png',
  },
  WREATH: {
    square: '/assets/xmas-guardians/sym_wreath.png',
    tall: '/assets/xmas-guardians/sym_wreath_tall.png',
  },
  ROCKET: {
    square: '/assets/xmas-guardians/sym_rocket.png',
    tall: '/assets/xmas-guardians/sym_rocket_tall.png',
  },
  BAUBLE: {
    square: '/assets/xmas-guardians/sym_bauble.png',
    tall: '/assets/xmas-guardians/sym_bauble_tall.png',
  },
  STAR: {
    square: '/assets/xmas-guardians/sym_star.png',
    tall: '/assets/xmas-guardians/sym_star_tall.png',
  },
  CANDY_CANE: {
    square: '/assets/xmas-guardians/sym_candy_cane.png',
    tall: '/assets/xmas-guardians/sym_candy_cane_tall.png',
  },
  CRACKER: {
    square: '/assets/xmas-guardians/sym_cracker.png',
    tall: '/assets/xmas-guardians/sym_cracker_tall.png',
  },
  WILD: {
    square: '/assets/xmas-guardians/sym_wild.png',
    tall: '/assets/xmas-guardians/sym_wild_tall.png',
  },
  SCATTER: {
    square: '/assets/xmas-guardians/sym_scatter.png',
    tall: '/assets/xmas-guardians/sym_scatter_tall.png',
  },
  SUPER_SCATTER: {
    square: '/assets/xmas-guardians/sym_super_scatter.png',
    tall: '/assets/xmas-guardians/sym_super_scatter_tall.png',
  },
};

const SYMBOL_SHORT_LABEL: Record<XmasSymbolId, string> = {
  SANTA: 'NOEL',
  ICE_GIRL: 'GELO',
  ELF: 'ELFO',
  WOLF: 'LOBO',
  WREATH: 'GUIRLANDA',
  ROCKET: 'FOGUETE',
  BAUBLE: 'BOLA',
  STAR: 'ESTRELA',
  CANDY_CANE: 'BENGALA',
  CRACKER: 'BOMBINHA',
  WILD: 'WILD',
  SCATTER: 'SCATTER',
  SUPER_SCATTER: 'SUPER',
};

export const XmasLogo: React.FC<{ size?: 'sm' | 'md' | 'lg'; className?: string }> = ({
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const widthClass =
    size === 'lg'
      ? 'w-[228px] sm:w-[258px]'
      : size === 'sm'
        ? 'w-[126px] sm:w-[142px]'
        : 'w-[176px] sm:w-[196px]';

  if (imgFailed) {
    return (
      <div className={`inline-flex flex-col items-center select-none ${className}`}>
        <span className="font-['Barlow_Condensed',sans-serif] text-[26px] font-black leading-none text-amber-300 drop-shadow">
          Xmas
        </span>
        <span className="font-['Barlow_Condensed',sans-serif] text-[22px] font-black leading-none text-sky-300 drop-shadow">
          GUARDIANS
        </span>
        <span className="font-['Barlow_Condensed',sans-serif] text-[12px] font-black tracking-widest text-amber-200">
          MEGAWAYS™
        </span>
      </div>
    );
  }

  return (
    <img
      src={XMAS_ASSET_PATHS.logo}
      alt="Xmas Guardians Megaways"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${widthClass} h-auto object-contain select-none pointer-events-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.85)] ${className}`}
    />
  );
};

export const TotalMultiplierChest: React.FC<{
  multiplier: number;
  isActive: boolean;
}> = ({ multiplier, isActive }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="flex flex-col items-center select-none pointer-events-none">
      <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-amber-300/75 shadow-[0_4px_14px_rgba(0,0,0,0.85)] bg-[#231206]">
        {!imgFailed ? (
          <img
            src={XMAS_ASSET_PATHS.totalMultChest}
            alt="Multiplicador Total"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover scale-110"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-b from-amber-400 to-amber-700 text-slate-950 font-black text-xs">
            {multiplier}x
          </div>
        )}
        {isActive && (
          <span className="absolute bottom-0.5 right-0.5 px-1.5 py-0.5 rounded bg-[#be123c] border border-amber-300 text-[10px] font-extrabold text-white tabular-nums shadow-md leading-none">
            {multiplier}x
          </span>
        )}
      </div>
      <span className="mt-0.5 px-1.5 py-[1px] rounded bg-slate-950/90 border border-amber-400/50 font-['Barlow_Condensed',sans-serif] text-[9px] font-black uppercase tracking-wider text-amber-200 leading-[1.05] text-center shadow">
        MULTIPLICADOR
        <br />
        TOTAL {isActive ? `(${multiplier}X)` : ''}
      </span>
    </div>
  );
};

export const GuardiansTopScene: React.FC<{
  variant?: 'main' | 'intro';
  bonusActive?: boolean;
  bonusMultiplier?: number;
}> = ({ variant = 'main', bonusActive = false, bonusMultiplier = 1 }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src =
    variant === 'intro'
      ? XMAS_ASSET_PATHS.guardiansIntroHeader
      : XMAS_ASSET_PATHS.guardiansMainHeader;

  return (
    <div className="relative w-full aspect-[720/226] overflow-hidden select-none pointer-events-none bg-[#0b132b]">
      {!imgFailed ? (
        <img
          src={src}
          alt="Guardiões de Natal"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-b from-cyan-800/60 to-slate-950" />
      )}

      {/* Subtle top scrim so floating HUD controls remain readable */}
      <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-slate-950/75 to-transparent" />

      {/* Portuguese localized plaque replacing baked English "TOTAL MULTIPLIER" text on main stage */}
      {variant === 'main' && (
        <div className="absolute left-[2.2%] bottom-[4%] w-[20.5%] flex flex-col items-center">
          <div className="w-full px-1 py-[2px] rounded-md bg-[#090d1a]/95 border border-amber-300/70 shadow-[0_2px_8px_rgba(0,0,0,0.9)] text-center">
            <span className="block font-['Barlow_Condensed',sans-serif] text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-tight text-amber-200 leading-[0.95]">
              MULTIPLICADOR
              <br />
              TOTAL{bonusActive ? ` · ${bonusMultiplier}X` : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export const MegawaysRibbon: React.FC<{
  count: number;
  className?: string;
}> = ({ count, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`relative inline-flex items-center justify-center select-none ${className}`}>
      {!imgFailed ? (
        <div className="relative w-[248px] sm:w-[274px] flex items-center justify-center">
          <img
            src={XMAS_ASSET_PATHS.megawaysRibbon}
            alt="Megaways"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]"
          />
          <span
            className="absolute inset-0 flex items-center justify-center font-['Barlow_Condensed',sans-serif] text-[17px] sm:text-[19px] font-black tracking-wider text-[#fef08a] tabular-nums pb-[1px]"
            style={{
              textShadow: '0 2px 4px rgba(0,0,0,0.95), 0 0 8px rgba(245,158,11,0.45)',
            }}
          >
            {count.toLocaleString('pt-BR')} MEGAWAYS™
          </span>
        </div>
      ) : (
        <div className="px-4 py-0.5 rounded-t-xl bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#7f1d1d] border-2 border-b-0 border-amber-400">
          <span className="font-['Barlow_Condensed',sans-serif] text-[17px] font-black tracking-wider text-amber-200 tabular-nums">
            {count.toLocaleString('pt-BR')} MEGAWAYS™
          </span>
        </div>
      )}
    </div>
  );
};

export const XmasSymbolArt: React.FC<{
  symbol: XmasSymbolId;
  wildMult?: number;
  rowSpan?: 1 | 2;
  compact?: boolean;
}> = ({ symbol, wildMult, rowSpan = 1 }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src =
    rowSpan === 2 ? SYMBOL_IMG_MAP[symbol].tall : SYMBOL_IMG_MAP[symbol].square;

  const isScatterSymbol = symbol === 'SCATTER' || symbol === 'SUPER_SCATTER';
  const fitClass = isScatterSymbol ? 'object-contain' : 'object-fill';

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden">
      {!imgFailed ? (
        <img
          src={src}
          alt={SYMBOL_SHORT_LABEL[symbol]}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full ${fitClass} select-none pointer-events-none`}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center p-1 text-center">
          <span className="font-['Barlow_Condensed',sans-serif] text-[12px] font-black text-amber-200">
            {SYMBOL_SHORT_LABEL[symbol]}
          </span>
        </div>
      )}

      {symbol === 'WILD' && wildMult && wildMult > 1 && (
        <span className="absolute top-1 right-1 px-1.5 py-0.5 rounded-md bg-[#7f1d1d]/95 border border-amber-300 text-[10px] font-black text-amber-200 tabular-nums shadow-md leading-none">
          {wildMult}x
        </span>
      )}
    </div>
  );
};

export const SnowfallOverlay: React.FC = () => {
  const flakes = [
    { left: '8%', delay: '0s', dur: '7s', size: 3 },
    { left: '21%', delay: '1.6s', dur: '9s', size: 4 },
    { left: '34%', delay: '0.7s', dur: '6.5s', size: 2.5 },
    { left: '49%', delay: '2.4s', dur: '8.2s', size: 3.5 },
    { left: '63%', delay: '1.1s', dur: '7.4s', size: 3 },
    { left: '77%', delay: '3.1s', dur: '9.5s', size: 4 },
    { left: '90%', delay: '0.4s', dur: '6.8s', size: 2.5 },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-20" aria-hidden="true">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="absolute -top-3 rounded-full bg-white/75 blur-[0.4px] animate-bounce"
          style={{
            left: f.left,
            width: `${f.size}px`,
            height: `${f.size}px`,
            opacity: 0.45,
            animationDuration: f.dur,
            animationDelay: f.delay,
          }}
        />
      ))}
    </div>
  );
};
