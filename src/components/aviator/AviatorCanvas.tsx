import React, { useEffect, useRef } from 'react';
import { AeroAssets, getCachedAeroAssets, loadAeroAssets } from './aviatorAssets';
import { formatBRL } from '../../utils/provablyFair';

export type AviatorPhase = 'waiting' | 'flying' | 'crashed';

export interface StageToast {
  id: number;
  kind: 'accepted' | 'win';
  message: string;
  multiplierText?: string;
}

interface AviatorCanvasProps {
  phase: AviatorPhase;
  multiplier: number;
  countdown: number;
  countdownTotal: number;
  activePlayers: number;
  totalPlayers: number;
  socialExpanded: boolean;
  onToggleSocial: () => void;
  stageToast: StageToast | null;
  projectedCashoutCents: number | null;
  topSlot?: React.ReactNode;
}

interface SparkleStar {
  x: number;
  y: number;
  size: number;
  spriteIdx: number;
  phase: number;
  speed: number;
}

interface SnowOrb {
  x: number;
  y: number;
  size: number;
  spriteIdx: number;
  vx: number;
  vy: number;
  alpha: number;
}

interface WindStreak {
  x: number;
  y: number;
  vx: number;
  vy: number;
  scale: number;
  alpha: number;
  life: number;
  maxLife: number;
  wispIdx: number;
}

function drawTiledLayer(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  canvasW: number,
  destY: number,
  destH: number,
  scrollPx: number,
  alpha: number = 1
) {
  if (srcW <= 0 || srcH <= 0 || destH <= 0) return;
  const tileW = (srcW / srcH) * destH;
  if (tileW <= 1) return;
  const offset = ((scrollPx % tileW) + tileW) % tileW;

  ctx.save();
  if (alpha < 1) ctx.globalAlpha = alpha;
  for (let x = -offset; x < canvasW + tileW; x += tileW) {
    ctx.drawImage(img, x, destY, tileW + 1, destH);
  }
  ctx.restore();
}

function drawCompositeBiplane(
  ctx: CanvasRenderingContext2D,
  assets: AeroAssets,
  x: number,
  y: number,
  targetWidthPx: number,
  pitchRad: number,
  propFrameIdx: number,
  isFlying: boolean,
  flightTime: number
) {
  const s = targetWidthPx / 1090;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(pitchRad);
  ctx.scale(s, s);
  ctx.translate(-704, -370);

  // 1. Wind & snow contrail ribbon trailing behind biplane in flight (AST-004)
  if (isFlying && assets.windMain) {
    const pulse = 0.65 + 0.25 * Math.sin(flightTime * 9);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.drawImage(assets.windMain, -360, 145, 760, 390);
    ctx.globalAlpha = 0.45 + 0.2 * Math.cos(flightTime * 11);
    const wisp = assets.windWisps[Math.floor(flightTime * 6) % Math.max(1, assets.windWisps.length)];
    if (wisp) {
      ctx.drawImage(wisp, -140, 175, 420, 290);
    }
    ctx.restore();
  }

  // 2. Pilot seated inside open rear cockpit with wind bobbing in flight (AST-002)
  const pilotNaturalW = assets.pilot.naturalWidth || 1024;
  const pilotNaturalH = assets.pilot.naturalHeight || 1024;
  const pilotScale = 0.255 * (1024 / pilotNaturalW);
  const pilotW = pilotNaturalW * pilotScale;
  const pilotH = pilotNaturalH * pilotScale;
  const pilotX = 720 - pilotW * 0.455;
  const pilotBaseY = 326 - pilotH * (749 / 1024);
  const pilotWindY = isFlying ? Math.sin(flightTime * 8.5) * 3.5 : 0;
  const pilotWindRot = isFlying ? Math.sin(flightTime * 6.5) * 0.032 : 0;

  ctx.save();
  ctx.translate(pilotX + pilotW * 0.5, pilotBaseY + pilotH * 0.72 + pilotWindY);
  ctx.rotate(pilotWindRot);
  ctx.drawImage(assets.pilot, -pilotW * 0.5, -pilotH * 0.72, pilotW, pilotH);
  ctx.restore();

  // 3. Red snowy biplane fuselage & wings (AST-001)
  ctx.drawImage(assets.biplane, 0, 0, 1408, 704);

  // 4. Spinning 4-frame nose propeller aligned over spinner tip (AST-003)
  const propFrame = assets.propFrames[propFrameIdx % Math.max(1, assets.propFrames.length)];
  if (propFrame) {
    const propScale = 0.49 * (352 / Math.max(1, propFrame.width));
    const pw = propFrame.width * propScale;
    const ph = propFrame.height * propScale;
    ctx.drawImage(propFrame, 1230 - pw * (190 / 352), 352 - ph * 0.5, pw, ph);
  }

  ctx.restore();
}

