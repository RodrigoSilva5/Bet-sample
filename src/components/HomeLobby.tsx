import React, { useState, useEffect, useRef } from 'react';
import { GameId, PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { WarmupTrail } from './WarmupTrail';
import heroTigerGoldImg from '../assets/images/hero_tiger_gold_1796953654422.jpg';
import gatesOlympusImg from '../assets/images/card_gates_olympus_1796953655344.jpg';
import fortuneRabbitImg from '../assets/images/card_fortune_rabbit_1796953655406.jpg';
import casinoShortcutImg from '../assets/images/shortcut_casino_gold_1796953657440.jpg';
import aviatorImg from '../assets/images/card_aviator_crash_1795706802554.jpg';
import spacemanImg from '../assets/images/card_spaceman_crash_1795706803644.jpg';
import minesGemsImg from '../assets/images/card_mines_gems_1795706803650.jpg';
import { preloadFortuneTigerAssets } from '../game/AssetProcessor';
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
  searchFocusNonce?: number;
  onSelectGame: (gameId: GameId) => void;
  onOpenDeposit: () => void;
  onOpenAuth: () => void;
  onClaimWarmupDay: () => void;
  onOpenInstall: () => void;
  onOpenHiddenAudit?: () => void;
}

const WINNERS = [
  { name: 'Alexandre P.', amount: 'R$ 1.240,00', game: 'Spaceman' },
  { name: 'Camila V.', amount: 'R$ 4.890,50', game: 'Fortune Tiger' },
  { name: 'Marcos T.', amount: 'R$ 820,00', game: 'Aviator' },
  { name: 'Beatriz L.', amount: 'R$ 2.500,00', game: 'Mines Ouro' },
  { name: 'Rafael S.', amount: 'R$ 9.140,00', game: 'Fortune Tiger' },
  { name: 'Lucas M.', amount: 'R$ 3.420,00', game: 'Quantum Dice' },
];

interface HeroSlide {
  id: string;
  multiplierBadge: string;
  kicker: string;
  headline: string;
  subtitle: string;
  image: string;
  primaryCta: string;
  primaryAction: 'slot' | 'crash' | 'mines';
}

const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'tiger-welcome',
    multiplierBadge: '500x',
    kicker: 'Cassino Online · Jogos com Alta Taxa de Retorno',
    headline: 'Comece Agora com R$ 50,00 de Bônus de Boas-Vindas',
    subtitle:
      'Entre direto no Fortune Tiger ou Aviator sem cadastro longo. Ganhe no bônus e salve seu progresso quando quiser.',
    image: heroTigerGoldImg,
    primaryCta: 'Jogar Agora Grátis',
    primaryAction: 'slot',
  },
  {
    id: 'gates-olympus',
    multiplierBadge: '1.000x',
    kicker: 'Torneio Drops & Wins · Multiplicadores Ao Vivo',
    headline: 'Acelere seu Rollover nos Slots Populares',
    subtitle:
      'Fortune Tiger conta 100% no rollover com giros instantâneos e saques via PIX sem burocracia.',
    image: gatesOlympusImg,
    primaryCta: 'Jogar Slots Agora',
    primaryAction: 'slot',
  },
  {
    id: 'fortune-rabbit',
    multiplierBadge: '5.000x',
    kicker: 'Clássicos PG · Bônus Diário na Trilha',
    headline: 'Jogue 7 Dias e Reduza seu Rollover',
    subtitle:
      'Complete missões simples por dia na Trilha de 7 Dias para desbloquear bônus extras.',
    image: fortuneRabbitImg,
    primaryCta: 'Abrir Fortune Slot',
    primaryAction: 'slot',
  },
  {
    id: 'aviator-crash',
    multiplierBadge: '150x',
    kicker: 'Crash Games · Cashout Instantâneo',
    headline: 'Decole no Aviator com Multiplicadores Reais',
    subtitle:
      'Acompanhe o gráfico ao vivo, faça saque automático e garanta lucros antes da queda.',
    image: aviatorImg,
    primaryCta: 'Voar no Aviator',
    primaryAction: 'crash',
  },
  {
    id: 'mines-ouro',
    multiplierBadge: '98x',
    kicker: 'Instantâneas · Estratégia & Controle',
    headline: 'Mines Ouro com 1 a 24 Minas Configuráveis',
    subtitle:
      'Escolha o nível de risco, revele diamantes dourados e saque a qualquer momento.',
    image: minesGemsImg,
    primaryCta: 'Abrir Mines Ouro',
    primaryAction: 'mines',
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
  noticeTitle?: string;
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
    id: 'fortune-rabbit',
    targetGameId: 'fortune-rabbit',
    title: 'FORTUNE RABBIT',
    provider: 'PG SOFT',
    playersOnline: 198,
    image: fortuneRabbitImg,
    accentGradient: 'from-[#db2777] via-[#db2777]/70 to-transparent',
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
  playersCount: number;
  fallbackIcon: string;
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
    id: 'fortune-rabbit',
    title: 'Fortune Rabbit',
    provider: 'PG Soft · Slots',
    highlight: '3×3 · Coelho da Fortuna 10x',
    category: 'slots',
    ctaLabel: 'Jogar Agora',
    image: fortuneRabbitImg,
    playersCount: 198,
    fallbackIcon: 'cruelty_free',
  },
  {
    id: 'gates-olympus',
    title: 'Gates of Olympus',
    provider: 'Pragmatic Play',
    highlight: 'Super Scatter · Raios até 15x',
    category: 'slots',
    ctaLabel: 'Jogar Agora',
    image: gatesOlympusImg,
    playersCount: 246,
    fallbackIcon: 'bolt',
  },
  {
    id: 'crash',
    title: 'Aviator',
    provider: 'Crash Games',
    highlight: 'Cashout Ao Vivo · Multiplicador 150x',
    category: 'crash',
    ctaLabel: 'Voar Agora',
    image: aviatorImg,
    playersCount: 412,
    fallbackIcon: 'flight_takeoff',
  },
  {
    id: 'mines',
    title: 'Mines Ouro',
    provider: 'Instantâneas',
    highlight: '1 a 24 Minas · Saque a Qualquer Hora',
    category: 'instant',
    ctaLabel: 'Abrir Jogo',
    image: minesGemsImg,
    playersCount: 329,
    fallbackIcon: 'diamond',
  },
  {
    id: 'spaceman',
    title: 'Spaceman',
    provider: 'Crash Games',
    highlight: 'Arena Turbo · Saque Automático',
    category: 'crash',
    ctaLabel: 'Jogar Agora',
    image: spacemanImg,
    playersCount: 284,
    fallbackIcon: 'rocket_launch',
  },
  {
    id: 'plinko',
    title: 'Plinko Turbo',
    provider: 'Instantâneas',
    highlight: '8 a 16 Fileiras · Até 93x',
    category: 'instant',
    ctaLabel: 'Jogar Agora',
    playersCount: 192,
    fallbackIcon: 'grain',
  },
  {
    id: 'dice',
    title: 'Quantum Dice',
    provider: 'Instantâneas',
    highlight: 'Chance 0.01% - 98% · Auditável',
    category: 'instant',
    ctaLabel: 'Jogar Agora',
    playersCount: 89,
    fallbackIcon: 'ifl',
  },
];

