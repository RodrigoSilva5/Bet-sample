import { SymbolId } from './types';

export const DESIGN_WIDTH = 540;
export const DESIGN_HEIGHT = 960;

export const SOUND_MUTED_STORAGE_KEY = 'fortune_tiger_sound_muted';
export const BGM_VOLUME_STORAGE_KEY = 'fortune_tiger_bgm_volume';
export const SFX_VOLUME_STORAGE_KEY = 'fortune_tiger_sfx_volume';

export const BGM_THEME_URL = '/assets/aistudio/Fortune_Tiger_-_Music_Theme__iKdmse8E1mg__634444b5.mp3' as const;

export const SYMBOLS_SPRITESHEET_URL = '/assets/game-opt/symbols_2x4.webp' as const;

export const ASSET_URLS = {
  // 7 official symbol assets extracted from 2x4 spritesheet (compact WebP)
  wild: SYMBOLS_SPRITESHEET_URL,
  ingot: SYMBOLS_SPRITESHEET_URL,
  ruyi: SYMBOLS_SPRITESHEET_URL,
  pouch: SYMBOLS_SPRITESHEET_URL,
  envelope: SYMBOLS_SPRITESHEET_URL,
  firecracker: SYMBOLS_SPRITESHEET_URL,
  orange: SYMBOLS_SPRITESHEET_URL,
  // User-attached Mystery Card asset
  mysteryCard: '/assets/game-opt/mystery_card.webp',

  // Scene, sky, mascot, 3D frame & HUD sprites
  skyBackdrop: '/assets/game-opt/sky_backdrop.webp',
  sakuraCorners: '/assets/game-opt/sakura_corners.webp',
  sakuraPetals: '/assets/game-opt/sakura_petals.webp',
  templeRoof: '/assets/game-opt/temple_roof.webp',
  archCornice: '/assets/aistudio/cornijq_6cbd3163.jpg',
  templeArchFrame: '/assets/aistudio/temple_arch_frame_1796664644208.jpg',
  gradesColunasFrame: '/assets/game-opt/grades_colunas.webp',
  tigerMascot: '/assets/game-opt/tiger_idle_2x3.webp',
  crimsonFooterUi: '/assets/aistudio/1796944826538_85447cab.png',
  statusBanner: '/assets/aistudio/1796944867954_9f101569.png',
  goldFooterOrnaments: '/assets/aistudio/1796946148038_58c3c49c.png',
  tigerSpinSphere: '/assets/game-opt/tiger_spin_sphere.webp',
  spinArrows: '/assets/game-opt/spin_arrows.webp',
  pagodaStage: '/assets/aistudio/cenario_de_fundo_arquitetura_do_templo_5b4b5119.jpg',
  gridFrame: '/assets/aistudio/Moldura_da_Grade_3x3_e_Pilares_Laterais_0ef92b7c.jpg',
  winHalo: '/assets/game-opt/win_halo.webp',
  coinBurst: '/assets/game-opt/coin_burst.webp',
} as const;

export const TIGER_IDLE_SHEET_URL = '/assets/game-opt/tiger_idle_2x3.webp' as const;
export const TIGER_TEASE_WIN_SHEET_URL = '/assets/game-opt/tiger_tease_2x3.webp' as const;
export const ENVELOPE_SPRITESHEET_URL = '/assets/game-opt/envelope_3x3.webp' as const;
export const TIGER_SPRITESHEET_URL = TIGER_TEASE_WIN_SHEET_URL;

export const ASSET_FALLBACK_URLS: Record<string, string> = {
  '/assets/game-opt/symbols_2x4.webp': '/assets/aistudio/1000378063_ccec2117.png',
  '/assets/game-opt/mystery_card.webp': '/assets/aistudio/1796503450286_a7a03750.jpg',
  '/assets/game-opt/sky_backdrop.webp': '/assets/aistudio/1796757136397_2dc7ec05.png',
  '/assets/game-opt/sakura_corners.webp': '/assets/aistudio/1000377868_2869f6c2.png',
  '/assets/game-opt/sakura_petals.webp': '/assets/aistudio/1000377869_61ea934a.png',
  '/assets/game-opt/temple_roof.webp': '/assets/aistudio/1000377992_a9d9ba03.png',
  '/assets/game-opt/grades_colunas.webp': '/assets/aistudio/grades_colunas_733deefd.png',
  '/assets/game-opt/crimson_footer.webp': '/assets/aistudio/crimson_footer_ui_1796664644224.jpg',
  '/assets/game-opt/tiger_spin_sphere.webp': '/assets/aistudio/tiger_spin_sphere_1796664642472.jpg',
  '/assets/game-opt/spin_arrows.webp': '/assets/aistudio/setas_douradas_ba1e3884.png',
  '/assets/game-opt/win_halo.webp': '/assets/aistudio/Halo_d3eb3ef2.jpg',
  '/assets/game-opt/coin_burst.webp': '/assets/aistudio/explos_o_leve_de_moedas_2d7c7673.jpg',
  '/assets/game-opt/tiger_idle_2x3.webp': '/assets/aistudio/1000378025_c4947cbc.png',
  '/assets/game-opt/tiger_tease_2x3.webp': '/assets/aistudio/1000378022_e0698d02.png',
  '/assets/game-opt/envelope_3x3.webp': '/assets/aistudio/1000378024_c862f232.png',
};