export const AviatorCanvas: React.FC<AviatorCanvasProps> = ({
  phase,
  multiplier,
  countdown,
  countdownTotal,
  activePlayers,
  totalPlayers,
  socialExpanded,
  onToggleSocial,
  stageToast,
  projectedCashoutCents,
  topSlot,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<AeroAssets | null>(getCachedAeroAssets());
  const stateRef = useRef({
    phase,
    multiplier,
    countdown,
    countdownTotal,
  });
  stateRef.current = { phase, multiplier, countdown, countdownTotal };

  const animRef = useRef<number | null>(null);
  const worldRef = useRef({
    scrollMoon: 0,
    scrollFar: 0,
    scrollMid: 0,
    scrollForest: 0,
    runwayShift: 0,
    propTick: 0,
    flightTime: 0,
    crashElapsed: 0,
    windSpawnTimer: 0,
    prevPhase: phase as AviatorPhase,
    sparkles: [] as SparkleStar[],
    snow: [] as SnowOrb[],
    windStreaks: [] as WindStreak[],
    lastTs: performance.now(),
  });

  useEffect(() => {
    let active = true;
    loadAeroAssets((progressiveAssets) => {
      if (active) assetsRef.current = progressiveAssets;
    })
      .then((loaded) => {
        if (active) assetsRef.current = loaded;
      })
      .catch(() => {
        // Fallback gradient still renders cleanly if an asset fails to decode
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const world = worldRef.current;
    if (world.sparkles.length === 0) {
      world.sparkles = Array.from({ length: 28 }, (_, i) => ({
        x: Math.random(),
        y: 0.05 + Math.random() * 0.55,
        size: 10 + Math.random() * 14,
        spriteIdx: i,
        phase: Math.random() * Math.PI * 2,
        speed: 1.4 + Math.random() * 2.2,
      }));
      world.snow = Array.from({ length: 34 }, (_, i) => ({
        x: Math.random(),
        y: Math.random(),
        size: 6 + Math.random() * 12,
        spriteIdx: i,
        vx: -0.018 - Math.random() * 0.025,
        vy: 0.045 + Math.random() * 0.055,
        alpha: 0.32 + Math.random() * 0.5,
      }));
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas);
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - world.lastTs) / 1000));
      world.lastTs = now;

      const { phase: curPhase, multiplier: curMult } = stateRef.current;
      if (world.prevPhase !== curPhase) {
        if (curPhase === 'flying') {
          world.flightTime = 0;
          world.runwayShift = 0;
          world.windStreaks = [];
        } else if (curPhase === 'waiting') {
          world.runwayShift = 0;
          world.flightTime = 0;
          world.scrollMoon = 0;
          world.windStreaks = [];
        } else if (curPhase === 'crashed') {
          world.crashElapsed = 0;
        }
        world.prevPhase = curPhase;
      }

      if (curPhase === 'flying') {
        world.flightTime += dt;
      } else if (curPhase === 'crashed') {
        world.crashElapsed += dt;
      }

      const speedFactor =
        curPhase === 'flying'
          ? 1 + Math.min(2.8, Math.log2(Math.max(1, curMult)) * 0.8)
          : curPhase === 'crashed'
            ? 2.2
            : 0;

      // Exact Aero parallax hierarchy (AST-006: 0.02x, AST-008: 0.15x, AST-009: 0.35x, AST-010: 0.65x)
      const baseScrollSpeed = 140 * speedFactor;
      world.scrollMoon += dt * baseScrollSpeed * 0.02;
      world.scrollFar += dt * baseScrollSpeed * 0.15;
      world.scrollMid += dt * baseScrollSpeed * 0.35;
      world.scrollForest += dt * baseScrollSpeed * 0.65;
      if (curPhase === 'flying' || curPhase === 'crashed') {
        world.runwayShift += dt * 135 * Math.max(1, speedFactor * 0.85);
      }

      world.propTick += dt * (curPhase === 'waiting' ? 14 : 42);
      const propFrameIdx =
        curPhase === 'waiting'
          ? Math.floor(world.propTick) % 4
          : 1 + (Math.floor(world.propTick) % 3);

      const w = canvas.width;
      const h = canvas.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const assets = assetsRef.current;

      // 1. Night Winter Sky Backdrop (005)
      if (assets) {
        const img = assets.sky;
        const iw = img.naturalWidth || 1080;
        const ih = img.naturalHeight || 1920;
        const scale = Math.max(w / iw, h / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(img, (w - dw) * 0.5, (h - dh) * 0.35, dw, dh);
      } else {
        const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
        skyGrad.addColorStop(0, '#13223d');
        skyGrad.addColorStop(0.55, '#2b4776');
        skyGrad.addColorStop(1, '#3b5b8c');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, w, h);
      }

      // 2. Twinkling Star Sparkles (007)
      if (assets && assets.sparkles.length > 0) {
        for (const st of world.sparkles) {
          const sp = assets.sparkles[st.spriteIdx % assets.sparkles.length];
          const tw = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(now * 0.001 * st.speed + st.phase));
          const sz = st.size * dpr;
          ctx.save();
          ctx.globalAlpha = tw;
          ctx.drawImage(sp, st.x * w - sz * 0.5, st.y * h - sz * 0.5, sz, sz);
          ctx.restore();
        }
      }

      // 3. Detailed Full Moon (AST-006: centered upper-middle matching print1 & print2)
      const moonSize = Math.min(w * 0.43, h * 0.39);
      const moonDriftPx = (world.scrollMoon * dpr) % (w * 0.25);
      const moonX = w * 0.5 - moonDriftPx * 0.35;
      const moonY = h * 0.355;

      const moonGlow = ctx.createRadialGradient(
        moonX,
        moonY,
        moonSize * 0.25,
        moonX,
        moonY,
        moonSize * 0.85
      );
      moonGlow.addColorStop(0, 'rgba(205, 226, 255, 0.32)');
      moonGlow.addColorStop(0.6, 'rgba(147, 197, 253, 0.1)');
      moonGlow.addColorStop(1, 'rgba(29, 53, 95, 0)');
      ctx.fillStyle = moonGlow;
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonSize * 0.85, 0, Math.PI * 2);
      ctx.fill();

      if (assets && assets.moon) {
        const drawMoonW = moonSize * 1.18;
        ctx.save();
        ctx.globalAlpha = 0.94;
        ctx.drawImage(
          assets.moon,
          moonX - drawMoonW * 0.5,
          moonY - drawMoonW * 0.5,
          drawMoonW,
          drawMoonW
        );
        ctx.restore();
      }

      // 4. Parallax Snowy Mountains Far (008) & Mid (009)
      if (assets) {
        if (assets.mountainsFar) {
          drawTiledLayer(
            ctx,
            assets.mountainsFar,
            assets.mountainsFar.width,
            assets.mountainsFar.height,
            w,
            h * 0.41,
            h * 0.52,
            world.scrollFar * dpr,
            0.92
          );
        }
        if (assets.mountainsMid) {
          drawTiledLayer(
            ctx,
            assets.mountainsMid,
            assets.mountainsMid.width,
            assets.mountainsMid.height,
            w,
            h * 0.45,
            h * 0.52,
            world.scrollMid * dpr,
            0.95
          );
        }

        // Background subtle pine treeline behind cliff horizon
        if (assets.forest) {
          drawTiledLayer(
            ctx,
            assets.forest,
            assets.forest.width,
            assets.forest.height,
            w,
            h * 0.5,
            h * 0.42,
            world.scrollForest * 0.65 * dpr,
            0.65
          );
        }
      }

      // 5. Cliff Runway (011) + Amber String Lights Fence (012)
      const cliffH = Math.max(76 * dpr, h * 0.25);
      const cliffW = cliffH * (2048 / 512);
      const cliffDestY = h * 0.725;
      // Snow surface top inside 2048x512 is around y = 244/512 = 47.6%
      const snowSurfaceY = cliffDestY + cliffH * 0.476;
      const runwayOffsetPx = world.runwayShift * dpr;

      // Dark misty valley floor below cliff edge
      const valleyGrad = ctx.createLinearGradient(0, snowSurfaceY, 0, h);
      valleyGrad.addColorStop(0, '#0f1c33');
      valleyGrad.addColorStop(1, '#091120');
      ctx.fillStyle = valleyGrad;
      ctx.fillRect(0, snowSurfaceY + cliffH * 0.14, w, h);

      if (assets) {
        // Dark foreground pine forest below the runway & horizon (matching print1/print2)
        if (assets.forest) {
          drawTiledLayer(
            ctx,
            assets.forest,
            assets.forest.width,
            assets.forest.height,
            w,
            h * 0.64,
            h * 0.42,
            world.scrollForest * dpr,
            0.9
          );
        }

        // Position cliff so right edge starts slightly off-screen right (~1.16 * w) when parked
        // and passes smoothly underneath climbing plane nose at ~1.20x (like print2)
        const rightCliffEdge0 = Math.max(w * 1.16, cliffW);
        const cliffX = rightCliffEdge0 - cliffW - runwayOffsetPx;

        if (cliffX + cliffW > -40 * dpr) {
          const fenceW = cliffW * 0.78;
          const fenceH = fenceW * (756 / 1344);
          const fenceDestY = snowSurfaceY - fenceH * 0.635;
          const lightPulse = 0.86 + 0.14 * Math.sin(now * 0.0045);

          // Seamlessly extend snow plateau + string-light fence leftward across wide screens
          let extX = cliffX - cliffW * 0.68;
          while (extX + cliffW > 0) {
            if (assets.lightsFence) {
              ctx.save();
              ctx.globalAlpha = lightPulse;
              ctx.drawImage(assets.lightsFence, extX + cliffW * 0.02, fenceDestY, fenceW, fenceH);
              ctx.restore();
            }
            ctx.drawImage(assets.cliffRunway, extX, cliffDestY, cliffW, cliffH);
            extX -= cliffW * 0.68;
          }

          // Main right-side fence with warm pulsing amber string lights (AST-012)
          if (assets.lightsFence) {
            ctx.save();
            ctx.globalAlpha = lightPulse;
            ctx.drawImage(assets.lightsFence, cliffX + cliffW * 0.02, fenceDestY, fenceW, fenceH);
            ctx.restore();
          }

          // Main snowy rocky cliff edge (AST-011)
          ctx.drawImage(assets.cliffRunway, cliffX, cliffDestY, cliffW, cliffH);
        }
      }

      // 6. Biplane Position, Takeoff Curve & Crash Departure
      const planeTargetW = Math.min(w * 0.49, h * 0.44);
      const startX = Math.max(w * 0.24, w * 0.5 - Math.min(w * 0.24, 155 * dpr));
      const wheelOffset = planeTargetW * (233 / 1090);
      const groundPlaneY = snowSurfaceY - wheelOffset + 4 * dpr;

      const hoverX = Math.min(w * 0.62, w * 0.5 + Math.min(w * 0.12, 95 * dpr));
      const hoverY = h * 0.61;

      const updateAndDrawWindStream = (px: number, py: number, emit: boolean) => {
        if (emit && assets && assets.windWisps.length > 0) {
          world.windSpawnTimer += dt * (2.5 + speedFactor * 2.2);
          while (world.windSpawnTimer >= 1) {
            world.windSpawnTimer -= 1;
            const wingOffset = (Math.random() - 0.4) * planeTargetW * 0.22;
            world.windStreaks.push({
              x: px - planeTargetW * 0.32,
              y: py + wingOffset,
              vx: -(160 + speedFactor * 120) * dpr,
              vy: (18 + Math.random() * 24) * dpr,
              scale: 0.45 + Math.random() * 0.55,
              alpha: 0.42 + Math.random() * 0.3,
              life: 0,
              maxLife: 0.55 + Math.random() * 0.35,
              wispIdx: Math.floor(Math.random() * assets.windWisps.length),
            });
          }
        }

        if (assets && assets.windWisps.length > 0) {
          for (let i = world.windStreaks.length - 1; i >= 0; i--) {
            const ws = world.windStreaks[i];
            ws.life += dt;
            if (ws.life >= ws.maxLife) {
              world.windStreaks.splice(i, 1);
              continue;
            }
            ws.x += ws.vx * dt;
            ws.y += ws.vy * dt;
            const fade = 1 - ws.life / ws.maxLife;
            const sprite = assets.windWisps[ws.wispIdx % assets.windWisps.length];
            const dw = planeTargetW * 0.36 * ws.scale;
            const dh = dw * (sprite.height / Math.max(1, sprite.width));
            ctx.save();
            ctx.globalAlpha = ws.alpha * fade;
            ctx.drawImage(sprite, ws.x - dw * 0.5, ws.y - dh * 0.5, dw, dh);
            ctx.restore();
          }
        }
      };

      if (curPhase === 'waiting') {
        const idleBreath = Math.sin(now * 0.005) * (1.2 * dpr);
        if (assets) {
          drawCompositeBiplane(
            ctx,
            assets,
            startX,
            groundPlaneY + idleBreath,
            planeTargetW,
            -0.04,
            propFrameIdx,
            false,
            0
          );
        }
      } else if (curPhase === 'flying') {
        const climbProgress = Math.min(1, world.flightTime / 2.2);
        const easedClimb = 1 - Math.pow(1 - climbProgress, 2.0);
        const bobX = Math.sin(world.flightTime * 2.2) * (6 * dpr) * climbProgress;
        const bobY = Math.sin(world.flightTime * 3.0) * (7 * dpr) * climbProgress;

        const px = startX + (hoverX - startX) * easedClimb + bobX;
        const py = groundPlaneY + (hoverY - groundPlaneY) * Math.pow(easedClimb, 0.9) + bobY;
        const pitch =
          climbProgress < 0.65
            ? -0.04 - 0.24 * (climbProgress / 0.65)
            : -0.28 + Math.min(0.14, (climbProgress - 0.65) * 0.42) + Math.cos(world.flightTime * 3.0) * 0.05;

        updateAndDrawWindStream(px, py, true);

        if (assets) {
          drawCompositeBiplane(
            ctx,
            assets,
            px,
            py,
            planeTargetW,
            pitch,
            propFrameIdx,
            true,
            world.flightTime
          );
        }
      } else {
        const outProg = Math.min(1.5, world.crashElapsed / 0.78);
        const px = hoverX + outProg * (w * 0.58);
        const py = hoverY - outProg * (h * 0.34);
        updateAndDrawWindStream(px, py, false);
        if (assets && px < w + planeTargetW) {
          drawCompositeBiplane(
            ctx,
            assets,
            px,
            py,
            planeTargetW,
            -0.36,
            propFrameIdx,
            true,
            world.flightTime + world.crashElapsed
          );
        }
      }

      // 7. Foreground Falling Snow Particles (007)
      if (assets && assets.snowParticles.length > 0) {
        for (const sf of world.snow) {
          sf.x += (sf.vx - (curPhase === 'flying' ? 0.16 : 0)) * dt;
          sf.y += sf.vy * dt;
          if (sf.y > 1.02) sf.y = -0.02;
          if (sf.x < -0.02) sf.x = 1.02;
          const sp = assets.snowParticles[sf.spriteIdx % assets.snowParticles.length];
          const sz = sf.size * dpr;
          ctx.save();
          ctx.globalAlpha = sf.alpha;
          ctx.drawImage(sp, sf.x * w - sz * 0.5, sf.y * h - sz * 0.5, sz, sz);
          ctx.restore();
        }
      }

      animRef.current = requestAnimationFrame(render);
    };

    animRef.current = requestAnimationFrame(render);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const remainingProgress =
    countdownTotal > 0 ? Math.min(1, Math.max(0, countdown / countdownTotal)) : 0;
  const ringRadius = 38;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - remainingProgress);

  return (
    <div className="relative w-full flex-1 min-h-0 overflow-hidden bg-[#10203b] flex flex-col justify-between">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />

      {/* Top HUD & History Pills Row Overlaid Directly on Starry Sky */}
      <div className="relative z-20 w-full shrink-0">{topSlot}</div>

      {/* Stage Floating Toasts (Bet Accepted / Cashout Win Banner) */}
      {stageToast && (
        <div className="absolute top-[78px] sm:top-[90px] inset-x-3 z-30 flex justify-center pointer-events-none">
          {stageToast.kind === 'win' ? (
            <div className="w-full max-w-[380px] px-3 py-2 rounded-xl bg-gradient-to-r from-[#16a34a] to-[#10b981] border border-emerald-200/50 shadow-[0_8px_24px_rgba(16,185,129,0.5)] flex items-center justify-between gap-2.5 text-white">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-5 h-5 rounded-full bg-amber-300 text-emerald-950 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[14px] font-bold">check</span>
                </span>
                <span className="font-sora text-[13px] font-extrabold truncate drop-shadow-xs">
                  {stageToast.message}
                </span>
              </div>
              {stageToast.multiplierText && (
                <div className="px-2.5 py-1 rounded-lg bg-[#053b21]/85 border border-emerald-300/30 flex flex-col items-center leading-tight shrink-0">
                  <span className="text-[9px] font-space text-emerald-200">Multiplicador</span>
                  <span className="font-sora text-[12px] font-black text-amber-200 tabular-nums">
                    {stageToast.multiplierText}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="px-3.5 py-1.5 rounded-full bg-[#1e293b]/90 border border-sky-300/25 backdrop-blur-md text-white font-space text-[12px] font-bold shadow-lg flex items-center gap-2">
              <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[11px] font-bold">check</span>
              </span>
              <span>{stageToast.message}</span>
            </div>
          )}
        </div>
      )}

      {/* Center Readout: Propeller Gauge (Waiting) OR Bold Outlined Multiplier (Flying/Crashed) */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center pointer-events-none px-4 pb-6">
        {phase === 'waiting' && (
          <div className="flex flex-col items-center -mt-3">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
              <div className="absolute inset-1 rounded-full bg-[#1a2436]/55 border-[5px] border-white/25 backdrop-blur-[2px] shadow-[0_8px_28px_rgba(0,0,0,0.45)]" />
              <svg className="relative w-20 h-20 sm:w-24 sm:h-24 -rotate-90" viewBox="0 0 96 96">
                <circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(15, 23, 42, 0.72)"
                  strokeWidth="6.5"
                />
                <circle
                  cx="48"
                  cy="48"
                  r={ringRadius}
                  fill="none"
                  stroke="#22c55e"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-100 linear"
                />
              </svg>
              {/* Classic 2-Blade Propeller Center Icon matching print1 */}
              <svg
                className="absolute w-10 h-10 sm:w-12 sm:h-12 text-[#0f172a] drop-shadow-[0_1px_1px_rgba(255,255,255,0.65)] animate-spin"
                style={{ animationDuration: '2.4s' }}
                viewBox="0 0 48 48"
                fill="none"
              >
                <path
                  d="M22.2 6.5C22.2 4.6 25.8 4.6 25.8 6.5L26.6 20.5H21.4L22.2 6.5Z"
                  fill="#0f172a"
                  stroke="#f8fafc"
                  strokeWidth="1.3"
                />
                <path
                  d="M25.8 41.5C25.8 43.4 22.2 43.4 22.2 41.5L21.4 27.5H26.6L25.8 41.5Z"
                  fill="#0f172a"
                  stroke="#f8fafc"
                  strokeWidth="1.3"
                />
                <circle cx="24" cy="24" r="4.2" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1.8" />
                <circle cx="24" cy="24" r="1.4" fill="#0f172a" />
              </svg>
            </div>
          </div>
        )}

        {phase === 'flying' && (
          <div className="flex flex-col items-center -mt-4">
            <span
              className="font-sora font-black tracking-tight tabular-nums text-white leading-none"
              style={{
                fontSize: 'clamp(40px, min(13.5vw, 10.5vh), 64px)',
                WebkitTextStroke: '3px #09111e',
                paintOrder: 'stroke fill',
                textShadow: '0 6px 20px rgba(0, 0, 0, 0.7)',
              }}
            >
              {multiplier.toFixed(2)}x
            </span>
            {projectedCashoutCents !== null && projectedCashoutCents > 0 && (
              <span className="mt-1.5 px-2.5 py-0.5 rounded-full bg-[#091224]/80 border border-primary/45 text-primary font-space text-[11px] font-bold tabular-nums shadow">
                Sacar agora: {formatBRL(projectedCashoutCents)}
              </span>
            )}
          </div>
        )}

        {phase === 'crashed' && (
          <div className="flex flex-col items-center -mt-4">
            <span
              className="font-space text-[13px] sm:text-[14px] font-extrabold uppercase tracking-wider text-white mb-0.5"
              style={{ textShadow: '0 2px 10px rgba(0, 0, 0, 0.95)' }}
            >
              Rodada encerrada
            </span>
            <span
              className="font-sora font-black tracking-tight tabular-nums text-[#ef4444] leading-none"
              style={{
                fontSize: 'clamp(40px, min(13.5vw, 10.5vh), 64px)',
                WebkitTextStroke: '3px #09111e',
                paintOrder: 'stroke fill',
                textShadow: '0 6px 22px rgba(239, 68, 68, 0.55)',
              }}
            >
              {multiplier.toFixed(2)}x
            </span>
          </div>
        )}
      </div>

      {/* Bottom-Right Active Players Counter Pill (AST-023) */}
      <div className="relative z-20 w-full max-w-2xl mx-auto pointer-events-none">
        <button
          type="button"
          onClick={onToggleSocial}
          className="pointer-events-auto absolute bottom-2 right-2.5 h-7 px-2 rounded-full bg-[#0b1322]/75 hover:bg-[#16202C] border border-white/15 backdrop-blur-md text-white font-space text-[11px] font-bold tabular-nums flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <span className="material-symbols-outlined text-[14px] text-white/90">group</span>
          <span>
            {phase === 'waiting' ? activePlayers : `${activePlayers}/${totalPlayers}`}
          </span>
          <span
            className={`w-4 h-4 rounded-full bg-white/15 flex items-center justify-center transition-transform ${
              socialExpanded ? 'rotate-180' : ''
            }`}
          >
            <span className="material-symbols-outlined text-[13px] text-white">keyboard_arrow_up</span>
          </span>
        </button>
      </div>
    </div>
  );
};
