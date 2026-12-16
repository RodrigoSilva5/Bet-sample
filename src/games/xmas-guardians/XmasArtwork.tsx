import React, { useState } from 'react';
import { XmasSymbolId } from './types';

export const XMAS_ASSET_PATHS = {
  // Street backdrops (Base, Frozen Ice Free Spins, Portals Super Free Spins, Coins Summary)
  bgBaseStreet: '/assets/xmas-opt/bg_base_street.webp',
  bgBonusIce: '/assets/xmas-opt/bg_bonus_ice.webp',
  bgBonusPortals: '/assets/xmas-opt/bg_bonus_portals.webp',
  bgBonusCoins: '/assets/xmas-opt/bg_bonus_coins.webp',
  bgDesktopAurora: '/assets/xmas-opt/bg_desktop_aurora.webp',
  sparkleSheet: '/assets/xmas-opt/sparkle_sheet.webp',

  // Extracted clean transparent atlas sprites (WebP-optimized)
  logo: '/assets/xmas-opt/xmas_logo.webp',
  gridFrame: '/assets/xmas-opt/grid_frame.webp',
  snowMound: '/assets/xmas-opt/snow_mound.webp',
  guardiansMainHeader: '/assets/xmas-opt/guardians_header.webp',
  guardiansIntroHeader: '/assets/xmas-opt/guardians_intro_header.webp',
  totalMultChest: '/assets/xmas-opt/total_mult_chest.webp',
  megawaysRibbon: '/assets/xmas-opt/megaways_ribbon.webp',
  garlandBells: '/assets/xmas-opt/garland_bells.webp',
  icicleStrip: '/assets/xmas-opt/icicle_strip.webp',
  christmasTree: '/assets/xmas-opt/christmas_tree.webp',

  // Festive banners & modal backgrounds from atlases
  bannerBuyPanel: '/assets/xmas-opt/banner_buy_panel.webp',
  bannerSpecialPanel: '/assets/xmas-opt/banner_special_panel.webp',
  modalBuyBg: '/assets/xmas-opt/modal_buy_bg.webp',
  modalSpecialBg: '/assets/xmas-opt/modal_special_bg.webp',
  cardBuy1: '/assets/xmas-opt/card_buy_1.webp',
  cardBuy2: '/assets/xmas-opt/card_buy_2.webp',
  cardSpecial1: '/assets/xmas-opt/card_special_1.webp',
  cardSpecial2: '/assets/xmas-opt/card_special_2.webp',

  // GUI icons
  uiInfo: '/assets/xmas-opt/ui_info.webp',
  uiMinus: '/assets/xmas-opt/ui_minus.webp',
  uiPlus: '/assets/xmas-opt/ui_plus.webp',
  uiClose: '/assets/xmas-opt/ui_close.webp',
  uiSoundOn: '/assets/xmas-opt/ui_sound_on.webp',
  uiSoundOff: '/assets/xmas-opt/ui_sound_off.webp',
  uiSpinArrows: '/assets/xmas-opt/ui_spin_arrows.webp',

  // Win celebrations & coins
  winNice: '/assets/xmas-opt/win_nice.webp',
  winMega: '/assets/xmas-opt/win_mega.webp',
  winSuperb: '/assets/xmas-opt/win_superb.webp',
  winSensational: '/assets/xmas-opt/win_sensational.webp',
  coinsCluster: '/assets/xmas-opt/coins_cluster.webp',
  goldCoinsPile: '/assets/xmas-opt/gold_coins_pile.webp',
  goldDivider: '/assets/xmas-opt/gold_divider.webp',
} as const;

const SYMBOL_IMG_MAP: Record<XmasSymbolId, { square: string; tall: string }> = {
  SANTA: {
    square: '/assets/xmas-opt/sym_santa.webp',
    tall: '/assets/xmas-opt/sym_santa_tall.webp',
  },
  ICE_GIRL: {
    square: '/assets/xmas-opt/sym_ice_girl.webp',
    tall: '/assets/xmas-opt/sym_ice_girl_tall.webp',
  },
  ELF: {
    square: '/assets/xmas-opt/sym_elf.webp',
    tall: '/assets/xmas-opt/sym_elf_tall.webp',
  },
  WOLF: {
    square: '/assets/xmas-opt/sym_wolf.webp',
    tall: '/assets/xmas-opt/sym_wolf_tall.webp',
  },
  WREATH: {
    square: '/assets/xmas-opt/sym_wreath.webp',
    tall: '/assets/xmas-opt/sym_wreath_tall.webp',
  },
  ROCKET: {
    square: '/assets/xmas-opt/sym_rocket.webp',
    tall: '/assets/xmas-opt/sym_rocket_tall.webp',
  },
  BAUBLE: {
    square: '/assets/xmas-opt/sym_bauble.webp',
    tall: '/assets/xmas-opt/sym_bauble_tall.webp',
  },
  STAR: {
    square: '/assets/xmas-opt/sym_star.webp',
    tall: '/assets/xmas-opt/sym_star_tall.webp',
  },
  CANDY_CANE: {
    square: '/assets/xmas-opt/sym_candy_cane.webp',
    tall: '/assets/xmas-opt/sym_candy_cane_tall.webp',
  },
  CRACKER: {
    square: '/assets/xmas-opt/sym_cracker.webp',
    tall: '/assets/xmas-opt/sym_cracker_tall.webp',
  },
  WILD: {
    square: '/assets/xmas-opt/sym_wild.webp',
    tall: '/assets/xmas-opt/sym_wild_tall.webp',
  },
  SCATTER: {
    square: '/assets/xmas-opt/sym_scatter.webp',
    tall: '/assets/xmas-opt/sym_scatter_tall.webp',
  },
  SUPER_SCATTER: {
    square: '/assets/xmas-opt/sym_super_scatter.webp',
    tall: '/assets/xmas-opt/sym_super_scatter_tall.webp',
  },
};

