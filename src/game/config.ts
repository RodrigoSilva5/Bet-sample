import { SymbolId } from './types';

export const DESIGN_WIDTH = 540;
export const DESIGN_HEIGHT = 960;

export const SOUND_MUTED_STORAGE_KEY = 'fortune_tiger_sound_muted';

export const ASSET_URLS = {
  // 4 JPG symbols served from public/assets/images/ for production build stability
  pouch: '/assets/images/symbol_pouch_1795816022890_67c890f1.jpg',
  envelope: '/assets/images/symbol_envelope_1795816023730_77126cf8.jpg',
  firecracker: '/assets/images/symbol_firecracker_1795816023676_bcfb54b1.jpg',
  orange: '/assets/images/symbol_orange_1795816025203_c666c925.jpg',
  // User-attached Mystery Card asset
  mysteryCard: '/assets/aistudio/1796503450286_a7a03750.jpg',

  // 8 Transparent PNG sprites served from public/assets/aistudio/
  pagodaStage: '/assets/aistudio/1000369606-removebg-preview_e2c0c891_e2c0c891.png',
  tigerMascot: '/assets/aistudio/1000369607-removebg-preview_30541659_30541659.png',
  gridFrame: '/assets/aistudio/1000369608-removebg-preview_71b7c3e8_71b7c3e8.png',
  hudPanel: '/assets/aistudio/1000369609-removebg-preview_28433ccb_28433ccb.png',
  ingot: '/assets/aistudio/1000369610-removebg-preview_c54d07b4_c54d07b4.png',
  ruyi: '/assets/aistudio/1000369611-removebg-preview_0fbf3307_0fbf3307.png',
  wild: '/assets/aistudio/1000369612-removebg-preview_10afcf25_10afcf25.png',
  wildBanner: '/assets/aistudio/1000369613-removebg-preview_1e0852a0_1e0852a0.png',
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
    name: 'Ruyi de Jade',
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
    isJpgTile: true,
    accentColor: 0xf59e0b,
  },
  ENVELOPE: {
    id: 'ENVELOPE',
    name: 'Envelope Dourado',
    assetKey: 'envelope',
    payout: 1.5,
    isJpgTile: true,
    accentColor: 0xef4444,
  },
  FIRECRACKER: {
    id: 'FIRECRACKER',
    name: 'Fogos Festivos',
    assetKey: 'firecracker',
    payout: 0.8,
    isJpgTile: true,
    accentColor: 0xe11d48,
  },
  ORANGE: {
    id: 'ORANGE',
    name: 'Tangerina Real',
    assetKey: 'orange',
    payout: 0.4,
    isJpgTile: true,
    accentColor: 0xf97316,
  },
  MYSTERY_CARD: {
    id: 'MYSTERY_CARD',
    name: 'Carta Misteriosa',
    assetKey: 'mysteryCard',
    payout: 10,
    isJpgTile: true,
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
