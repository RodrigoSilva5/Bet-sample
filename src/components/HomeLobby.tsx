import React, { useState, useEffect } from 'react';
import { GameId, PlayerState } from '../types/casino';
import { formatBRL } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { WarmupTrail } from './WarmupTrail';
import heroBannerImg from '../assets/images/hero_bet_banner_1795706801496.jpg';
import fortuneTigerImg from '../assets/images/card_fortune_tiger_1795706801851.jpg';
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

interface LobbyGameCard {
  id: GameId;
  title: string;
  provider: string;
  highlight: string;
  category: 'slots' | 'crash' | 'instant';
  ctaLabel: string;
  image?: string;
  fallbackIcon: string;
}

const LOBBY_GAMES: LobbyGameCard[] = [
  {
    id: 'slot',
    title: 'Fortune Tiger',
    provider: 'Slots Populares',
    highlight: 'Até 5.000x · Alta Taxa de Retorno',
    category: 'slots',
    ctaLabel: 'Jogar Agora',
    image: fortuneTigerImg,
    fallbackIcon: 'casino',
  },
  {
    id: 'crash',
    title: 'Aviator',
    provider: 'Crash Games',
    highlight: 'Cashout Ao Vivo · Multiplicador 150x',
    category: 'crash',
    ctaLabel: 'Voar Agora',
    image: aviatorImg,
    fallbackIcon: 'flight_takeoff',
  },
  {
    id: 'spaceman',
    title: 'Spaceman',
    provider: 'Crash Games',
    highlight: 'Arena Turbo · Saque Automático',
    category: 'crash',
    ctaLabel: 'Jogar Agora',
    image: spacemanImg,
    fallbackIcon: 'rocket_launch',
  },
  {
    id: 'mines',
    title: 'Mines Ouro',
    provider: 'Instantâneas',
    highlight: '1 a 24 Minas · Saque a Qualquer Hora',
    category: 'instant',
    ctaLabel: 'Abrir Jogo',
    image: minesGemsImg,
    fallbackIcon: 'diamond',
  },
  {
    id: 'fortune-tiger',
    title: '89R Reels 3x3',
    provider: 'Slots Clássicas',
    highlight: '5 Linhas · Carta Wild 10x',
    category: 'slots',
    ctaLabel: 'Girar Agora',
    fallbackIcon: 'stars',
  },
  {
    id: 'plinko',
    title: 'Plinko Turbo',
    provider: 'Instantâneas',
    highlight: '8 a 16 Fileiras · Até 93x',
    category: 'instant',
    ctaLabel: 'Jogar Agora',
    fallbackIcon: 'grain',
  },
  {
    id: 'dice',
    title: 'Quantum Dice',
    provider: 'Instantâneas',
    highlight: 'Chance 0.01% - 98% · Auditável',
    category: 'instant',
    ctaLabel: 'Jogar Agora',
    fallbackIcon: 'ifl',
  },
];