const preloadedImageCache = new Map<string, Promise<void>>();

function preloadAndDecodeImage(src: string): Promise<void> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve();
  }
  const existing = preloadedImageCache.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(resolve);
      } else {
        resolve();
      }
    };
    img.onerror = () => resolve();
    img.src = src;
  });

  preloadedImageCache.set(src, promise);
  return promise;
}

const XMAS_CORE_URLS: string[] = [
  XMAS_ASSET_PATHS.logo,
  XMAS_ASSET_PATHS.bgBaseStreet,
  XMAS_ASSET_PATHS.guardiansIntroHeader,
  XMAS_ASSET_PATHS.guardiansMainHeader,
  XMAS_ASSET_PATHS.gridFrame,
  XMAS_ASSET_PATHS.megawaysRibbon,
  XMAS_ASSET_PATHS.icicleStrip,
  XMAS_ASSET_PATHS.snowMound,
  XMAS_ASSET_PATHS.christmasTree,
  XMAS_ASSET_PATHS.totalMultChest,
  XMAS_ASSET_PATHS.bannerBuyPanel,
  XMAS_ASSET_PATHS.bannerSpecialPanel,
  XMAS_ASSET_PATHS.uiInfo,
  XMAS_ASSET_PATHS.uiMinus,
  XMAS_ASSET_PATHS.uiPlus,
  XMAS_ASSET_PATHS.uiSoundOn,
  XMAS_ASSET_PATHS.uiSoundOff,
  XMAS_ASSET_PATHS.uiSpinArrows,
  ...Object.values(SYMBOL_IMG_MAP).flatMap((entry) => [entry.square, entry.tall]),
];

const XMAS_SECONDARY_URLS: string[] = [
  XMAS_ASSET_PATHS.bgBonusIce,
  XMAS_ASSET_PATHS.bgBonusPortals,
  XMAS_ASSET_PATHS.bgBonusCoins,
  XMAS_ASSET_PATHS.bgDesktopAurora,
  XMAS_ASSET_PATHS.modalBuyBg,
  XMAS_ASSET_PATHS.modalSpecialBg,
  XMAS_ASSET_PATHS.cardBuy1,
  XMAS_ASSET_PATHS.cardBuy2,
  XMAS_ASSET_PATHS.cardSpecial1,
  XMAS_ASSET_PATHS.cardSpecial2,
  XMAS_ASSET_PATHS.winNice,
  XMAS_ASSET_PATHS.winMega,
  XMAS_ASSET_PATHS.winSuperb,
  XMAS_ASSET_PATHS.winSensational,
  XMAS_ASSET_PATHS.coinsCluster,
  XMAS_ASSET_PATHS.goldCoinsPile,
  XMAS_ASSET_PATHS.goldDivider,
  XMAS_ASSET_PATHS.uiClose,
  XMAS_ASSET_PATHS.garlandBells,
  XMAS_ASSET_PATHS.sparkleSheet,
];

let xmasCorePromise: Promise<void> | null = null;
let xmasSecondaryStarted = false;

export function preloadXmasCoreAssets(onProgress?: (pct: number) => void): Promise<void> {
  if (xmasCorePromise) {
    if (onProgress) {
      xmasCorePromise.then(() => onProgress(100));
    }
    return xmasCorePromise;
  }

  let loaded = 0;
  const total = XMAS_CORE_URLS.length;
  xmasCorePromise = Promise.all(
    XMAS_CORE_URLS.map((url) =>
      preloadAndDecodeImage(url).then(() => {
        loaded += 1;
        onProgress?.(Math.round((loaded / total) * 100));
      })
    )
  ).then(() => {
    onProgress?.(100);
  });

  return xmasCorePromise;
}

export function preloadXmasSecondaryAssets(): void {
  if (xmasSecondaryStarted) return;
  xmasSecondaryStarted = true;
  for (const url of XMAS_SECONDARY_URLS) {
    void preloadAndDecodeImage(url);
  }
}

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
      decoding="async"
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
            decoding="async"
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
          decoding="async"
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
            decoding="async"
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
          decoding="async"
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
