import React, { useState, useEffect, useRef } from 'react';
import { PlayerState, LiveBettor } from '../types/casino';
import { formatBRL, generateCrashPoint, sha256 } from '../utils/provablyFair';
import { sound } from '../utils/audio';
import { CYBER_AVATARS } from '../services/authStorage';

interface CrashArenaProps {
  player: PlayerState;
  onUpdateBalance: (newBalanceCents: number, logItem?: { type: 'bet' | 'win'; amountCents: number; game: string }) => void;
  onRequireDeposit?: () => void;
}

type RoundStatus = 'waiting' | 'flying' | 'crashed';

interface NeonSpark {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  opacity: number;
  life: number;
  maxLife: number;
  shape: 'star' | 'diamond' | 'circle';
}

export const CrashArena: React.FC<CrashArenaProps> = ({
  player,
  onUpdateBalance,
  onRequireDeposit,
}) => {
  // Flight state
  const [roundStatus, setRoundStatus] = useState<RoundStatus>('flying');
  const [currentMultiplier, setCurrentMultiplier] = useState<number>(1.00);
  const [crashPoint, setCrashPoint] = useState<number>(() => generateCrashPoint());
  const [roundHash, setRoundHash] = useState<string>('7f8c9b2a0e4d6a8f1c3b5e7d9a0f4431e8c9d2b1a0');
  const [recentMultipliers, setRecentMultipliers] = useState<number[]>([1.42, 5.10, 14.85, 2.05, 1.12, 18.40, 3.88, 8.65, 1.25, 2.14]);
  const [countdown, setCountdown] = useState<number>(5.0);

  // Sparks / Neon Particles state & refs (Activated when >= 2.0x)
  const [sparks, setSparks] = useState<NeonSpark[]>([]);
  const sparksRef = useRef<NeonSpark[]>([]);
  const sparkIdCounter = useRef<number>(0);
  const hasCrossed2xRef = useRef<boolean>(false);
  const hasCrossed10xRef = useRef<boolean>(false);

  // Psychological triggers: Screen shake & real-time cashout FOMO alert
  const [arenaShake, setArenaShake] = useState<boolean>(false);
  const [recentCashoutAlert, setRecentCashoutAlert] = useState<{ name: string; amountCents: number; mult: number } | null>(null);

  // Active panel tab & betting state
  const [activeTab, setActiveTab] = useState<'A' | 'B'>('A');
  const [betAAmountCents, setBetAAmountCents] = useState<number>(1000); // R$ 10,00
  const [betBAmountCents, setBetBAmountCents] = useState<number>(2000); // R$ 20,00
  const [isAutoA, setIsAutoA] = useState<boolean>(false);
  const [autoCashoutA, setAutoCashoutA] = useState<number>(2.00);

  // User in-flight state for current round
  const [hasBetInRound, setHasBetInRound] = useState<boolean>(false);
  const [userCashedOut, setUserCashedOut] = useState<boolean>(false);
  const [userCashedOutMult, setUserCashedOutMult] = useState<number>(0);
  const [userWonCents, setUserWonCents] = useState<number>(0);
  const [queuedNextRoundBet, setQueuedNextRoundBet] = useState<boolean>(false);

  // Live Simulated Bettors
  const [liveBettors, setLiveBettors] = useState<LiveBettor[]>([
    {
      id: 'b1',
      name: 'Thiago Silva',
      avatar: CYBER_AVATARS[0].url,
      betCents: 10000,
      status: 'flying',
    },
    {
      id: 'b2',
      name: 'Beatriz M.',
      avatar: CYBER_AVATARS[1].url,
      betCents: 5000,
      status: 'flying',
    },
    {
      id: 'b3',
      name: 'Lucas Crash99',
      avatar: CYBER_AVATARS[2].url,
      betCents: 20000,
      status: 'flying',
    },
    {
      id: 'b4',
      name: 'Gabriel_VIP',
      avatar: CYBER_AVATARS[3].url,
      betCents: 50000,
      status: 'flying',
    },
  ]);

  const activeBetCents = activeTab === 'A' ? betAAmountCents : betBAmountCents;
  const setActiveBetCents = activeTab === 'A' ? setBetAAmountCents : setBetBAmountCents;

  const flightStartRef = useRef<number>(Date.now());
  const animationFrameRef = useRef<number | null>(null);

  // Generate SHA-256 for provably fair round
  useEffect(() => {
    sha256(`vortex_seed_${Date.now()}_${crashPoint}`).then((h) => setRoundHash(h));
  }, [crashPoint]);

  // Main Flight Loop
  useEffect(() => {
    if (roundStatus !== 'flying') return;

    sound.startRocketHum();
    flightStartRef.current = Date.now();

    const tick = () => {
      const elapsedSeconds = (Date.now() - flightStartRef.current) / 1000;
      // Exponential flight curve formula
      const newMult = Math.min(150.0, 1.00 + 0.06 * Math.pow(elapsedSeconds, 1.85) + 0.15 * elapsedSeconds);
      setCurrentMultiplier(newMult);
      sound.updateRocketPitch(newMult);

      // Neon Sparks Emission when Multiplier >= 2.0x
      if (newMult >= 2.0) {
        // First crossing of 2.0x: milestone chime and explosion of sparks
        if (!hasCrossed2xRef.current) {
          hasCrossed2xRef.current = true;
          sound.playMilestone2x();

          const tipProgress = Math.min(1, (newMult - 1.0) / 18.0);
          const apexX = 20 + tipProgress * 295;
          const apexY = 200 - Math.pow(tipProgress, 0.7) * 165;
          const burstPalette = ['#e11d48', '#fbbf24', '#ffffff', '#fb7185', '#f59e0b', '#fde68a'];

          for (let i = 0; i < 22; i++) {
            const angle = (Math.PI * 2 * i) / 22 + (Math.random() - 0.5) * 0.4;
            const spd = 1.2 + Math.random() * 3.4;
            sparksRef.current.push({
              id: ++sparkIdCounter.current,
              x: apexX,
              y: apexY,
              vx: Math.cos(angle) * spd,
              vy: Math.sin(angle) * spd,
              size: 2.2 + Math.random() * 3.2,
              color: burstPalette[i % burstPalette.length],
              opacity: 1,
              life: 0,
              maxLife: 26 + Math.floor(Math.random() * 16),
              shape: i % 3 === 0 ? 'star' : i % 3 === 1 ? 'diamond' : 'circle',
            });
          }
        }

        // Continuous streaming sparks from rocket tip
        const tipProgress = Math.min(1, (newMult - 1.0) / 18.0);
        const apexX = 20 + tipProgress * 295;
        const apexY = 200 - Math.pow(tipProgress, 0.7) * 165;
        const streamPalette = ['#fbbf24', '#e11d48', '#ffffff', '#f59e0b', '#fb7185', '#fde68a'];

        // Spawn 2 sparks per frame
        for (let j = 0; j < 2; j++) {
          const spread = (Math.random() - 0.45) * 2.2;
          sparksRef.current.push({
            id: ++sparkIdCounter.current,
            x: apexX + (Math.random() - 0.5) * 4,
            y: apexY + (Math.random() - 0.5) * 4,
            vx: -1.2 - Math.random() * 2.4,
            vy: spread,
            size: 1.8 + Math.random() * 2.6,
            color: streamPalette[Math.floor(Math.random() * streamPalette.length)],
            opacity: 1,
            life: 0,
            maxLife: 18 + Math.floor(Math.random() * 14),
            shape: Math.random() > 0.45 ? 'star' : Math.random() > 0.5 ? 'diamond' : 'circle',
          });
        }
      }

      // Update particle physics and life decay
      if (sparksRef.current.length > 0) {
        const updatedSparks: NeonSpark[] = [];
        for (const p of sparksRef.current) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.04; // subtle gravity
          p.life += 1;
          p.opacity = Math.max(0, 1 - (p.life / p.maxLife));
          if (p.life < p.maxLife) {
            updatedSparks.push(p);
          }
        }
        // Limit active particles to 45 for max 60fps performance
        sparksRef.current = updatedSparks.slice(-45);
        setSparks([...sparksRef.current]);
      }

      // Check auto-cashout for player
      if (hasBetInRound && !userCashedOut && isAutoA && newMult >= autoCashoutA) {
        handleCashout(autoCashoutA);
      }

      // 10.0x Altitude Danger / Thrill Tremor
      if (newMult >= 10.0 && !hasCrossed10xRef.current) {
        hasCrossed10xRef.current = true;
        setArenaShake(true);
        setTimeout(() => setArenaShake(false), 300);
      }

      // Random bot cashouts with real-time psychological live alert
      setLiveBettors((prev) =>
        prev.map((b) => {
          if (b.status === 'flying' && Math.random() < 0.04 && newMult > 1.3) {
            const cashedCents = Math.floor((b.betCents * newMult * 100) / 100);
            setRecentCashoutAlert({
              name: b.name,
              amountCents: cashedCents,
              mult: newMult,
            });
            setTimeout(() => setRecentCashoutAlert(null), 2200);
            return {
              ...b,
              status: 'cashed',
              cashedOutMultiplier: newMult,
              cashedOutCents: cashedCents,
            };
          }
          return b;
        })
      );

      // Check Crash
      if (newMult >= crashPoint) {
        // EXPLOSION / CRASH EVENT
        sound.playCrashBoom();
        setRoundStatus('crashed');
        setCurrentMultiplier(crashPoint);
        setArenaShake(true);
        setTimeout(() => setArenaShake(false), 450);

        // Update Bettors that didn't cash out
        setLiveBettors((prev) =>
          prev.map((b) => (b.status === 'flying' ? { ...b, status: 'crashed' } : b))
        );

        // Prepend to history
        setRecentMultipliers((prev) => [crashPoint, ...prev.slice(0, 14)]);

        // Start countdown to next round
        let count = 5.0;
        setCountdown(count);
        const timer = setInterval(() => {
          count -= 0.1;
          setCountdown(Math.max(0, count));
          if (count <= 0) {
            clearInterval(timer);
            startNewRound();
          }
        }, 100);

        return;
      }

      animationFrameRef.current = requestAnimationFrame(tick);
    };

    animationFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      sound.stopRocketHum();
    };
  }, [roundStatus, crashPoint, hasBetInRound, userCashedOut, isAutoA, autoCashoutA]);

  const startNewRound = () => {
    const nextTarget = generateCrashPoint();
    setCrashPoint(nextTarget);
    setCurrentMultiplier(1.00);

    // Reset 2.0x & 10x milestones, cashout alerts and spark particles
    hasCrossed2xRef.current = false;
    hasCrossed10xRef.current = false;
    setRecentCashoutAlert(null);
    sparksRef.current = [];
    setSparks([]);

    const willBet = queuedNextRoundBet;
    setHasBetInRound(willBet);
    setUserCashedOut(false);
    setUserCashedOutMult(0);
    setUserWonCents(0);
    setQueuedNextRoundBet(false);

    if (willBet) {
      onUpdateBalance(player.realBalanceCents - activeBetCents, {
        type: 'bet',
        amountCents: activeBetCents,
        game: 'Crash Live',
      });
      sound.playBet();
    }

    // Reset bot bettors
    setLiveBettors([
      {
        id: 'b1',
        name: 'Thiago Silva',
        avatar: CYBER_AVATARS[0].url,
        betCents: 10000,
        status: 'flying',
      },
      {
        id: 'b2',
        name: 'Beatriz M.',
        avatar: CYBER_AVATARS[1].url,
        betCents: 5000,
        status: 'flying',
      },
      {
        id: 'b3',
        name: 'Lucas Crash99',
        avatar: CYBER_AVATARS[2].url,
        betCents: 20000,
        status: 'flying',
      },
      {
        id: 'b4',
        name: 'Gabriel_VIP',
        avatar: CYBER_AVATARS[3].url,
        betCents: 50000,
        status: 'flying',
      },
    ]);

    setRoundStatus('flying');
  };

  const handleCashout = (forcedMult?: number) => {
    if (roundStatus !== 'flying' || !hasBetInRound || userCashedOut) return;
    const mult = forcedMult || currentMultiplier;
    const winAmount = Math.floor(activeBetCents * mult);

    sound.playCashout();
    setUserCashedOut(true);
    setUserCashedOutMult(mult);
    setUserWonCents(winAmount);

    onUpdateBalance(player.realBalanceCents + winAmount, {
      type: 'win',
      amountCents: winAmount,
      game: 'Crash Live',
    });
  };

  const handleToggleBetNextRound = () => {
    sound.playClick();
    if (player.realBalanceCents < activeBetCents) {
      onRequireDeposit?.();
      return;
    }
    if (roundStatus === 'crashed') {
      setQueuedNextRoundBet(!queuedNextRoundBet);
    } else if (!hasBetInRound) {
      setQueuedNextRoundBet(true);
    }
  };

  // Bézier calculation coordinates:
  // Starts at P0(20, 200). Curve bends towards apex as multiplier increases.
  const progressRatio = Math.min(1, (currentMultiplier - 1.0) / 18.0);
  const endX = 20 + progressRatio * 295;
  const endY = 200 - Math.pow(progressRatio, 0.7) * 165;
  const projectedProfitCents = Math.floor(activeBetCents * currentMultiplier);

  return (
    <div className="flex flex-col w-full px-3 gap-2 select-none pb-20 pt-1">
      {/* 1. RECENT ROUNDS MULTIPLIER RIBBON */}
      <section aria-label="Histórico de Multiplicadores" className="w-full overflow-hidden">
        <div className="flex items-center justify-between mb-1 px-1">
          <div className="flex items-center gap-1.5 text-on-surface-variant">
            <span className="material-symbols-outlined text-[15px] text-primary-container">history</span>
            <span className="font-space text-[11px] uppercase tracking-wider font-semibold">
              Histórico Recente
            </span>
          </div>
          <span className="text-[10px] font-space text-primary font-bold">Ao Vivo</span>
        </div>

        {/* Scrollable ribbon of pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          {recentMultipliers.map((m, idx) => {
            let badgeClass = 'bg-surface-container-high/70 text-on-surface-variant';
            let dot = <span className="w-1.5 h-1.5 rounded-full bg-outline"></span>;

            if (m < 1.2) {
              badgeClass = 'bg-error-container/60 text-error';
              dot = <span className="w-1.5 h-1.5 rounded-full bg-error"></span>;
            } else if (m >= 10.0) {
              badgeClass = 'bg-gradient-to-r from-tertiary-container/30 to-tertiary-fixed-dim/20 text-tertiary-fixed shadow-[0_0_12px_rgba(255,186,38,0.35)]';
              dot = (
                <span className="material-symbols-outlined text-[12px] text-tertiary-fixed-dim" style={{ fontVariationSettings: "'FILL' 1" }}>
                  star
                </span>
              );
            } else if (m >= 2.0) {
              badgeClass = 'bg-surface-container-high/90 text-primary-container shadow-[0_0_10px_rgba(225,29,72,0.35)]';
              dot = <span className="w-1.5 h-1.5 rounded-full bg-primary-container"></span>;
            }

            return (
              <div
                key={idx}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[12px] font-space font-bold tabular-nums flex items-center gap-1 border border-surface-container-highest/30 ${badgeClass}`}
              >
                {dot}
                <span>{m.toFixed(2)}x</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. DYNAMIC CURVE CANVAS (LIVE ARENA) */}
      <section className={`relative w-full rounded-[22px] overflow-hidden bg-surface-container-lowest/85 backdrop-blur-2xl p-3 shadow-[0_16px_36px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,255,255,0.12)] border border-surface-container-highest/40 flex flex-col justify-between min-h-[195px] transition-transform ${
        arenaShake ? 'animate-cabinet-tremor' : ''
      }`}>
        {/* Glows */}
        <div className="absolute -top-16 -right-16 w-52 h-52 rounded-full bg-primary-container/15 blur-3xl pointer-events-none"></div>
        <div className="absolute -bottom-20 -left-12 w-60 h-60 rounded-full bg-secondary-container/10 blur-3xl pointer-events-none"></div>

        {/* Ambient Victory Glow when >= 2.0x */}
        {currentMultiplier >= 2.0 && roundStatus === 'flying' && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-36 rounded-full bg-tertiary-fixed/15 blur-3xl pointer-events-none animate-pulse"></div>
        )}

        {/* HUD Top Bar */}
        <div className="relative z-20 flex items-center justify-between gap-2">
          {roundStatus === 'flying' ? (
            <div className={`flex items-center gap-2 px-3 py-1 rounded-full shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)] transition-colors duration-300 ${
              currentMultiplier >= 2.0 ? 'bg-tertiary-container/30 border border-tertiary-fixed-dim/40 shadow-[0_0_14px_rgba(255,186,38,0.35)]' : 'bg-surface-container-high/80'
            }`}>
              <span className="relative flex h-2 w-2">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-80 ${currentMultiplier >= 2.0 ? 'bg-tertiary-fixed' : 'bg-primary-container'}`}></span>
                <span className={`relative inline-flex rounded-full h-2 w-2 ${currentMultiplier >= 2.0 ? 'bg-tertiary-fixed shadow-[0_0_10px_#ffba26]' : 'bg-primary-container shadow-[0_0_8px_#e11d48]'}`}></span>
              </span>
              <span className={`font-space text-[11px] tracking-wider uppercase font-bold ${currentMultiplier >= 2.0 ? 'text-tertiary-fixed' : 'text-primary'}`}>
                {currentMultiplier >= 2.0 ? 'Voo Turbo • 2.0x+ Ativo' : 'Voo Ativo • Apostas Fechadas'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-container/20 backdrop-blur-md shadow-[0_0_15px_rgba(245,158,11,0.3)]">
              <span className="material-symbols-outlined text-[16px] text-secondary-container animate-spin" style={{ animationDuration: '3s' }}>
                crisis_alert
              </span>
              <span className="text-[11px] font-space uppercase tracking-wider text-secondary font-bold">
                Explosão @ Voo Encerrado
              </span>
            </div>
          )}

          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container/60 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)]">
            <span className="material-symbols-outlined text-[15px] text-tertiary-fixed-dim">groups</span>
            <span className="font-space text-[11px] text-on-surface font-semibold tabular-nums">
              2.840 no voo
            </span>
          </div>
        </div>

        {/* Real-time FOMO Cashout Popup */}
        {recentCashoutAlert && roundStatus === 'flying' && (
          <div className="relative z-30 self-center my-0.5 px-3 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 shadow-[0_0_16px_rgba(16,185,129,0.5)] backdrop-blur-md flex items-center gap-1.5 animate-bounce">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
            <span className="font-space text-[10px] text-emerald-300 font-extrabold">
              💰 {recentCashoutAlert.name} ejetou: +{formatBRL(recentCashoutAlert.amountCents)} ({recentCashoutAlert.mult.toFixed(2)}x)!
            </span>
          </div>
        )}

        {/* SVG Canvas Area */}
        <div className="relative w-full h-40 flex flex-col justify-end mt-1">
          <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none" preserveAspectRatio="none" viewBox="0 0 360 220">
            <defs>
              <linearGradient id="curveGradient" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.2" />
                <stop offset="60%" stopColor="#e11d48" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#fb7185" stopOpacity="1" />
              </linearGradient>
              <linearGradient id="curveGradient2x" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.3" />
                <stop offset="35%" stopColor="#e11d48" stopOpacity="0.9" />
                <stop offset="70%" stopColor="#ffb703" stopOpacity="1" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
              </linearGradient>
              <linearGradient id="areaGlow" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={roundStatus === 'crashed' ? '#fbbf24' : currentMultiplier >= 2.0 ? '#ffb703' : '#e11d48'} stopOpacity="0.32" />
                <stop offset="60%" stopColor={currentMultiplier >= 2.0 ? '#ff8c00' : '#0099ff'} stopOpacity="0.08" />
                <stop offset="100%" stopColor="#0e0f12" stopOpacity="0.0" />
              </linearGradient>
              <filter id="neonBlur" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <filter id="goldGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Altitude Guideline Grid */}
            <line x1="20" y1="170" x2="340" y2="170" stroke={currentMultiplier >= 2.0 ? '#ffb70366' : '#33343f'} strokeWidth={currentMultiplier >= 2.0 ? '1.2' : '0.8'} strokeDasharray="3 3" />
            <line x1="20" y1="120" x2="340" y2="120" stroke="#33343f" strokeWidth="0.8" strokeDasharray="3 3" />
            <line x1="20" y1="70" x2="340" y2="70" stroke="#33343f" strokeWidth="0.8" strokeDasharray="3 3" />

            <text x="24" y="166" fill={currentMultiplier >= 2.0 ? '#ffb703' : '#849495'} fontSize="9" fontWeight="700" fontFamily="Space Grotesk">2x ✨</text>
            <text x="24" y="116" fill="#849495" fontSize="9" fontWeight="600" fontFamily="Space Grotesk">5x</text>
            <text x="24" y="66" fill="#849495" fontSize="9" fontWeight="600" fontFamily="Space Grotesk">10x</text>

            {/* Bézier Area Fill */}
            <path
              d={`M 20 200 C ${20 + progressRatio * 140} 195, ${20 + progressRatio * 240} 110, ${endX} ${endY} L ${endX} 200 Z`}
              fill="url(#areaGlow)"
            />

            {/* Bézier Stroke */}
            <path
              d={`M 20 200 C ${20 + progressRatio * 140} 195, ${20 + progressRatio * 240} 110, ${endX} ${endY}`}
              fill="none"
              stroke={roundStatus === 'crashed' ? '#fbbf24' : currentMultiplier >= 2.0 ? 'url(#curveGradient2x)' : 'url(#curveGradient)'}
              strokeWidth={currentMultiplier >= 2.0 ? '5.2' : '4.5'}
              strokeLinecap="round"
              filter="url(#neonBlur)"
            />

            {/* DYNAMIC NEON SPARKS & GLOWING PARTICLES (Triggered when >= 2.0x) */}
            {sparks.map((s) => {
              if (s.shape === 'star') {
                const r = s.size * 1.5;
                const rInner = s.size * 0.45;
                const pts = `${s.x},${s.y - r} ${s.x + rInner},${s.y - rInner} ${s.x + r},${s.y} ${s.x + rInner},${s.y + rInner} ${s.x},${s.y + r} ${s.x - rInner},${s.y + rInner} ${s.x - r},${s.y} ${s.x - rInner},${s.y - rInner}`;
                return (
                  <polygon
                    key={s.id}
                    points={pts}
                    fill={s.color}
                    opacity={s.opacity}
                    filter="url(#neonBlur)"
                  />
                );
              }
              if (s.shape === 'diamond') {
                const d = s.size * 1.25;
                const pts = `${s.x},${s.y - d} ${s.x + d},${s.y} ${s.x},${s.y + d} ${s.x - d},${s.y}`;
                return (
                  <polygon
                    key={s.id}
                    points={pts}
                    fill={s.color}
                    opacity={s.opacity}
                    filter="url(#neonBlur)"
                  />
                );
              }
              return (
                <circle
                  key={s.id}
                  cx={s.x}
                  cy={s.y}
                  r={s.size}
                  fill={s.color}
                  opacity={s.opacity}
                  filter="url(#neonBlur)"
                />
              );
            })}

            {/* Rocket Tip / Apex */}
            {roundStatus === 'flying' ? (
              <g transform={`translate(${endX}, ${endY})`}>
                {/* 2.0x+ Victory Energy Aura & Rotating Rings */}
                {currentMultiplier >= 2.0 && (
                  <g>
                    {/* Rotating Gold Dash Ring */}
                    <circle cx="0" cy="0" r="22" stroke="#ffb703" strokeWidth="1.6" strokeDasharray="4 3" fill="none" opacity="0.85">
                      <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="2s" repeatCount="indefinite" />
                    </circle>
                    {/* Pulsing Cyan Shield */}
                    <circle cx="0" cy="0" r="16" stroke="#e11d48" strokeWidth="1.2" opacity="0.75" fill="#ffb703" fillOpacity="0.12">
                      <animate attributeName="r" values="14;18;14" dur="0.9s" repeatCount="indefinite" />
                      <animate attributeName="opacity" values="0.8;0.3;0.8" dur="0.9s" repeatCount="indefinite" />
                    </circle>
                    {/* Central 4-point Golden Star Flare */}
                    <polygon
                      points="0,-18 3.5,-4 18,0 3.5,4 0,18 -3.5,4 -18,0 -3.5,-4"
                      fill="#ffe169"
                      opacity="0.85"
                      filter="url(#goldGlow)"
                    >
                      <animateTransform attributeName="transform" type="rotate" from="0" to="-360" dur="3s" repeatCount="indefinite" />
                    </polygon>
                  </g>
                )}

                <circle cx="0" cy="0" r="14" fill={currentMultiplier >= 2.0 ? '#ffb703' : '#e11d48'} opacity="0.28">
                  <animate attributeName="r" values="10;16;10" dur="1.2s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.35;0.12;0.35" dur="1.2s" repeatCount="indefinite" />
                </circle>
                <circle cx="0" cy="0" r="6" fill={currentMultiplier >= 2.0 ? '#ffb703' : '#e11d48'} filter="url(#neonBlur)" />
                <circle cx="0" cy="0" r="3" fill="#ffffff" />
              </g>
            ) : (
              /* Crash explosion shards */
              <g transform={`translate(${endX}, ${endY})`}>
                <circle cx="0" cy="0" r="18" fill="#fbbf24" opacity="0.3" className="animate-ping" />
                <circle cx="0" cy="0" r="8" fill="#ffd9e0" />
                <circle cx="-12" cy="-10" r="2.5" fill="#ffd387" />
                <circle cx="14" cy="-8" r="2" fill="#e11d48" />
                <circle cx="10" cy="12" r="3" fill="#fbbf24" />
              </g>
            )}
          </svg>

          {/* Central Multiplier HUD */}
          <div className="relative z-10 flex flex-col items-center justify-center text-center pb-6">
            {roundStatus === 'flying' ? (
              <>
                {/* 2.0x+ Victory Celebration Badge */}
                {currentMultiplier >= 2.0 && (
                  <div className="flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500/20 via-cyan-500/25 to-pink-500/20 border border-amber-400/50 shadow-[0_0_18px_rgba(255,183,3,0.5)] backdrop-blur-md mb-0.5 animate-bounce">
                    <span className="material-symbols-outlined text-[13px] text-amber-300 animate-spin" style={{ animationDuration: '3s' }}>
                      auto_awesome
                    </span>
                    <span className="font-space text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-300 drop-shadow-[0_0_8px_rgba(255,183,3,0.8)]">
                      ✨ MULTIPLICADOR 2X+ DOBRADO! ✨
                    </span>
                  </div>
                )}

                <div className="flex items-baseline justify-center gap-0.5">
                  <span
                    className={`font-sora text-[52px] sm:text-[60px] font-black tracking-tight tabular-nums transition-all duration-300 ${
                      currentMultiplier >= 2.0
                        ? 'text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 via-amber-300 to-yellow-400 drop-shadow-[0_0_36px_rgba(255,183,3,0.9)] scale-105'
                        : 'text-primary drop-shadow-[0_0_32px_rgba(225,29,72,0.5)] animate-[pulse_2s_ease-in-out_infinite]'
                    }`}
                  >
                    {currentMultiplier.toFixed(2)}
                  </span>
                  <span
                    className={`font-sora text-[28px] font-bold ${
                      currentMultiplier >= 2.0
                        ? 'text-amber-300 drop-shadow-[0_0_20px_rgba(255,183,3,0.9)]'
                        : 'text-primary-container drop-shadow-[0_0_16px_rgba(225,29,72,0.55)]'
                    }`}
                  >
                    x
                  </span>
                </div>
                {hasBetInRound && !userCashedOut && (
                  <div className="mt-0.5 px-3.5 py-1 rounded-full bg-surface-container-high/90 shadow-[0_6px_16px_rgba(0,0,0,0.5),inset_0_1px_1px_rgba(225,29,72,0.3)] flex items-center gap-1.5 border border-primary/30">
                    <span className="material-symbols-outlined text-[15px] text-tertiary-fixed-dim" style={{ fontVariationSettings: "'FILL' 1" }}>
                      payments
                    </span>
                    <span className="font-space text-[11px] text-on-surface font-semibold">LUCRO PROJETADO:</span>
                    <span className="font-space text-[12px] text-tertiary-fixed font-bold tabular-nums">
                      {formatBRL(projectedProfitCents)}
                    </span>
                  </div>
                )}
                {userCashedOut && (
                  <div className="mt-0.5 px-3 py-1 rounded-full bg-primary-container/20 text-primary-container font-space text-[11px] font-bold border border-primary/40 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[15px]">check_circle</span>
                    <span>VOCÊ EJETOU EM {userCashedOutMult.toFixed(2)}x (+{formatBRL(userWonCents)})</span>
                  </div>
                )}
              </>
            ) : (
              /* CRASHED DISPLAY */
              <div className="flex flex-col items-center">
                <span className="text-[11px] font-space uppercase font-bold tracking-widest text-secondary-fixed-dim/90 drop-shadow-[0_0_8px_rgba(245,158,11,0.45)]">
                  FLEW AWAY AT
                </span>
                <h1 className="font-sora text-[50px] font-black text-secondary-container tracking-tight drop-shadow-[0_0_32px_rgba(245,158,11,0.6)] animate-pulse tabular-nums">
                  {currentMultiplier.toFixed(2)}x
                </h1>
                {hasBetInRound && !userCashedOut && (
                  <div className="mt-1 flex flex-col items-center gap-0.5">
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container/80 backdrop-blur-md shadow-[0_4px_12px_rgba(147,0,10,0.5)] border border-error/30 animate-pulse">
                      <span className="material-symbols-outlined text-[15px] text-error">cancel</span>
                      <span className="text-[11px] font-space font-bold text-on-error-container">
                        Você não ejetou: -{formatBRL(activeBetCents)}
                      </span>
                    </div>
                    <span className="text-[10px] font-space text-amber-300 font-bold drop-shadow-[0_0_8px_rgba(255,183,3,0.8)]">
                      💥 BATEU NA TRAVE! O próximo voo pode ser o seu grande lucro!
                    </span>
                  </div>
                )}
                {userCashedOut && (
                  <div className="mt-1 flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-container/20 text-primary-container font-space text-[11px] font-bold border border-primary/40">
                    <span className="material-symbols-outlined text-[15px]">verified</span>
                    <span>Vitória Garantida: +{formatBRL(userWonCents)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Countdown Progress Bar (Post-Crash) */}
        {roundStatus === 'crashed' && (
          <div className="relative z-20 w-full flex flex-col gap-1 pt-1">
            <div className="flex items-center justify-between text-[11px] font-space text-on-surface-variant">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-[13px] text-primary-container">hourglass_top</span>
                Preparando próximo lançamento
              </span>
              <span className="font-bold text-primary tabular-nums">{countdown.toFixed(1)}s</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-primary-fixed-dim via-primary-container to-tertiary-fixed transition-all duration-100 ease-linear rounded-full shadow-[0_0_8px_rgba(225,29,72,0.5)]"
                style={{ width: `${(countdown / 5.0) * 100}%` }}
              ></div>
            </div>
          </div>
        )}
      </section>

      {/* 3. TACTILE DUAL BETTING COCKPIT */}
      <section className="flex flex-col gap-2 p-3 rounded-[22px] bg-surface-container-low/95 backdrop-blur-2xl shadow-[0_12px_28px_rgba(0,0,0,0.6)] border border-surface-container-highest/40">
        {/* Panel A vs Panel B + Manual / Auto */}
        <div className="flex items-center justify-between">
          <div className="flex p-1 rounded-full bg-surface-container-lowest/80 shadow-[inset_0_2px_4px_rgba(0,0,0,0.7)]">
            <button
              onClick={() => {
                sound.playClick();
                setActiveTab('A');
              }}
              className={`px-3.5 py-1 rounded-full font-space text-[12px] font-bold transition-all ${
                activeTab === 'A'
                  ? 'bg-surface-container text-primary-container shadow-[0_2px_8px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.15)]'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              type="button"
            >
              Aposta A
            </button>
            <button
              onClick={() => {
                sound.playClick();
                setActiveTab('B');
              }}
              className={`px-3.5 py-1 rounded-full font-space text-[12px] font-medium transition-all ${
                activeTab === 'B'
                  ? 'bg-surface-container text-primary-container shadow-[0_2px_8px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.15)] font-bold'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
              type="button"
            >
              Aposta B
            </button>
          </div>

          {/* Toggle Manual / Auto */}
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-low shadow-[inset_0_1px_1px_rgba(255,255,255,0.06)] border border-surface-container-highest/30">
            <span className={`font-space text-[10px] font-bold ${!isAutoA ? 'text-primary' : 'text-on-surface-variant'}`}>
              MANUAL
            </span>
            <button
              onClick={() => {
                sound.playClick();
                setIsAutoA(!isAutoA);
              }}
              aria-label="Alternar modo automático"
              className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors ${
                isAutoA ? 'bg-primary-container justify-end' : 'bg-surface-container-highest justify-start'
              }`}
              type="button"
            >
              <span className={`w-3 h-3 rounded-full ${isAutoA ? 'bg-on-primary' : 'bg-outline-variant'} transition-transform`}></span>
            </button>
            <span className={`font-space text-[10px] font-bold ${isAutoA ? 'text-primary' : 'text-on-surface-variant'}`}>
              AUTO
            </span>
          </div>
        </div>

        {/* Bet Stepper */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-on-surface-variant px-1">
            <span className="font-space text-[10px] uppercase font-bold tracking-wider">
              Valor da Aposta (BRL)
            </span>
            <span className="font-space text-[10px] tabular-nums text-primary-fixed-dim">
              Saldo: {formatBRL(player.realBalanceCents)}
            </span>
          </div>
          <div className="flex items-center rounded-2xl bg-surface-container-lowest/90 shadow-[inset_0_2px_4px_rgba(0,0,0,0.7)] p-1.5 gap-2 border border-surface-container-highest/30">
            <button
              onClick={() => {
                sound.playClick();
                setActiveBetCents(Math.max(100, activeBetCents - 500));
              }}
              className="w-10 h-10 rounded-xl bg-surface-container-high/90 text-on-surface flex items-center justify-center active:scale-95 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.1)] transition-transform"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">remove</span>
            </button>
            <div className="flex-1 flex items-baseline justify-center gap-1">
              <span className="font-space text-[12px] text-outline font-bold">R$</span>
              <span className="font-sora text-[20px] font-bold text-primary tabular-nums">
                {(activeBetCents / 100).toFixed(2).replace('.', ',')}
              </span>
            </div>
            <button
              onClick={() => {
                sound.playClick();
                setActiveBetCents(Math.min(player.realBalanceCents, activeBetCents + 500));
              }}
              className="w-10 h-10 rounded-xl bg-surface-container-high/90 text-on-surface flex items-center justify-center active:scale-95 shadow-[0_2px_6px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.1)] transition-transform"
              type="button"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
            </button>
          </div>
        </div>

        {/* Quick Chips */}
        <div className="grid grid-cols-5 gap-1.5">
          <button
            onClick={() => {
              sound.playClick();
              setActiveBetCents(activeBetCents + 500);
            }}
            className="py-1.5 rounded-full bg-surface-container/70 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)] active:bg-surface-container-high font-space text-[11px] text-on-surface-variant font-bold"
            type="button"
          >
            +5
          </button>
          <button
            onClick={() => {
              sound.playClick();
              setActiveBetCents(activeBetCents + 1000);
            }}
            className="py-1.5 rounded-full bg-surface-container/70 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)] active:bg-surface-container-high font-space text-[11px] text-on-surface-variant font-bold"
            type="button"
          >
            +10
          </button>
          <button
            onClick={() => {
              sound.playClick();
              setActiveBetCents(Math.max(100, Math.floor(activeBetCents / 2)));
            }}
            className="py-1.5 rounded-full bg-surface-container/70 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)] active:bg-surface-container-high font-space text-[11px] text-on-surface-variant font-bold"
            type="button"
          >
            1/2
          </button>
          <button
            onClick={() => {
              sound.playClick();
              setActiveBetCents(Math.min(player.realBalanceCents, activeBetCents * 2));
            }}
            className="py-1.5 rounded-full bg-surface-container-high text-primary-fixed shadow-[0_2px_8px_rgba(0,0,0,0.3),inset_0_1px_1px_rgba(225,29,72,0.3)] font-space text-[11px] font-bold"
            type="button"
          >
            2X
          </button>
          <button
            onClick={() => {
              sound.playClick();
              setActiveBetCents(Math.min(player.realBalanceCents, 50000));
            }}
            className="py-1.5 rounded-full bg-surface-container/70 shadow-[inset_0_1px_1px_rgba(255,255,255,0.08)] active:bg-surface-container-high font-space text-[11px] text-secondary-fixed font-bold"
            type="button"
          >
            MAX
          </button>
        </div>

        {/* Auto-Cashout Selector */}
        <div className="flex items-center justify-between p-2.5 rounded-2xl bg-surface-container-lowest/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)] border border-surface-container-highest/20">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-primary-container">speed</span>
            <div className="flex flex-col text-left">
              <span className="font-space text-[11px] text-on-surface font-bold leading-tight">
                Auto Retirada
              </span>
              <span className="font-space text-[10px] text-outline">Ejetar no multiplicador alvo</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={autoCashoutA}
              onChange={(e) => {
                sound.playClick();
                setAutoCashoutA(parseFloat(e.target.value));
              }}
              className="bg-surface-container-high text-primary font-sora text-[12px] font-bold rounded-lg px-2 py-1 outline-none border border-primary/20"
            >
              <option value="1.50">1.50x</option>
              <option value="2.00">2.00x</option>
              <option value="3.00">3.00x</option>
              <option value="5.00">5.00x</option>
              <option value="10.00">10.00x</option>
            </select>
          </div>
        </div>

        {/* MAIN CTA BUTTON */}
        <div className="pt-1">
          {roundStatus === 'flying' && hasBetInRound && !userCashedOut ? (
            /* ACTIVE FLIGHT CASHOUT BUTTON */
            <button
              onClick={() => handleCashout()}
              className="w-full h-14 rounded-full bg-gradient-to-r from-primary-fixed-dim via-primary-container to-primary text-on-primary font-sora text-[18px] font-black uppercase flex items-center justify-center gap-2 shadow-[0_0_32px_rgba(225,29,72,0.45),inset_0_1px_2px_rgba(255,255,255,0.6)] active:scale-[0.98] transition-transform animate-pulse cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-[22px] font-bold">arrow_downward</span>
              <span>RETIRAR {formatBRL(projectedProfitCents)}</span>
              <span className="px-2 py-0.5 rounded-full bg-on-primary/20 text-on-primary font-space text-[11px] tabular-nums">
                {currentMultiplier.toFixed(2)}x
              </span>
            </button>
          ) : roundStatus === 'flying' && userCashedOut ? (
            /* ALREADY CASHED OUT STATE */
            <div className="w-full h-14 rounded-full bg-surface-container-high/80 text-primary-container font-sora text-[15px] font-bold flex items-center justify-center gap-2 border border-primary/30 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]">
              <span className="material-symbols-outlined text-[20px]">check_circle</span>
              <span>SAQUE CONCLUÍDO ({userCashedOutMult.toFixed(2)}x)</span>
            </div>
          ) : (
            /* BET OR PREPARE NEXT ROUND */
            <button
              onClick={handleToggleBetNextRound}
              className={`w-full h-14 rounded-full font-sora text-[16px] font-extrabold flex items-center justify-center gap-2 active:scale-95 transition-all shadow-[0_0_24px_rgba(225,29,72,0.3),inset_0_1px_2px_rgba(255,255,255,0.5)] cursor-pointer ${
                queuedNextRoundBet
                  ? 'bg-gradient-to-r from-secondary-container to-secondary text-on-secondary shadow-[0_0_20px_rgba(245,158,11,0.45)]'
                  : 'bg-gradient-to-r from-primary-fixed-dim via-primary-container to-primary-fixed text-on-primary'
              }`}
              type="button"
            >
              <span className="material-symbols-outlined text-[22px]">rocket_launch</span>
              <span>
                {queuedNextRoundBet
                  ? `APOSTA AGENDADA (${formatBRL(activeBetCents)})`
                  : `PREPARAR RODADA (${formatBRL(activeBetCents)})`}
              </span>
            </button>
          )}
        </div>
      </section>

      {/* 5. LIVE BETTORS SOCIAL FEED */}
      <section className="rounded-[24px] bg-surface-container-lowest/80 backdrop-blur-xl p-4 shadow-[0_16px_36px_rgba(0,0,0,0.5),inset_0_1px_1px_rgba(255,255,255,0.08)] border border-surface-container-highest/30 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-primary-container">stream</span>
            <h2 className="font-space text-[12px] text-on-surface font-bold uppercase tracking-wider">
              Apostadores da Rodada
            </h2>
          </div>
          <span className="font-space text-[11px] text-primary font-semibold tabular-nums">
            Total: R$ 38.450,00
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {/* User Row if in round */}
          {hasBetInRound && (
            <div className="flex items-center justify-between p-2.5 rounded-2xl bg-secondary-container/10 border border-secondary-container/30 shadow-[0_0_12px_rgba(245,158,11,0.2)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative">
                  <img
                    className="w-8 h-8 rounded-full object-cover shadow-[0_0_8px_rgba(225,29,72,0.3)]"
                    src={player.avatarUrl}
                    alt="Você"
                  />
                  <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-primary-container shadow-[0_0_4px_#e11d48]"></span>
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="font-space text-[13px] text-secondary font-bold truncate">Você</span>
                    <span className="text-[9px] uppercase px-1 rounded bg-secondary-container text-on-secondary font-bold">
                      EU
                    </span>
                  </div>
                  <span className="font-space text-[10px] text-outline tabular-nums">
                    Aposta: {formatBRL(activeBetCents)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-right">
                {userCashedOut ? (
                  <div className="flex flex-col items-end">
                    <span className="font-space text-[10px] px-2 py-0.5 rounded-full bg-primary-container/20 text-primary-container font-bold tabular-nums">
                      {userCashedOutMult.toFixed(2)}x
                    </span>
                    <span className="font-space text-[12px] text-primary font-bold tabular-nums">
                      +{formatBRL(userWonCents)}
                    </span>
                  </div>
                ) : roundStatus === 'crashed' ? (
                  <span className="px-2 py-0.5 rounded-full bg-secondary-container/20 text-secondary-container font-space text-[10px] font-bold">
                    💥 PERDEU
                  </span>
                ) : (
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-primary-container animate-ping"></span>
                    <span className="font-space text-[11px] text-primary font-bold">Em Voo</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Other simulated players */}
          {liveBettors.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between p-2.5 rounded-2xl bg-surface-container-high/50 border border-surface-container-highest/20"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  className="w-8 h-8 rounded-full object-cover shrink-0"
                  src={b.avatar}
                  alt={b.name}
                  referrerPolicy="no-referrer"
                />
                <div className="flex flex-col min-w-0">
                  <span className="font-space text-[12px] text-on-surface font-bold truncate">{b.name}</span>
                  <span className="font-space text-[10px] text-outline tabular-nums">
                    Aposta: {formatBRL(b.betCents)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 text-right shrink-0">
                {b.status === 'cashed' ? (
                  <div className="flex flex-col items-end">
                    <span className="font-space text-[10px] px-2 py-0.5 rounded-full bg-primary-container/20 text-primary-container font-bold tabular-nums">
                      {b.cashedOutMultiplier?.toFixed(2)}x
                    </span>
                    <span className="font-space text-[12px] text-primary font-bold tabular-nums">
                      +{formatBRL(b.cashedOutCents || 0)}
                    </span>
                  </div>
                ) : b.status === 'crashed' ? (
                  <span className="px-2 py-0.5 rounded-full bg-secondary-container/20 text-secondary-container font-space text-[10px] font-bold">
                    💥 CRASHED
                  </span>
                ) : (
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary-container animate-pulse"></span>
                    <span className="font-space text-[11px] text-primary font-medium">No Voo</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