export const HomeLobby: React.FC<HomeLobbyProps> = ({
  isAuthenticated,
  player,
  onSelectGame,
  onOpenDeposit,
  onOpenAuth,
  onClaimWarmupDay,
  onOpenInstall,
  onOpenHiddenAudit,
}) => {
  const [activeCategory, setActiveCategory] = useState<'all' | 'slots' | 'crash' | 'instant'>('all');
  const [winnerIdx, setWinnerIdx] = useState(0);
  const [tickerFading, setTickerFading] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const hiddenTapRef = React.useRef<{ count: number; lastTap: number }>({ count: 0, lastTap: 0 });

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

  const categories: { id: 'all' | 'slots' | 'crash' | 'instant'; label: string; icon: string }[] = [
    { id: 'all', label: 'Populares', icon: 'local_fire_department' },
    { id: 'slots', label: 'Slots Populares', icon: 'casino' },
    { id: 'crash', label: 'Crash Games', icon: 'rocket_launch' },
    { id: 'instant', label: 'Instantâneas', icon: 'diamond' },
  ];

  const visibleGames =
    activeCategory === 'all'
      ? LOBBY_GAMES
      : LOBBY_GAMES.filter((g) => g.category === activeCategory);

  return (
    <div className="flex flex-col w-full gap-5 select-none pb-24 md:pb-12 pt-3">
      {/* 1. HERO BET PADRÃO (IMEDIATO SEM BARREIRA DE CADASTRO) */}
      <section className="home-lobby-banner relative w-full rounded-2xl overflow-hidden border border-outline-variant bg-surface-container-low">
        <div className="relative w-full min-h-[220px] sm:min-h-[250px] flex flex-col justify-between p-4 sm:p-7">
          {!failedImages['hero'] ? (
            <img
              src={heroBannerImg}
              alt="Cassino Online 89R"
              referrerPolicy="no-referrer"
              onError={() => setFailedImages((prev) => ({ ...prev, hero: true }))}
              className="absolute inset-0 w-full h-full object-cover object-right opacity-85"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-b sm:bg-gradient-to-r from-surface-container-lowest/95 via-surface-container-lowest/90 to-surface-container-lowest/75 sm:to-surface-container-lowest/35" />

          <div className="relative z-10 flex flex-col gap-2 w-full max-w-xl">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] sm:text-[12px] font-space text-secondary font-semibold">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-secondary-container/15 border border-secondary/45 text-secondary font-sora text-[11px] font-extrabold tabular-nums animate-[pulse_2.4s_ease-in-out_infinite] motion-reduce:animate-none">
                <span className="material-symbols-outlined text-[14px]">bolt</span>
                <span>500x</span>
              </span>
              <span>Cassino Online</span>
              <span aria-hidden="true">·</span>
              <span>Jogos com Alta Taxa de Retorno</span>
            </div>

            <h1 className="font-sora text-[21px] sm:text-[32px] font-extrabold text-on-surface leading-[1.2] text-balance break-words">
              {!isAuthenticated || !player.firstDepositClaimed
                ? 'Comece Agora com R$ 50,00 de Bônus de Boas-Vindas'
                : 'Multiplicador 500% Ativo nos Jogos Populares'}
            </h1>

            <p className="font-space text-[13px] sm:text-[14px] text-on-surface-variant max-w-md leading-relaxed">
              {isAuthenticated
                ? `Saldo disponível: ${formatBRL(playableBalance)}. Conclua a Trilha de 7 Dias para acelerar seu rollover.`
                : 'Entre direto no Fortune Tiger ou Aviator sem cadastro longo. Ganhe no bônus e salve seu progresso quando quiser.'}
            </p>
          </div>

          <div className="relative z-10 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-4 w-full">
            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onSelectGame('slot');
              }}
              className="h-12 w-full sm:w-auto px-5 sm:px-6 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-sora text-[14px] font-bold shadow-[0_8px_24px_rgba(225,29,72,0.45)] active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[20px]">play_arrow</span>
              <span>Jogar Agora Grátis</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sound.playClick();
                onOpenDeposit();
              }}
              className="h-12 w-full sm:w-auto px-5 rounded-xl bg-surface-container-high/95 hover:bg-surface-bright border border-secondary-container/50 text-secondary font-space text-[13px] font-bold active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]">qr_code_2</span>
              <span>Depositar PIX (5X)</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. TRILHA DE 7 DIAS DE AQUECIMENTO (ACELERA ROLLOVER) */}
      <WarmupTrail
        player={player}
        isAuthenticated={isAuthenticated}
        onClaimDay={onClaimWarmupDay}
        onOpenDeposit={onOpenDeposit}
        onOpenAuth={onOpenAuth}
      />

      {/* 3. FAIXA DE GANHADORES AO VIVO & FILTRO DE CATEGORIAS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 p-1 rounded-xl bg-surface-container-low border border-outline-variant overflow-x-auto no-scrollbar">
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
                className={`h-10 px-4 rounded-lg font-space text-[13px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-primary-container text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]">{cat.icon}</span>
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Winner Stream */}
        <div className="h-12 px-4 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3 min-w-0 lg:w-80">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-secondary text-[18px] shrink-0">
              workspace_premium
            </span>
            <div
              className={`text-[12px] font-space truncate transition-all duration-300 ${
                tickerFading ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'
              }`}
            >
              <strong className="text-on-surface">{currentWinner.name}</strong>{' '}
              <span className="text-on-surface-variant">ganhou</span>{' '}
              <strong className="text-secondary tabular-nums">{currentWinner.amount}</strong>{' '}
              <span className="text-on-surface-variant">em {currentWinner.game}</span>
            </div>
          </div>
          <span className="text-[11px] font-space font-semibold text-primary shrink-0">Ao Vivo</span>
        </div>
      </div>

      {/* 4. JOGOS POPULARES (SLOTS & CRASH EM DESTAQUE) */}
      <section className="flex flex-col gap-3 w-full">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[18px] font-sora text-on-surface font-bold tracking-tight">
            {activeCategory === 'all'
              ? 'Slots Populares & Crash Games'
              : categories.find((c) => c.id === activeCategory)?.label}
          </h2>
          <span className="text-[12px] font-space text-on-surface-variant tabular-nums">
            {visibleGames.length} jogos disponíveis
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 w-full">
          {visibleGames.map((game) => {
            const hasImage = Boolean(game.image) && !failedImages[game.id];
            return (
              <article
                key={game.id}
                className="group rounded-2xl overflow-hidden bg-surface-container-low border border-outline-variant hover:border-secondary-container/60 transition-colors flex flex-col"
              >
                <div className="relative w-full aspect-[4/3] bg-surface-container overflow-hidden flex items-center justify-center">
                  {hasImage ? (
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
                    <div className="w-full h-full bg-gradient-to-br from-surface-container via-surface-container-low to-primary-fixed-dim/20 flex items-center justify-center">
                      <span className="material-symbols-outlined text-[48px] text-secondary">
                        {game.fallbackIcon}
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-surface-container-lowest via-transparent to-transparent" />
                </div>

                <div className="p-3.5 flex flex-col gap-2.5 flex-1 justify-between">
                  <div className="flex flex-col gap-0.5">
                    <div className="text-[11px] font-space text-secondary font-semibold truncate">
                      {game.provider}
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
                    className="w-full h-11 rounded-xl bg-primary-container hover:bg-primary-fixed-dim text-on-primary font-space text-[12px] font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-[17px]">play_arrow</span>
                    <span>{game.ctaLabel}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 5. ATALHOS DE DEPÓSITO & APP INSTALÁVEL */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full">
        <div className="rounded-2xl p-4 bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-secondary-container/15 border border-secondary/30 text-secondary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]">bolt</span>
            </div>
            <div className="flex flex-col min-w-0 gap-0.5">
              <span className="text-[12px] font-space text-secondary font-semibold leading-snug">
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
            className="h-11 w-full sm:w-auto px-4 rounded-xl bg-secondary-container hover:bg-secondary text-on-secondary font-space text-[12px] font-bold active:scale-95 transition-transform shrink-0 cursor-pointer whitespace-nowrap flex items-center justify-center"
            type="button"
          >
            Depositar
          </button>
        </div>

        <div className="rounded-2xl p-4 bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-surface-container-high text-on-surface flex items-center justify-center shrink-0">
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

      {/* 6. RODAPÉ DE CONFIANÇA */}
      <footer className="w-full pt-4 pb-4 flex flex-col items-center text-center gap-2 text-on-surface-variant text-[12px] font-space border-t border-outline-variant/60">
        <div className="flex flex-wrap items-center justify-center gap-3 text-on-surface font-semibold">
          <span className="flex items-center gap-1">
            <span className="material-symbols-outlined text-[15px] text-secondary">lock</span>
            SSL Seguro
          </span>
          <span aria-hidden="true">·</span>
          <span
            onClick={handleSubtleAuditTap}
            className="flex items-center gap-1 select-none"
          >
            <span className="material-symbols-outlined text-[15px] text-secondary">verified</span>
            Jogo Justo (RNG Auditável)
          </span>
          <span aria-hidden="true">·</span>
          <span>+18</span>
        </div>
      </footer>
    </div>
  );
};
