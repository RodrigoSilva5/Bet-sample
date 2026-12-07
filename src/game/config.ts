import { SymbolId } from './types';

export const DESIGN_WIDTH = 540;
export const DESIGN_HEIGHT = 960;

export const SOUND_MUTED_STORAGE_KEY = 'fortune_tiger_sound_muted';

export const ASSET_URLS = {
  // 7 official symbol assets attached by user
  wild: '/assets/aistudio/Tigre_WILD_53d53d27.jpg',
  ingot: '/assets/aistudio/lingote_de_ouro_63be6463.jpg',
  ruyi: '/assets/aistudio/1000369611-removebg-preview_0fbf3307_0fbf3307.png',
  pouch: '/assets/aistudio/saco_de_moedas_f888ad76.jpg',
  envelope: '/assets/aistudio/hongbao1_38423b07.jpg',
  firecracker: '/assets/aistudio/Bombinhas_a6ab41d1.jpg',
  orange: '/assets/aistudio/Tangerina_a838730c.jpg',
  // User-attached Mystery Card asset
  mysteryCard: '/assets/aistudio/1796503450286_a7a03750.jpg',

  // Scene, sky, mascot, 3D frame & HUD sprites
  skyBackdrop: '/assets/aistudio/ceu_azul_48ae41ff.jpg',
  sakuraCorners: '/assets/aistudio/sakura_corners_1796664644266.jpg',
  templeRoof: '/assets/aistudio/telhado_8eea8688.jpg',
  archCornice: '/assets/aistudio/cornijq_6cbd3163.jpg',
  templeArchFrame: '/assets/aistudio/temple_arch_frame_1796664644208.jpg',
  tigerMascot: '/assets/aistudio/tigre_envelope_760b77b9.jpg',
  crimsonFooterUi: '/assets/aistudio/crimson_footer_ui_1796664644224.jpg',
  tigerSpinSphere: '/assets/aistudio/tiger_spin_sphere_1796664642472.jpg',
  pagodaStage: '/assets/aistudio/cenario_de_fundo_arquitetura_do_templo_5b4b5119.jpg',
  gridFrame: '/assets/aistudio/Moldura_da_Grade_3x3_e_Pilares_Laterais_0ef92b7c.jpg',
  winHalo: '/assets/aistudio/Halo_d3eb3ef2.jpg',
  coinBurst: '/assets/aistudio/explos_o_leve_de_moedas_2d7c7673.jpg',
} as const;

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
  anticipationPx: -10,
  anticipationMs: 75,
  maxSpeedNormal: 31,
  maxSpeedSuspense: 37,
  maxSpeedTurbo: 52,
  maxStretchY: 1.16,
  overshootBouncePx: 11,
  // Modo normal (~2.5s) vs Modo Turbo (~0.6s) conforme Fase 4
  normalStopTimesMs: [1200, 1850, 2500] as const,
  turboStopTimesMs: [240, 420, 600] as const,
  suspenseExtraNormalMs: 650,
  suspenseExtraTurboMs: 140,
  suspensePulseMs: 145,
  respinNormalBaseMs: 420,
  respinNormalColMs: 150,
  respinTurboBaseMs: 210,
  respinTurboColMs: 80,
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