export interface SymbolDefinition {
  id: Exclude<SymbolId, 'BLANK'>;
  name: string;
  assetKey: keyof typeof ASSET_URLS;
  payout: number; // Multiplicador da aposta por linha (0.4x..50x) ou especial (10x)
  isJpgTile: boolean;
  accentColor: number;
}

export const SYMBOL_DEFS: Record<Exclude<SymbolId, 'BLANK'>, SymbolDefinition> = {
  WILD: {
    id: 'WILD',
    name: 'Tigre Wild',
    assetKey: 'wild',
    payout: 50,
    isJpgTile: false,
    accentColor: 0xffd55a,
  },
  INGOT: {
    id: 'INGOT',
    name: 'Lingote de Ouro',
    assetKey: 'ingot',
    payout: 20,
    isJpgTile: false,
    accentColor: 0xfbbf24,
  },
  RUYI: {
    id: 'RUYI',
    name: 'Ornamento de Jade',
    assetKey: 'ruyi',
    payout: 5,
    isJpgTile: false,
    accentColor: 0x10b981,
  },
  POUCH: {
    id: 'POUCH',
    name: 'Saco da Fortuna',
    assetKey: 'pouch',
    payout: 2.5,
    isJpgTile: false,
    accentColor: 0xf59e0b,
  },
  ENVELOPE: {
    id: 'ENVELOPE',
    name: 'Hongbao Real',
    assetKey: 'envelope',
    payout: 1.5,
    isJpgTile: false,
    accentColor: 0xef4444,
  },
  FIRECRACKER: {
    id: 'FIRECRACKER',
    name: 'Bombinhas',
    assetKey: 'firecracker',
    payout: 0.8,
    isJpgTile: false,
    accentColor: 0xe11d48,
  },
  ORANGE: {
    id: 'ORANGE',
    name: 'Tangerina',
    assetKey: 'orange',
    payout: 0.4,
    isJpgTile: false,
    accentColor: 0xf97316,
  },
  MYSTERY_CARD: {
    id: 'MYSTERY_CARD',
    name: 'Carta Misteriosa',
    assetKey: 'mysteryCard',
    payout: 10,
    isJpgTile: false,
    accentColor: 0xffd55a,
  },
};

export const SYMBOL_ORDER: Exclude<SymbolId, 'BLANK'>[] = [
  'ORANGE',
  'FIRECRACKER',
  'ENVELOPE',
  'POUCH',
  'RUYI',
  'INGOT',
  'WILD',
  'MYSTERY_CARD',
];

export const BET_LEVELS_CENTS = [200, 400, 1000, 2000, 5000, 10000, 20000, 50000];

export const PAYLINES: [number, number, number][] = [
  [1, 1, 1], // Linha 1: Centro Horizontal
  [0, 0, 0], // Linha 2: Topo Horizontal
  [2, 2, 2], // Linha 3: Base Horizontal
  [0, 1, 2], // Linha 4: Diagonal Principal
  [2, 1, 0], // Linha 5: Diagonal Inversa
];

// Cores correspondentes aos marcadores 1..5 da moldura
export const PAYLINE_COLORS = [
  0xef4444, // 1: Vermelho rubi
  0x38bdf8, // 2: Azul ciano
  0x22c55e, // 3: Verde esmeralda
  0xc084fc, // 4: Púrpura real
  0xf97316, // 5: Âmbar fogo
];

export const REEL_PHYSICS = {
  anticipationPx: -7,
  anticipationMs: 65,
  maxSpeedNormal: 35,
  maxSpeedSuspense: 41,
  maxSpeedTurbo: 56,
  maxStretchY: 1.035,
  overshootBouncePx: 8,
  // Modo normal (~2.5s total c/ desaceleração) vs Modo Turbo (~0.7s total)
  normalStopTimesMs: [1050, 1620, 2180] as const,
  turboStopTimesMs: [190, 330, 470] as const,
  suspenseExtraNormalMs: 620,
  suspenseExtraTurboMs: 140,
  suspensePulseMs: 145,
  respinNormalBaseMs: 360,
  respinNormalColMs: 130,
  respinTurboBaseMs: 170,
  respinTurboColMs: 70,
};

export function formatBrlCompact(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  return (safe / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatBrlCurrency(cents: number): string {
  return `R$ ${formatBrlCompact(cents)}`;
}
