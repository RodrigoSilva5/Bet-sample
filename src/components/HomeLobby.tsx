import React, { useState, useEffect, useRef } from 'react';
import { GameId, PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { WarmupTrail } from './WarmupTrail';
import { usePWAInstall } from '../utils/usePWAInstall';
import heroTigerGoldImg from '../assets/images/hero_tiger_gold_1796953654422.jpg';
import gatesOlympusImg from '../assets/images/card_gates_olympus_1796953655344.jpg';
import fortuneRabbitImg from '../assets/images/card_fortune_rabbit_1796953655406.jpg';
import casinoShortcutImg from '../assets/images/shortcut_casino_gold_1796953657440.jpg';
import aviatorImg from '../assets/images/card_aviator_crash_1795706802554.jpg';
import minesGemsImg from '../assets/images/card_mines_gems_1795706803650.jpg';
import specialLinkGoldBgImg from '../assets/images/special_link_gold_bg_1797443638875.jpg';
import {
  preloadXmasCoreAssets,
  XMAS_ASSET_PATHS,
  XmasLogo,
} from '../games/xmas-guardians/XmasArtwork';
import { preloadAeroAssets } from './aviator/aviatorAssets';
import { preloadFortuneTigerAssets } from '../game/AssetProcessor';
import {
  GUEST_FLASH_FIRST_BET_BONUS_CENTS,
  REGISTRATION_BONUS_CENTS,
} from '../services/warmupService';
import {
  getOrInitSpecialOfferExpiresAt,
  useOfferCountdown,
  useRotatingSocialProof,
} from '../services/guestConversion';
import {
  ASSET_URLS,
  ENVELOPE_SPRITESHEET_URL,
  SYMBOLS_SPRITESHEET_URL,
  TIGER_IDLE_SHEET_URL,
  TIGER_TEASE_WIN_SHEET_URL,
} from '../game/config';

interface HomeLobbyProps {
  isAuthenticated: boolean;
  player: PlayerState;
  offerExpiresAtMs?: number;
  flashMissionDone?: boolean;
  searchFocusNonce?: number;
  onSelectGame: (gameId: GameId) => void;
  onOpenDeposit: () => void;
  onOpenAuth: () => void;
  onClaimWarmupDay: () => void;
  onOpenInstall: () => void;
  onOpenHiddenAudit?: () => void;
}

const WINNERS = [
  { name: 'Alexandre P.', amount: 'R$ 1.240,00', game: 'Aviator' },
  { name: 'Camila V.', amount: 'R$ 4.890,50', game: 'Fortune Tiger' },
  { name: 'Marcos T.', amount: 'R$ 820,00', game: 'Aviator' },
  { name: 'Beatriz L.', amount: 'R$ 2.500,00', game: 'Fortune Tiger' },
  { name: 'Rafael S.', amount: 'R$ 9.140,00', game: 'Fortune Tiger' },
  { name: 'Lucas M.', amount: 'R$ 3.420,00', game: 'Aviator' },
];

interface HeroSlide {
  id: string;
  multiplierBadge: string;
  kicker: string;
  headline: string;
  subtitle: string;
  image: string;
  primaryCta: string;
  primaryAction: 'slot' | 'crash' | 'xmas-guardians';
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'tiger-welcome',
    multiplierBadge: 'LINK ESPECIAL',
    kicker: 'Bônus Ativo · Jogue Sem Cadastro Longo',
    headline: 'Você ganhou R$ 50,00 para jogar grátis agora!',
    subtitle:
      'Seu link especial liberou R$ 50,00 no Fortune Tiger, Xmas Guardians e Aviator. Crie sua conta grátis depois para ganhar +R$ 100,00 extras.',
    image: heroTigerGoldImg,
    primaryCta: 'Jogar Agora Grátis',
    primaryAction: 'slot',
  },
  {
    id: 'xmas-guardians-showcase',
    multiplierBadge: '117.649 WAYS',
    kicker: 'Lançamento Exclusivo · Cascata & Super Scatter',
    headline: 'Xmas Guardians Megaways™ até 10.000x!',
    subtitle:
      'Até 117.649 formas de ganhar, Comprar Bônus com Super Rodadas e Apostas Especiais em tempo real.',
    image: XMAS_ASSET_PATHS.guardiansIntroHeader,
    primaryCta: 'Jogar Xmas Guardians',
    primaryAction: 'xmas-guardians',
  },
  {
    id: 'fortune-tiger-showcase',
    multiplierBadge: '2.500x',
    kicker: 'Slot Principal · Multiplicadores Ao Vivo',
    headline: 'Gire e Multiplique no Fortune Tiger',
    subtitle:
      'Carta da Sorte de até 10x, rodadas instantâneas e prêmios multiplicados direto na sua banca.',
    image: gatesOlympusImg,
    primaryCta: 'Jogar Fortune Tiger',
    primaryAction: 'slot',
  },
  {
    id: 'trilha-7-dias',
    multiplierBadge: '7 DIAS',
    kicker: 'Clássicos PG · Bônus Diário na Trilha',
    headline: 'Jogue 7 Dias e Ganhe Bônus Extras',
    subtitle:
      'Complete missões simples por dia na Trilha de 7 Dias para somar recompensas extras na sua conta.',
    image: fortuneRabbitImg,
    primaryCta: 'Abrir Fortune Tiger',
    primaryAction: 'slot',
  },
  {
    id: 'aviator-crash',
    multiplierBadge: '150x',
    kicker: 'Crash Games · Cashout Instantâneo',
    headline: 'Decole no Aviator com Multiplicadores Reais',
    subtitle:
      'Acompanhe o gráfico ao vivo e faça cashout no momento certo para multiplicar sua banca antes da queda.',
    image: aviatorImg,
    primaryCta: 'Voar no Aviator',
    primaryAction: 'crash',
  },
  {
    id: 'pix-bonus',
    multiplierBadge: '5X PIX',
    kicker: 'Depósito Instantâneo · Crédito Imediato',
    headline: 'Deposite via PIX e Multiplique por 5X Hoje',
    subtitle:
      'Transferência imediata via QR Code ou Copia e Cola com bônus creditado na hora.',
    image: casinoShortcutImg,
    primaryCta: 'Jogar Agora Grátis',
    primaryAction: 'slot',
  },
];