export const HomeLobby: React.FC<HomeLobbyProps> = ({
  isAuthenticated,
  player,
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
    }, 1200);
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
    : orderedShowcase;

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

            <div className="relative z-10 flex flex-col gap-2 w-full max-w-[82%] sm:max-w-xl">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-[12px] font-space text-primary font-semibold">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#241f12]/90 border border-primary/45 text-primary font-sora text-[11px] font-extrabold tabular-nums">
                  <span className="material-symbols-outlined text-[13px]">bolt</span>
                  <span>{activeSlide.multiplierBadge}</span>
                </span>
                <span className="text-primary/95">{activeSlide.kicker}</span>
              </div>

              <h1 className="font-sora text-[20px] sm:text-[31px] font-extrabold text-on-surface leading-[1.18] text-balance break-words">
                {activeSlideIdx === 0 && isAuthenticated && player.firstDepositClaimed
                  ? 'Multiplicador 500% Ativo nos Jogos Populares'
                  : activeSlide.headline}
              </h1>

              <p className="font-space text-[12px] sm:text-[14px] text-on-surface-variant max-w-md leading-relaxed">
                {activeSlideIdx === 0 && isAuthenticated
                  ? `Saldo disponível: ${formatBRL(playableBalance)}. Conclua a Trilha de 7 Dias para acelerar seu rollover.`
                  : activeSlide.subtitle}
              </p>
            </div>

            <div className="relative z-10 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 pt-4 w-full">
              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onSelectGame(activeSlide.primaryAction);
                }}
                className="h-12 px-3 sm:px-6 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[13px] sm:text-[14px] font-extrabold shadow-[0_8px_24px_rgba(245,185,56,0.28)] active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[19px]">play_arrow</span>
                <span className="truncate">{activeSlide.primaryCta}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.playClick();
                  onOpenDeposit();
                }}
                className="h-12 px-3 sm:px-5 rounded-xl bg-[#111318]/90 hover:bg-surface-container border border-primary/50 text-primary font-sora text-[13px] sm:text-[14px] font-bold active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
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
        className="w-full rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant hover:border-primary/45 p-2.5 flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99] cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={casinoShortcutImg}
            alt="Cassino"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-lg object-cover shrink-0 border border-primary/25 bg-[#171920]"
          />
          <div className="flex flex-col min-w-0">
            <span className="font-sora text-[14px] font-extrabold text-on-surface tracking-wide truncate">
              CASSINO 89R
            </span>
            <span className="flex items-center gap-1.5 text-[11px] font-space text-on-surface-variant whitespace-nowrap mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <strong className="text-on-surface tabular-nums font-bold">5.507</strong>
              <span>Jogando agora · Slots, Crash e Instantâneas</span>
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

          <div className="grid grid-cols-3 gap-2.5 sm:gap-4 w-full">
            {visibleShowcase.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => handleOpenShowcaseCard(card)}
                className="group flex flex-col items-start text-left gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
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
                      <div className="absolute inset-x-2 bottom-2.5 flex flex-col items-center text-center pointer-events-none">
                        <span className="font-['Barlow_Condensed',sans-serif] text-[13px] sm:text-[18px] font-extrabold uppercase tracking-tight leading-[1.02] text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                          {card.title}
                        </span>
                        {card.subTitle && (
                          <span className="font-['Barlow_Condensed',sans-serif] text-[12px] sm:text-[17px] font-extrabold uppercase tracking-tight leading-[1.02] text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                            {card.subTitle}
                          </span>
                        )}
                        <span className="mt-1 font-space text-[8px] sm:text-[10px] font-bold tracking-wider uppercase text-white/95">
                          {card.provider}
                        </span>
                      </div>
                    </>
                  )}

                  {card.badgeText && (
                    <div className="absolute top-2 left-2 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#111318]/90 border border-primary/70 flex flex-col items-center justify-center text-center leading-none p-1 shadow-md pointer-events-none">
                      <span className="text-[7px] sm:text-[8px] font-extrabold text-primary uppercase">
                        DROPS
                      </span>
                      <span className="text-[6px] sm:text-[7px] font-bold text-white uppercase mt-0.5">
                        &amp; WINS
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 px-0.5 text-[11px] font-space text-on-surface-variant">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <strong className="text-on-surface tabular-nums font-bold">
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
        <div className="h-12 px-4 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3 min-w-0 lg:w-80">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-primary text-[18px] shrink-0">
              workspace_premium
            </span>
            <div
              className={`text-[12px] font-space truncate transition-all duration-300 ${
                tickerFading ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
              }`}
            >
              <strong className="text-on-surface">{currentWinner.name}</strong>{' '}
              <span className="text-on-surface-variant">ganhou</span>{' '}
              <strong className="text-primary tabular-nums">{currentWinner.amount}</strong>{' '}
              <span className="text-on-surface-variant">em {currentWinner.game}</span>
            </div>
          </div>
          <span className="text-[11px] font-space font-bold text-emerald-400 shrink-0">Ao Vivo</span>
        </div>
      </div>

      {/* Playable Casino Grid */}
      <section className="flex flex-col gap-3 w-full">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-[16px] sm:text-[18px] font-sora text-on-surface font-bold tracking-tight">
            {activeCategory === 'all'
              ? 'Aviator, Mines & Mais Jogos'
              : categories.find((c) => c.id === activeCategory)?.label}
          </h2>
          <span className="text-[12px] font-space text-on-surface-variant tabular-nums">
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
                Tente buscar por Aviator, Mines, Fortune Tiger ou Plinko.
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
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 w-full">
            {visibleGames.map((game) => {
              const hasImage = Boolean(game.image) && !failedImages[game.id];
              return (
                <article
                  key={game.id}
                  className="group rounded-2xl overflow-hidden bg-surface-container-low border border-outline-variant hover:border-primary/50 transition-colors flex flex-col"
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
                        game.isIconBadge
                          ? 'from-surface-container-lowest/35'
                          : 'from-surface-container-lowest/90'
                      } via-transparent to-transparent pointer-events-none`}
                    />
                  </div>

                  <div className="p-3.5 flex flex-col gap-2.5 flex-1 justify-between">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-space">
                        <span className="text-primary font-semibold truncate">{game.provider}</span>
                        <span className="flex items-center gap-1 text-on-surface-variant shrink-0 tabular-nums">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          {game.playersCount}
                        </span>
                      </div>
                      <h3 className="text-[15px] font-sora text-on-surface font-bold truncate">
                        {game.title}
                      </h3>
                      <p className="text-[11px] font-space text-on-surface-variant truncate">
                        {game.highlight}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        sound.playClick();
                        onSelectGame(game.id);
                      }}
                      className="w-full h-11 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-extrabold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-[17px]">play_arrow</span>
                      <span>{game.ctaLabel}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 7. ATALHOS DE DEPÓSITO & APP INSTALÁVEL */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full">
        <div className="rounded-2xl p-4 bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-surface-container-high border border-primary/35 text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">bolt</span>
            </div>
            <div className="flex flex-col min-w-0 gap-0.5">
              <span className="text-[12px] font-space text-primary font-semibold leading-snug">
                Bônus de 500% (5X) no 1º PIX
              </span>
              <span className="text-[14px] font-sora text-on-surface font-bold leading-snug tabular-nums">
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

        <div className="rounded-2xl p-4 bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-surface-container-high border border-outline-variant text-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">install_mobile</span>
            </div>
            <div className="flex flex-col min-w-0 gap-0.5">
              <span className="text-[12px] font-space text-on-surface-variant leading-snug">
                Aplicativo na Tela Inicial
              </span>
              <span className="text-[14px] font-sora text-on-surface font-bold leading-snug">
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