interface ShowcaseSlotCard {
  id: string;
  targetGameId: GameId;
  title: string;
  subTitle?: string;
  provider: string;
  playersOnline: number;
  image: string;
  badgeText?: string;
  accentGradient: string;
  isTigerIcon?: boolean;
  isAviatorIcon?: boolean;
  isXmasBadge?: boolean;
  comingSoon?: boolean;
}

const SHOWCASE_GAMES: ShowcaseSlotCard[] = [
  {
    id: 'fortune-tiger-showcase',
    targetGameId: 'slot',
    title: 'FORTUNE TIGER',
    provider: 'PG SOFT',
    playersOnline: 158,
    image: '/assets/aistudio/1796952902726_fc99cee7.png',
    accentGradient: 'from-[#b45309]/90 via-transparent to-transparent',
    isTigerIcon: true,
  },
  {
    id: 'xmas-guardians-showcase',
    targetGameId: 'xmas-guardians',
    title: 'XMAS GUARDIANS',
    subTitle: 'MEGAWAYS™',
    provider: '89R SLOTS',
    playersOnline: 284,
    image: '',
    badgeText: '10.000X',
    accentGradient: 'from-[#0e7490]/90 via-transparent to-transparent',
    isXmasBadge: true,
  },
  {
    id: 'aviator-showcase',
    targetGameId: 'crash',
    title: 'AVIATOR',
    provider: 'CRASH GAMES',
    playersOnline: 412,
    image: '/assets/aistudio/aviator_logo_transparent.png',
    accentGradient: 'from-[#b91c1c]/85 via-transparent to-transparent',
    isAviatorIcon: true,
  },
  {
    id: 'fortune-rabbit',
    targetGameId: 'fortune-rabbit',
    title: 'FORTUNE RABBIT',
    provider: 'PG SOFT',
    playersOnline: 198,
    image: fortuneRabbitImg,
    accentGradient: 'from-[#db2777] via-[#db2777]/70 to-transparent',
    comingSoon: true,
  },
  {
    id: 'gates-of-olympus',
    targetGameId: 'gates-olympus',
    title: 'GATES OF OLYMPUS',
    subTitle: 'SUPER SCATTER',
    provider: 'PRAGMATIC PLAY',
    playersOnline: 246,
    image: gatesOlympusImg,
    badgeText: 'DROPS & WINS',
    accentGradient: 'from-[#ea580c] via-[#ea580c]/75 to-transparent',
    comingSoon: true,
  },
];

interface LobbyGameCard {
  id: GameId;
  title: string;
  provider: string;
  highlight: string;
  category: 'slots' | 'crash' | 'instant';
  ctaLabel: string;
  image?: string;
  isIconBadge?: boolean;
  isAviatorBadge?: boolean;
  isXmasBadge?: boolean;
  playersCount: number;
  fallbackIcon: string;
  comingSoon?: boolean;
}

const LOBBY_GAMES: LobbyGameCard[] = [
  {
    id: 'slot',
    title: 'Fortune Tiger',
    provider: 'PG Soft · Slots',
    highlight: 'Até 2.500x · Carta Wild 10x',
    category: 'slots',
    ctaLabel: 'Jogar Agora',
    image: '/assets/aistudio/1796952902726_fc99cee7.png',
    isIconBadge: true,
    playersCount: 158,
    fallbackIcon: 'casino',
  },
  {
    id: 'xmas-guardians',
    title: 'Xmas Guardians Megaways',
    provider: '89R Slots · Megaways',
    highlight: 'Até 10.000x · Comprar Bônus & Cascata',
    category: 'slots',
    ctaLabel: 'Jogar Agora',
    isXmasBadge: true,
    playersCount: 284,
    fallbackIcon: 'ac_unit',
  },
  {
    id: 'fortune-rabbit',
    title: 'Fortune Rabbit',
    provider: 'PG Soft · Slots',
    highlight: 'Em atualização · Disponível em breve',
    category: 'slots',
    ctaLabel: 'Em Breve',
    image: fortuneRabbitImg,
    playersCount: 198,
    fallbackIcon: 'cruelty_free',
    comingSoon: true,
  },
  {
    id: 'gates-olympus',
    title: 'Gates of Olympus',
    provider: 'Pragmatic Play',
    highlight: 'Em atualização · Disponível em breve',
    category: 'slots',
    ctaLabel: 'Em Breve',
    image: gatesOlympusImg,
    playersCount: 246,
    fallbackIcon: 'bolt',
    comingSoon: true,
  },
  {
    id: 'crash',
    title: 'Aviator',
    provider: 'Crash Games',
    highlight: 'Cashout Ao Vivo · Multiplicadores até 150x',
    category: 'crash',
    ctaLabel: 'Voar Agora',
    image: '/assets/aistudio/aviator_logo_transparent.png',
    isAviatorBadge: true,
    playersCount: 412,
    fallbackIcon: 'flight_takeoff',
  },
  {
    id: 'mines',
    title: 'Mines Ouro',
    provider: 'Instantâneas',
    highlight: 'Em atualização · Disponível em breve',
    category: 'instant',
    ctaLabel: 'Em Breve',
    image: minesGemsImg,
    playersCount: 329,
    fallbackIcon: 'diamond',
    comingSoon: true,
  },
];

export const HomeLobby: React.FC<HomeLobbyProps> = ({
  isAuthenticated,
  player,
  offerExpiresAtMs,
  flashMissionDone = false,
  searchFocusNonce = 0,
  onSelectGame,
  onOpenDeposit,
  onOpenAuth,
  onClaimWarmupDay,
  onOpenInstall,
  onOpenHiddenAudit,
}) => {
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [activeCategory, setActiveCategory] = useState<'all' | 'slots' | 'crash' | 'instant'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showcaseOffset, setShowcaseOffset] = useState(0);
  const [winnerIdx, setWinnerIdx] = useState(0);
  const [tickerFading, setTickerFading] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const { isInstalled } = usePWAInstall();
  const [fallbackExpiry] = useState<number>(() => getOrInitSpecialOfferExpiresAt());
  const { formattedTime } = useOfferCountdown(offerExpiresAtMs || fallbackExpiry);
  const bannerSocialProof = useRotatingSocialProof(4000);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const gamesSectionRef = useRef<HTMLElement | null>(null);
  const hiddenTapRef = useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });

  const handleSubtleAuditTap = () => {
    if (!onOpenHiddenAudit) return;
    const now = Date.now();
    if (now - hiddenTapRef.current.lastTap > 1400) {
      hiddenTapRef.current.count = 1;
    } else {
      hiddenTapRef.current.count += 1;
    }
    hiddenTapRef.current.lastTap = now;
    if (hiddenTapRef.current.count >= 3) {
      hiddenTapRef.current.count = 0;
      onOpenHiddenAudit();
    }
  };

  useEffect(() => {
    if (searchFocusNonce > 0) {
      searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => searchInputRef.current?.focus(), 220);
    }
  }, [searchFocusNonce]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTickerFading(true);
      setTimeout(() => {
        setWinnerIdx((prev) => (prev + 1) % WINNERS.length);
        setTickerFading(false);
      }, 280);
    }, 3500);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const slideInterval = setInterval(() => {
      setActiveSlideIdx((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 7000);
    return () => clearInterval(slideInterval);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      preloadFortuneTigerAssets([
        SYMBOLS_SPRITESHEET_URL,
        ASSET_URLS.gradesColunasFrame,
        ASSET_URLS.templeRoof,
        ASSET_URLS.mysteryCard,
        ASSET_URLS.tigerSpinSphere,
        TIGER_IDLE_SHEET_URL,
        TIGER_TEASE_WIN_SHEET_URL,
        ENVELOPE_SPRITESHEET_URL,
        ASSET_URLS.spinArrows,
        ASSET_URLS.skyBackdrop,
        ASSET_URLS.sakuraCorners,
        ASSET_URLS.sakuraPetals,
        ASSET_URLS.crimsonFooterUi,
        ASSET_URLS.winHalo,
        ASSET_URLS.coinBurst,
      ]);
      preloadAeroAssets();
      void preloadXmasCoreAssets();
    }, 900);
    return () => window.clearTimeout(timer);
  }, []);

  const currentWinner = WINNERS[winnerIdx];
  const playableBalance = player.realBalanceCents + player.bonusBalanceCents;
  const activeSlide = HERO_SLIDES[activeSlideIdx];

  const categories: { id: 'all' | 'slots' | 'crash' | 'instant'; label: string; icon: string }[] = [
    { id: 'all', label: 'Todos', icon: 'local_fire_department' },
    { id: 'slots', label: 'Slots', icon: 'casino' },
    { id: 'crash', label: 'Crash Games', icon: 'rocket_launch' },
    { id: 'instant', label: 'Instantâneas', icon: 'diamond' },
  ];

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const orderedShowcase = SHOWCASE_GAMES.map(
    (_, idx) => SHOWCASE_GAMES[(idx + showcaseOffset) % SHOWCASE_GAMES.length]
  );

  const visibleShowcase = normalizedQuery
    ? orderedShowcase.filter(
        (item) =>
          item.title.toLowerCase().includes(normalizedQuery) ||
          (item.subTitle && item.subTitle.toLowerCase().includes(normalizedQuery)) ||
          item.provider.toLowerCase().includes(normalizedQuery)
      )
    : orderedShowcase.slice(0, 3);

  const visibleGames = LOBBY_GAMES.filter((game) => {
    const matchesCategory = activeCategory === 'all' || game.category === activeCategory;
    const matchesSearch =
      !normalizedQuery ||
      game.title.toLowerCase().includes(normalizedQuery) ||
      game.provider.toLowerCase().includes(normalizedQuery) ||
      game.highlight.toLowerCase().includes(normalizedQuery);
    return matchesCategory && matchesSearch;
  });

  const handleOpenShowcaseCard = (card: ShowcaseSlotCard) => {
    sound.playClick();
    onSelectGame(card.targetGameId);
  };

  return (
    <div className="flex flex-col w-full gap-4 select-none pb-24 md:pb-12 pt-3">
      {/* BANNER LINK ESPECIAL (VISITANTE) */}
      {!isAuthenticated && (
        <section
          aria-label="Bônus de Link Especial"
          className="relative w-full rounded-2xl bg-[radial-gradient(110%_130%_at_0%_0%,rgba(250,204,21,0.16)_0%,transparent_48%),radial-gradient(95%_120%_at_100%_100%,rgba(225,29,72,0.14)_0%,transparent_52%),#14161c] border border-primary/40 p-4 sm:p-5 shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col gap-3.5 overflow-hidden"
        >
          {!failedImages['vip_special_bg'] && (
            <img
              src={specialLinkGoldBgImg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setFailedImages((prev) => ({ ...prev, vip_special_bg: true }))}
              className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-right opacity-75"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#111318]/92 via-[#14161c]/72 to-[#14161c]/42"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#14161c]/80 via-transparent to-[#14161c]/35 sm:hidden"
          />
          {/* Top metallic highlight hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-10 h-px bg-gradient-to-r from-transparent via-primary/75 to-transparent"
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            {/* Left Zone: Sculptural Offer Anchor */}
            <div className="flex flex-col gap-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-space text-[11px] font-bold tracking-wide text-primary">
                <span>Link Especial Ativado</span>
                <span aria-hidden="true" className="text-on-surface-variant/50">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-[#fda4af] tabular-nums">
                  <span className="material-symbols-outlined text-[13.5px]">timer</span>
                  <span>Expira em {formattedTime}</span>
                </span>
                <span aria-hidden="true" className="text-on-surface-variant/50">
                  ·
                </span>
                <span className="text-emerald-400">
                  {flashMissionDone
                    ? 'Missão +R$ 10,00 Concluída'
                    : `1ª Jogada = +${formatBRL(GUEST_FLASH_FIRST_BET_BONUS_CENTS)}`}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="font-sora text-[26px] sm:text-[32px] font-extrabold leading-none tracking-tight tabular-nums bg-gradient-to-b from-[#fef08a] via-[#facc15] to-[#ca8a04] bg-clip-text text-transparent">
                  R$ 50,00
                </span>
                <h2 className="font-sora text-[16px] sm:text-[19px] font-extrabold text-on-surface leading-tight text-balance">
                  liberados para jogar grátis agora
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-space text-[11.5px] sm:text-[12px] text-on-surface-variant pt-0.5">
                <span>
                  <strong className="text-emerald-400 tabular-nums">R$ 50,00</strong> no saldo
                </span>
                <span aria-hidden="true" className="text-on-surface-variant/45">
                  ·
                </span>
                <span>
                  <strong className="text-primary tabular-nums">
                    +{formatBRL(GUEST_FLASH_FIRST_BET_BONUS_CENTS)}
                  </strong>{' '}
                  na 1ª jogada
                </span>
                <span aria-hidden="true" className="text-on-surface-variant/45">
                  ·
                </span>
                <span>
                  <strong className="text-[#fda4af] tabular-nums">
                    +{formatBRL(REGISTRATION_BONUS_CENTS)}
                  </strong>{' '}
                  ao criar conta
                </span>
              </div>
            </div>

            {/* Right Zone: Visual Game Launch Tiles + Registration CTA */}
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectGame('slot');
                }}
                className="group min-h-[48px] px-3 sm:px-3.5 rounded-xl bg-[radial-gradient(circle_at_15%_25%,rgba(250,204,21,0.2),transparent_70%),linear-gradient(155deg,#271c0a_0%,#15171e_100%)] border border-primary/50 hover:border-primary text-on-surface shadow-[0_8px_20px_rgba(245,185,56,0.16)] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                {!failedImages['vip_tiger'] ? (
                  <img
                    src="/assets/aistudio/1796952902726_fc99cee7.png"
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, vip_tiger: true }))}
                    className="w-6 h-6 object-contain shrink-0 group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <span className="material-symbols-outlined text-[18px] text-primary shrink-0">
                    casino
                  </span>
                )}
                <span className="font-sora text-[12px] sm:text-[12.5px] font-extrabold text-primary">
                  Fortune Tiger
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectGame('crash');
                }}
                className="group min-h-[48px] px-3 sm:px-3.5 rounded-xl bg-[radial-gradient(circle_at_15%_25%,rgba(225,29,72,0.28),transparent_70%),linear-gradient(155deg,#2c0c16_0%,#15171e_100%)] border border-[#f43f5e]/55 hover:border-[#fb7185] text-white shadow-[0_8px_20px_rgba(225,29,72,0.18)] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                {!failedImages['vip_aviator'] ? (
                  <img
                    src="/assets/aistudio/aviator_logo_transparent.png"
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, vip_aviator: true }))}
                    className="w-6 h-6 object-contain shrink-0 group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <span className="material-symbols-outlined text-[18px] text-[#fda4af] shrink-0">
                    flight_takeoff
                  </span>
                )}
                <span className="font-sora text-[12px] sm:text-[12.5px] font-extrabold text-white">
                  Aviator
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenAuth();
                }}
                className="col-span-2 sm:col-span-1 min-h-[48px] px-4 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[12px] sm:text-[12.5px] font-extrabold shadow-[0_8px_22px_rgba(245,185,56,0.28)] active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                <span>+{formatBRL(REGISTRATION_BONUS_CENTS)} Cadastro</span>
              </button>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 pt-2.5 border-t border-white/10 font-space text-[11px] text-on-surface-variant min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="material-symbols-outlined text-[15px] text-primary shrink-0">
                workspace_premium
              </span>
              <span className="truncate">
                <strong className="text-on-surface">{bannerSocialProof.name}</strong> ganhou{' '}
                <strong className="text-primary tabular-nums">{bannerSocialProof.amount}</strong> no{' '}
                {bannerSocialProof.game} · {bannerSocialProof.ago}
              </span>
            </div>
            <span className="text-on-surface-variant/80 shrink-0 hidden sm:inline">
              Sem depósito obrigatório para começar
            </span>
          </div>
        </section>
      )}

      {/* 1. BANNER PRINCIPAL 3D + PAGINAÇÃO */}
      <div className="flex flex-col gap-2.5">
        <section className="home-lobby-banner relative w-full rounded-2xl overflow-hidden border border-primary/20 bg-[#15171d]">
          <div className="relative w-full min-h-[218px] sm:min-h-[250px] flex flex-col justify-between p-4 sm:p-6">
            {!failedImages[`hero_${activeSlide.id}`] ? (
              <img
                src={activeSlide.image}
                alt={activeSlide.headline}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedImages((prev) => ({ ...prev, [`hero_${activeSlide.id}`]: true }))
                }
                className="absolute inset-0 w-full h-full object-cover object-right opacity-90 transition-opacity duration-300"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-r from-[#14161c] via-[#14161c]/88 sm:via-[#14161c]/75 to-[#14161c]/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#14161c]/90 via-transparent to-[#14161c]/35 sm:hidden" />

            <div className="relative z-10 flex flex-col gap-2 w-full min-w-0 sm:max-w-xl">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-[12px] font-space text-primary font-semibold min-w-0 max-w-full">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#241f12]/90 border border-primary/45 text-primary font-sora text-[11px] font-extrabold tabular-nums shrink-0">
                  <span className="material-symbols-outlined text-[13px]">bolt</span>
                  <span>{activeSlide.multiplierBadge}</span>
                </span>
                <span className="text-primary/95 break-words min-w-0 max-w-full leading-snug">{activeSlide.kicker}</span>
              </div>

              <h1 className="font-sora text-[18px] sm:text-[31px] font-extrabold text-on-surface leading-[1.2] text-balance break-words">
                {activeSlideIdx === 0 && isAuthenticated && player.firstDepositClaimed
                  ? 'Multiplicador 500% Ativo nos Jogos Populares'
                  : activeSlideIdx === 0 && isAuthenticated
                    ? 'Seu Bônus de Boas-Vindas & Cadastro Está Ativo!'
                    : activeSlide.headline}
              </h1>

              <p className="font-space text-[12px] sm:text-[14px] text-on-surface-variant max-w-md leading-relaxed break-words">
                {activeSlideIdx === 0 && isAuthenticated
                  ? `Saldo disponível: ${formatBRL(playableBalance)}. Aproveite Fortune Tiger e Aviator e acompanhe seu progresso na Carteira.`
                  : activeSlide.subtitle}
              </p>
            </div>

            <div className="relative z-10 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 pt-4 w-full">
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectGame(activeSlide.primaryAction);
                }}
                className="h-11 sm:h-12 px-2 sm:px-6 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[10.5px] sm:text-[14px] font-extrabold shadow-[0_8px_24px_rgba(245,185,56,0.28)] active:scale-95 transition-all flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer min-w-0 overflow-hidden"
              >
                <span className="material-symbols-outlined text-[15px] sm:text-[19px] shrink-0">play_arrow</span>
                <span className="truncate">{activeSlide.primaryCta}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenDeposit();
                }}
                className="h-11 sm:h-12 px-2 sm:px-5 rounded-xl bg-[#111318]/90 hover:bg-surface-container border border-primary/50 text-primary font-sora text-[10.5px] sm:text-[14px] font-bold active:scale-95 transition-all flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer min-w-0 overflow-hidden"
              >
                <span className="material-symbols-outlined text-[15px] sm:text-[18px] shrink-0">qr_code_2</span>
                <span className="truncate">Depositar PIX (5X)</span>
              </button>
            </div>
          </div>
        </section>

        {/* Indicadores de paginação logo abaixo do banner */}
        <div className="flex items-center justify-center gap-1.5" aria-label="Paginação do banner">
          {HERO_SLIDES.map((slide, idx) => {
            const isActive = idx === activeSlideIdx;
            return (
              <button
                key={slide.id}
                type="button"
                aria-label={`Slide ${idx + 1}: ${slide.headline}`}
                onClick={() => {
                  sound.playClick();
                  setActiveSlideIdx(idx);
                }}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  isActive
                    ? 'w-6 bg-primary-container'
                    : 'w-1.5 bg-outline/50 hover:bg-outline'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* 2. ATALHO RÁPIDO CASSINO */}
      <button
        type="button"
        onClick={() => {
          sound.playClick();
          setActiveCategory('all');
          gamesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        className="w-full rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant hover:border-primary/45 p-2.5 flex items-center justify-between gap-2.5 text-left transition-colors active:scale-[0.99] cursor-pointer overflow-hidden"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <img
            src={casinoShortcutImg}
            alt="Cassino"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-lg object-cover shrink-0 border border-primary/25 bg-[#171920]"
          />
          <div className="flex flex-col min-w-0 flex-1">
            <span className="font-sora text-[14px] font-extrabold text-on-surface tracking-wide truncate">
              CASSINO 89R
            </span>
            <span className="flex items-center gap-1.5 text-[11px] font-space text-on-surface-variant min-w-0 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <strong className="text-on-surface tabular-nums font-bold shrink-0">5.507</strong>
              <span className="truncate">Jogando agora · Slots, Crash e Instantâneas</span>
            </span>
          </div>
        </div>
        <span className="material-symbols-outlined text-[20px] text-primary shrink-0 pr-1">
          arrow_forward
        </span>
      </button>

      {/* 3. BARRA DE BUSCA (PESQUISAR JOGOS) */}
      <div className="relative w-full">
        <div className="h-12 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant focus-within:border-primary/65 flex items-center gap-2.5 transition-colors">
          <span className="material-symbols-outlined text-[20px] text-on-surface-variant shrink-0">
            search
          </span>
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar jogos"
            aria-label="Pesquisar jogos"
            className="w-full bg-transparent text-[13px] font-space text-on-surface placeholder:text-on-surface-variant focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpar busca"
              className="w-8 h-8 rounded-lg hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[17px]">close</span>
            </button>
          )}
        </div>
      </div>

      {/* 4. TRILHA DE 7 DIAS (CARTÃO ESCURO UNIFICADO) */}
      <WarmupTrail
        player={player}
        isAuthenticated={isAuthenticated}
        onClaimDay={onClaimWarmupDay}
        onOpenDeposit={onOpenDeposit}
        onOpenAuth={onOpenAuth}
      />

      {/* 5. VITRINE TOP 3 — ÚLTIMOS JOGOS */}
      {visibleShowcase.length > 0 && (
        <section ref={gamesSectionRef} className="flex flex-col gap-3 w-full">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[20px] text-on-surface shrink-0">
                schedule
              </span>
              <h2 className="font-sora text-[16px] sm:text-[18px] font-bold text-on-surface truncate">
                Últimos Jogos
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Anterior"
                onClick={() => {
                  sound.playClick();
                  setShowcaseOffset(
                    (prev) => (prev - 1 + SHOWCASE_GAMES.length) % SHOWCASE_GAMES.length
                  );
                }}
                className="w-8 h-8 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_left</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  setActiveCategory('all');
                  setSearchQuery('');
                }}
                className="h-8 px-3 rounded-lg bg-surface-container-low border border-outline-variant hover:border-primary/50 text-[12px] font-space font-semibold text-on-surface cursor-pointer whitespace-nowrap"
              >
                Todos
              </button>
              <button
                type="button"
                aria-label="Próximo"
                onClick={() => {
                  sound.playClick();
                  setShowcaseOffset((prev) => (prev + 1) % SHOWCASE_GAMES.length);
                }}
                className="w-8 h-8 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface-variant hover:text-on-surface flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">chevron_right</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4 w-full">
            {visibleShowcase.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => handleOpenShowcaseCard(card)}
                className="group flex flex-col items-start text-left gap-1.5 cursor-pointer active:scale-[0.98] transition-transform min-w-0 w-full overflow-hidden"
              >
                <div className="relative w-full aspect-[3/4] rounded-2xl overflow-hidden border border-outline-variant group-hover:border-primary/70 bg-surface-container transition-colors">
                  {card.isTigerIcon ? (
                    <>
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,#78350f_0%,#1c1106_85%)]" />
                      <img
                        src={card.image}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover blur-md scale-125 opacity-60 pointer-events-none select-none"
                      />
                      <div className="absolute inset-0 flex items-center justify-center p-1 pointer-events-none">
                        <div className="w-[96%] aspect-[804/816] flex items-center justify-center overflow-hidden group-hover:scale-105 transition-transform duration-300">
                          <img
                            src={card.image}
                            alt={card.title}
                            referrerPolicy="no-referrer"
                            className="w-[127.36%] h-[125.49%] shrink-0 max-w-none pointer-events-none select-none"
                          />
                        </div>
                      </div>
                    </>
                  ) : card.isAviatorIcon ? (
                    <>
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,#4a1019_0%,#111520_85%)]" />
                      <img
                        src={aviatorImg}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover blur-md scale-125 opacity-45 pointer-events-none select-none"
                      />
                      <div className="absolute inset-0 flex items-center justify-center p-2 pointer-events-none">
                        <div className="w-[88%] aspect-square rounded-[22%] bg-[radial-gradient(circle_at_50%_35%,#1d2b45_0%,#0c1322_82%)] border-[1.5px] border-primary/60 shadow-[0_10px_24px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col items-center justify-center p-2 sm:p-3 gap-1 group-hover:scale-105 transition-transform duration-300">
                          <img
                            src={card.image}
                            alt={card.title}
                            referrerPolicy="no-referrer"
                            className="w-[84%] h-[74%] object-contain pointer-events-none select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.7)]"
                          />
                          <span className="font-space text-[6.5px] sm:text-[9px] font-bold tracking-wider uppercase text-primary/95 leading-none">
                            89R · CRASH
                          </span>
                        </div>
                      </div>
                    </>
                  ) : card.isXmasBadge ? (
                    <>
                      <img
                        src={XMAS_ASSET_PATHS.bgBaseStreet}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
                      />
                      <img
                        src={XMAS_ASSET_PATHS.guardiansIntroHeader}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="absolute inset-x-0 top-0 w-full h-[54%] object-cover object-top pointer-events-none select-none"
                      />
                      <div className="absolute inset-0 flex flex-col items-center justify-end pb-2 sm:pb-3 px-1 pointer-events-none bg-gradient-to-t from-[#090d16]/95 via-[#090d16]/25 to-transparent">
                        <div className="group-hover:scale-105 transition-transform duration-300 flex items-center justify-center">
                          <XmasLogo size="sm" className="w-[82px] sm:w-[118px]" />
                        </div>
                        <span className="mt-0.5 font-space text-[6.5px] sm:text-[9px] font-bold tracking-wider uppercase text-amber-300 leading-none">
                          MEGAWAYS™ · NOVO
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <img
                        src={card.image}
                        alt={card.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div
                        className={`absolute inset-x-0 bottom-0 h-[56%] bg-gradient-to-t ${card.accentGradient} pointer-events-none`}
                      />
                      <div className="absolute inset-x-1 sm:inset-x-2 bottom-1.5 sm:bottom-2.5 flex flex-col items-center text-center pointer-events-none overflow-hidden px-0.5">
                        <span className="font-['Barlow_Condensed',sans-serif] text-[9.5px] sm:text-[17px] font-extrabold uppercase tracking-tight leading-[1.05] text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] line-clamp-2 w-full">
                          {card.title}
                        </span>
                        {card.subTitle && (
                          <span className="font-['Barlow_Condensed',sans-serif] text-[9px] sm:text-[16px] font-extrabold uppercase tracking-tight leading-[1.05] text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] line-clamp-1 w-full">
                            {card.subTitle}
                          </span>
                        )}
                        <span className="mt-0.5 sm:mt-1 font-space text-[6.5px] sm:text-[9.5px] font-bold tracking-normal sm:tracking-wider uppercase text-white/95 truncate max-w-full">
                          {card.provider}
                        </span>
                      </div>
                    </>
                  )}

                  {card.badgeText && (
                    <div className="absolute top-1.5 left-1.5 sm:top-2 sm:left-2 w-8 h-8 sm:w-11 sm:h-11 rounded-full bg-[#111318]/90 border border-primary/70 flex flex-col items-center justify-center text-center leading-none p-0.5 sm:p-1 shadow-md pointer-events-none overflow-hidden">
                      <span className="text-[5px] sm:text-[7.5px] font-extrabold text-primary uppercase leading-none">
                        DROPS
                      </span>
                      <span className="text-[4.5px] sm:text-[6.5px] font-bold text-white uppercase mt-0.5 leading-none">
                        &amp; WINS
                      </span>
                    </div>
                  )}

                  {card.comingSoon && (
                    <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 px-1 sm:px-1.5 py-0.5 rounded-md bg-[#111318]/90 border border-outline-variant text-[6.5px] sm:text-[9px] font-space font-bold uppercase tracking-wide text-on-surface-variant pointer-events-none whitespace-nowrap">
                      Em Breve
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 px-0.5 text-[9.5px] sm:text-[11px] font-space text-on-surface-variant w-full min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <strong className="text-on-surface tabular-nums font-bold shrink-0">
                    {card.playersOnline}
                  </strong>
                  <span className="truncate">Jogadores</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 6. FILTROS, GANHADORES AO VIVO E CATÁLOGO COMPLETO (AVIATOR, MINES & SLOTS) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-surface-container-low border border-outline-variant overflow-x-auto no-scrollbar">
          {categories.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  sound.playClick();
                  setActiveCategory(cat.id);
                }}
                className={`h-10 px-3.5 rounded-lg font-space text-[12px] font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-primary-container text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">{cat.icon}</span>
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Winner Stream */}
        <div className="h-12 px-3.5 sm:px-4 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-2.5 min-w-0 lg:w-80 overflow-hidden">
          <div className="flex items-center gap-2 flex-1 min-w-0 overflow-hidden">
            <span className="material-symbols-outlined text-primary text-[18px] shrink-0">
              workspace_premium
            </span>
            <div
              className={`text-[11.5px] sm:text-[12px] font-space truncate min-w-0 flex-1 transition-all duration-300 ${
                tickerFading ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
              }`}
            >
              <strong className="text-on-surface">{currentWinner.name}</strong>{' '}
              <span className="text-on-surface-variant">ganhou</span>{' '}
              <strong className="text-primary tabular-nums">{currentWinner.amount}</strong>{' '}
              <span className="text-on-surface-variant">em {currentWinner.game}</span>
            </div>
          </div>
          <span className="text-[11px] font-space font-bold text-emerald-400 shrink-0 whitespace-nowrap">Ao Vivo</span>
        </div>
      </div>

      {/* Playable Casino Grid */}
      <section className="flex flex-col gap-3 w-full">
        <div className="flex items-center justify-between gap-2 px-0.5 min-w-0">
          <h2 className="text-[15px] sm:text-[18px] font-sora text-on-surface font-bold tracking-tight truncate min-w-0">
            {activeCategory === 'all'
              ? 'Catálogo de Jogos'
              : categories.find((c) => c.id === activeCategory)?.label}
          </h2>
          <span className="text-[11px] sm:text-[12px] font-space text-on-surface-variant tabular-nums shrink-0 whitespace-nowrap">
            {visibleGames.length} jogos disponíveis
          </span>
        </div>

        {visibleGames.length === 0 ? (
          <div className="rounded-2xl bg-surface-container-low border border-outline-variant p-6 flex flex-col items-center text-center gap-3">
            <span className="material-symbols-outlined text-[34px] text-primary">search_off</span>
            <div className="flex flex-col gap-1">
              <span className="font-sora text-[15px] font-bold text-on-surface">
                Nenhum jogo encontrado para "{searchQuery}"
              </span>
              <span className="font-space text-[12px] text-on-surface-variant">
                Tente buscar por Fortune Tiger, Aviator, Fortune Rabbit ou Mines.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}
              className="h-10 px-4 rounded-xl bg-primary-container text-on-primary font-space text-[12px] font-extrabold cursor-pointer"
            >
              Mostrar Todos os Jogos
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3 w-full">
            {visibleGames.map((game) => {
              const hasImage = Boolean(game.image) && !failedImages[game.id];
              return (
                <article
                  key={game.id}
                  onClick={() => {
                    sound.playClick();
                    onSelectGame(game.id);
                  }}
                  className="group rounded-2xl overflow-hidden bg-surface-container-low border border-outline-variant hover:border-primary/50 transition-colors flex flex-col min-w-0 cursor-pointer"
                >
                  <div className="relative w-full aspect-[4/3] bg-surface-container overflow-hidden flex items-center justify-center">
                    {hasImage && game.isIconBadge ? (
                      <>
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,#4a280a_0%,#14161b_82%)]" />
                        <img
                          src={game.image}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover blur-xl scale-150 opacity-45 pointer-events-none select-none"
                        />
                        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                          <div className="h-[92%] aspect-[804/816] flex items-center justify-center overflow-hidden group-hover:scale-105 transition-transform duration-300">
                            <img
                              src={game.image}
                              alt={game.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [game.id]: true }))
                              }
                              className="w-[127.36%] h-[125.49%] shrink-0 max-w-none pointer-events-none select-none drop-shadow-[0_10px_20px_rgba(0,0,0,0.65)]"
                            />
                          </div>
                        </div>
                      </>
                    ) : hasImage && game.isAviatorBadge ? (
                      <>
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,#4a1019_0%,#14161b_82%)]" />
                        <img
                          src={aviatorImg}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover blur-xl scale-150 opacity-45 pointer-events-none select-none"
                        />
                        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                          <div className="h-[88%] aspect-square rounded-[22%] bg-[radial-gradient(circle_at_50%_35%,#1d2b45_0%,#0c1322_82%)] border-[1.5px] border-primary/55 shadow-[0_10px_22px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col items-center justify-center p-2.5 gap-0.5 group-hover:scale-105 transition-transform duration-300">
                            <img
                              src={game.image}
                              alt={game.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((prev) => ({ ...prev, [game.id]: true }))
                              }
                              className="w-[84%] h-[76%] object-contain pointer-events-none select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.7)]"
                            />
                            <span className="font-space text-[8px] sm:text-[9px] font-bold tracking-wider uppercase text-primary/95 leading-none">
                              89R · CRASH
                            </span>
                          </div>
                        </div>
                      </>
                    ) : game.isXmasBadge ? (
                      <>
                        <img
                          src={XMAS_ASSET_PATHS.bgBaseStreet}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
                        />
                        <img
                          src={XMAS_ASSET_PATHS.guardiansIntroHeader}
                          alt={game.title}
                          referrerPolicy="no-referrer"
                          className="relative z-0 w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300 pointer-events-none select-none"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#090d16]/85 via-transparent to-transparent pointer-events-none" />
                        <div className="absolute bottom-2 inset-x-0 z-10 flex items-center justify-center group-hover:scale-105 transition-transform duration-300 pointer-events-none">
                          <XmasLogo size="sm" className="w-[105px] sm:w-[126px]" />
                        </div>
                      </>
                    ) : hasImage ? (
                      <img
                        src={game.image}
                        alt={game.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [game.id]: true }))
                        }
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-surface-container via-surface-container-low to-primary/15 flex items-center justify-center">
                        <span className="material-symbols-outlined text-[46px] text-primary">
                          {game.fallbackIcon}
                        </span>
                      </div>
                    )}
                    <div
                      className={`absolute inset-0 bg-gradient-to-t ${
                        game.isIconBadge || game.isAviatorBadge || game.isXmasBadge
                          ? 'from-surface-container-lowest/35'
                          : 'from-surface-container-lowest/90'
                      } via-transparent to-transparent pointer-events-none`}
                    />
                  </div>

                  <div className="p-2.5 sm:p-3.5 flex flex-col gap-2 sm:gap-2.5 flex-1 justify-between min-w-0 overflow-hidden">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center justify-between gap-1.5 text-[9.5px] sm:text-[11px] font-space min-w-0">
                        <span className="text-primary font-semibold truncate">{game.provider}</span>
                        <span className="flex items-center gap-1 text-on-surface-variant shrink-0 tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          {game.playersCount}
                        </span>
                      </div>
                      <h3 className="text-[13px] sm:text-[15px] font-sora text-on-surface font-bold truncate leading-tight">
                        {game.title}
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] font-space text-on-surface-variant leading-snug line-clamp-2 break-words">
                        {game.highlight}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        sound.playClick();
                        onSelectGame(game.id);
                      }}
                      className={`w-full h-10 sm:h-11 px-2 rounded-xl font-space text-[11px] sm:text-[12px] flex items-center justify-center gap-1 sm:gap-1.5 active:scale-95 transition-all cursor-pointer overflow-hidden ${
                        game.comingSoon
                          ? 'bg-surface-container-high border border-outline-variant text-on-surface-variant hover:border-primary/40 font-bold'
                          : 'bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-extrabold'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px] sm:text-[17px] shrink-0">
                        {game.comingSoon ? 'schedule' : 'play_arrow'}
                      </span>
                      <span className="truncate">{game.ctaLabel}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 7. ATALHOS DE DEPÓSITO & APP INSTALÁVEL */}
      <section className={`grid grid-cols-1 ${isInstalled ? '' : 'md:grid-cols-2'} gap-3 w-full`}>
        <div className="rounded-2xl p-4 bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3 overflow-hidden min-w-0">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-surface-container-high border border-primary/35 text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">bolt</span>
            </div>
            <div className="flex flex-col min-w-0 gap-0.5 flex-1">
              <span className="text-[12px] font-space text-primary font-semibold leading-snug break-words">
                Bônus de 500% (5X) no 1º PIX
              </span>
              <span className="text-[13.5px] sm:text-[14px] font-sora text-on-surface font-bold leading-snug tabular-nums break-words">
                Deposite R$ 20 e jogue com R$ 100
              </span>
            </div>
          </div>
          <button
            onClick={() => {
              sound.playClick();
              onOpenDeposit();
            }}
            className="h-11 w-full sm:w-auto px-4 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-extrabold active:scale-95 transition-transform shrink-0 cursor-pointer whitespace-nowrap flex items-center justify-center"
            type="button"
          >
            Depositar
          </button>
        </div>

        {!isInstalled && (
          <div className="rounded-2xl p-4 bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3 overflow-hidden min-w-0">
            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl bg-surface-container-high border border-outline-variant text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">install_mobile</span>
              </div>
              <div className="flex flex-col min-w-0 gap-0.5 flex-1">
                <span className="text-[12px] font-space text-on-surface-variant leading-snug break-words">
                  Aplicativo na Tela Inicial
                </span>
                <span className="text-[13.5px] sm:text-[14px] font-sora text-on-surface font-bold leading-snug break-words">
                  Acesso rápido em tela cheia
                </span>
              </div>
            </div>
            <button
              onClick={() => {
                sound.playClick();
                onOpenInstall();
              }}
              className="h-11 w-full sm:w-auto px-4 rounded-xl bg-surface-container-high hover:bg-surface-bright border border-outline-variant text-on-surface font-space text-[12px] font-bold active:scale-95 transition-transform shrink-0 cursor-pointer whitespace-nowrap flex items-center justify-center"
              type="button"
            >
              Instalar
            </button>
          </div>
        )}
      </section>

      {/* 8. RODAPÉ DE CONFIANÇA */}
      <footer className="w-full pt-4 pb-4 flex flex-col items-center text-center gap-2 text-on-surface-variant text-[12px] font-space border-t border-outline-variant/60">
        <div className="flex flex-wrap items-center justify-center gap-3 text-on-surface font-semibold">
          <span className="flex items-center gap-1">
            <span className="material-symbols-outlined text-[15px] text-primary">lock</span>
            SSL Seguro
          </span>
          <span aria-hidden="true">·</span>
          <span
            onClick={handleSubtleAuditTap}
            className="flex items-center gap-1 select-none"
          >
            <span className="material-symbols-outlined text-[15px] text-primary">verified</span>
            Jogo Justo (RNG Auditável)
          </span>
          <span aria-hidden="true">·</span>
          <span>+18</span>
        </div>
      </footer>
    </div>
  );
};
