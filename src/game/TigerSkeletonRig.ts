import { Container, FillGradient, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { TigerAnimationMode } from './types';

export interface TigerFrameSet {
  /** 6 frames from Idle/Blink sheet (0,1,2 = inhale, 3 = blink, 4 = exhale, 5 = return base) */
  idle: Texture[];
  /** 3 frames from Tease/Win sheet Row 1: Anticipation / Surprised Tease */
  tease: Texture[];
  /** 3 frames from Tease/Win sheet Row 2: Win Celebration & return */
  win: Texture[];
  /** 9 frames from Envelope 3x3 sheet (0..5 = 3D spin Rows 1-2, 6..8 = impact/burst Row 3) */
  envelopeFrames: Texture[];
  width: number;
  height: number;
  waistYRatio: number;
  /** Normalized (0..1) center of the Tiger's open raised right palm */
  envelopeNorm: { x: number; y: number };
  envelopeWidth?: number;
  envelopeHeight?: number;
}

type BodyState = 'IDLE' | 'TEASE' | 'WIN' | 'RETURNING';
type EnvelopeState = 'HOVER' | 'SPIN_3D' | 'BURST';

interface IdleSubPhase {
  frameIndex: number;
  durationMs: number;
  fadeMs: number;
}

interface CardSparkParticle {
  gfx: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeMs: number;
  maxLifeMs: number;
  spinSpeed: number;
  maxAlpha: number;
}

export class TigerSkeletonRig extends Container {
  public readonly auraSprite: Sprite;
  public readonly tailSprite: Sprite;
  public readonly sprite: Sprite;
  private readonly crossfadeSprite: Sprite;

  private readonly cardContainer = new Container();
  private readonly envelopeGlowSprite: Sprite;
  private readonly envelopeSprite: Sprite;
  private readonly envelopeCrossfadeSprite: Sprite;
  private readonly x10OverlayContainer = new Container();
  private readonly x10CardBacking: Graphics;
  private readonly x10Text: Text;
  private readonly sparksContainer = new Container();
  private readonly sparks: CardSparkParticle[] = [];

  private readonly auraTexture: Texture;
  private readonly tailTexture: Texture;
  private readonly frames: TigerFrameSet;
  private readonly baseScale: number;

  private mode: TigerAnimationMode = 'idle';
  private bodyState: BodyState = 'IDLE';
  private bodyStep = 0;
  private bodyTimerMs = 0;
  private idleBreathCycleCount = 0;
  private winImpactOneShot = false;

  private bodyCrossfadeMs = 0;
  private bodyCrossfadeDurationMs = 260;

  private bodyScaleXCur = 1;
  private bodyScaleYCur = 1;
  private bodyRotCur = 0;

  private envState: EnvelopeState = 'HOVER';
  private envStep = 0;
  private envTimerMs = 0;
  private envBurstOneShot = false;
  private idleSpinCooldownMs = 6500;
  private envCrossfadeMs = 0;
  private envCrossfadeDurationMs = 75;
  private envScaleCur = 1;
  private x10RevealAlpha = 0;
  private ambientSparkCooldownMs = 260;

  private impactFlashAlpha = 0;
  private elapsedSec = 0;

  private readonly baseX: number;
  private readonly baseY: number;
  private readonly tailBaseRot = -0.04;
  private tailSpeedCur = 2.51;
  private tailAmpCur = 0.055;

  private readonly envBaseX: number;
  private readonly envBaseY: number;
  private readonly envBaseScale: number;
  private readonly envBaseTilt = -0.25; // ~ -14.3 deg aligned to raised palm thumb & index finger

  // Smooth action cadences with blended crossfades (never abrupt snapping)
  private readonly bodyActionStepMs = 115;
  private readonly envSpinStepMs = 95;
  private readonly envBurstStepMs = 105;

  // Calm ~2.5s breathing timeline with smooth overlap dissolves
  private readonly calmBreathSequence: readonly IdleSubPhase[] = [
    { frameIndex: 0, durationMs: 520, fadeMs: 280 },
    { frameIndex: 1, durationMs: 440, fadeMs: 260 },
    { frameIndex: 2, durationMs: 540, fadeMs: 280 },
    { frameIndex: 4, durationMs: 440, fadeMs: 260 },
    { frameIndex: 5, durationMs: 560, fadeMs: 280 },
  ];

  // Every 3rd breath cycle inserts a natural fluid eye blink right at inhale peak
  private readonly blinkBreathSequence: readonly IdleSubPhase[] = [
    { frameIndex: 0, durationMs: 520, fadeMs: 280 },
    { frameIndex: 1, durationMs: 440, fadeMs: 260 },
    { frameIndex: 2, durationMs: 390, fadeMs: 240 },
    { frameIndex: 3, durationMs: 165, fadeMs: 80 },
    { frameIndex: 4, durationMs: 440, fadeMs: 110 },
    { frameIndex: 5, durationMs: 545, fadeMs: 260 },
  ];

  private readonly teasePattern = [0, 1, 2, 1];
  private readonly winLoopPattern = [0, 1, 2, 1];
  private readonly winImpactPattern = [0, 1, 2];

  // True continuous 360-degree turn across Row 1-2 card angles
  private readonly envSpinPattern = [0, 1, 2, 4, 5, 0];
  private readonly envBurstLoopPattern = [6, 7, 8, 7];
  private readonly envBurstOneShotPattern = [6, 7, 8, 7, 6];

  constructor(
    framesOrTexture: TigerFrameSet | Texture,
    x: number,
    y: number,
    baseScale = 0.44
  ) {
    super();
    this.baseX = x;
    this.baseY = y;
    this.baseScale = baseScale;
    this.position.set(x, y);
    this.scale.set(baseScale);

    if (framesOrTexture instanceof Texture) {
      const w = Math.max(1, framesOrTexture.width || 399);
      const h = Math.max(1, framesOrTexture.height || 346);
      this.frames = {
        idle: [framesOrTexture],
        tease: [framesOrTexture],
        win: [framesOrTexture],
        envelopeFrames: [],
        width: w,
        height: h,
        waistYRatio: 0.847,
        envelopeNorm: { x: 0.141, y: 0.44 },
      };
    } else {
      this.frames = framesOrTexture;
    }

    const w = this.frames.width;
    const h = this.frames.height;
    const waistY = this.frames.waistYRatio;

    // Local coordinates of open raised right palm relative to waist anchor (0, 0)
    const pawLocalX = (this.frames.envelopeNorm.x - 0.5) * w;
    const pawLocalY = (this.frames.envelopeNorm.y - waistY) * h;

    // Fingertip-aligned position right above raised right paw (thumb & index finger)
    this.envBaseX = pawLocalX - 20;
    this.envBaseY = pawLocalY - 52;
    const envRawW = Math.max(1, this.frames.envelopeWidth || this.frames.envelopeFrames[0]?.width || 168);
    const envRawH = Math.max(1, this.frames.envelopeHeight || this.frames.envelopeFrames[0]?.height || 220);
    this.envBaseScale = 104 / envRawH;

    // Warm golden rim-light radial aura behind the mascot
    this.auraTexture = this.createRadialAuraTexture(320);
    this.auraSprite = new Sprite(this.auraTexture);
    this.auraSprite.anchor.set(0.5);
    this.auraSprite.blendMode = 'add';
    this.auraSprite.position.set(0, -h * 0.42);
    this.auraSprite.scale.set(1.85);
    this.auraSprite.alpha = 0.24;
    this.addChild(this.auraSprite);

    // Animated 3D-shaded striped Tiger tail tucked behind right hip inside the archway
    this.tailTexture = this.createTigerTailTexture();
    this.tailSprite = new Sprite(this.tailTexture);
    this.tailSprite.anchor.set(0.14, 0.88);
    this.tailSprite.position.set(w * 0.27, -h * 0.04);
    const tailScale = (h * 0.46) / 190;
    this.tailSprite.scale.set(tailScale);
    this.tailSprite.rotation = this.tailBaseRot;
    this.addChild(this.tailSprite);

    // Waist-locked Tiger body sprite seated directly on top of the gold cornice bar
    const baseIdleTex = this.frames.idle[0] ?? Texture.EMPTY;
    this.sprite = new Sprite(baseIdleTex);
    this.sprite.anchor.set(0.5, waistY);
    this.sprite.position.set(0, 0);
    this.addChild(this.sprite);

    // Previous-pose crossfade overlay so ALL transitions dissolve smoothly at 60 FPS
    this.crossfadeSprite = new Sprite(baseIdleTex);
    this.crossfadeSprite.anchor.set(0.5, waistY);
    this.crossfadeSprite.position.set(0, 0);
    this.crossfadeSprite.alpha = 0;
    this.crossfadeSprite.visible = false;
    this.addChild(this.crossfadeSprite);

    // Floating Red ? / x10 Card Container anchored beside the raised right paw
    this.cardContainer.position.set(this.envBaseX, this.envBaseY);
    this.cardContainer.visible = this.frames.envelopeFrames.length > 0;
    this.addChild(this.cardContainer);

    // Additive golden aura halo behind/around the floating card
    this.envelopeGlowSprite = new Sprite(this.auraTexture);
    this.envelopeGlowSprite.anchor.set(0.5);
    this.envelopeGlowSprite.blendMode = 'add';
    this.envelopeGlowSprite.scale.set(0.32);
    this.envelopeGlowSprite.alpha = 0.1;
    this.cardContainer.addChild(this.envelopeGlowSprite);

    const baseEnvTex = this.frames.envelopeFrames[0] ?? Texture.EMPTY;
    this.envelopeSprite = new Sprite(baseEnvTex);
    this.envelopeSprite.anchor.set(0.5);
    this.envelopeSprite.scale.set(this.envBaseScale);
    this.envelopeSprite.rotation = this.envBaseTilt;
    this.cardContainer.addChild(this.envelopeSprite);

    this.envelopeCrossfadeSprite = new Sprite(baseEnvTex);
    this.envelopeCrossfadeSprite.anchor.set(0.5);
    this.envelopeCrossfadeSprite.scale.set(this.envBaseScale);
    this.envelopeCrossfadeSprite.rotation = this.envBaseTilt;
    this.envelopeCrossfadeSprite.alpha = 0;
    this.envelopeCrossfadeSprite.visible = false;
    this.cardContainer.addChild(this.envelopeCrossfadeSprite);

    // Golden x10 reveal overlay synced on the front face of the red card during 10x full-screen wins
    this.x10OverlayContainer.rotation = this.envBaseTilt;
    this.x10OverlayContainer.alpha = 0;
    this.x10OverlayContainer.visible = false;

    const cardBoxW = envRawW * this.envBaseScale * 0.68;
    const cardBoxH = envRawH * this.envBaseScale * 0.44;
    this.x10CardBacking = new Graphics();
    this.x10CardBacking
      .roundRect(-cardBoxW * 0.5, -cardBoxH * 0.42, cardBoxW, cardBoxH * 0.92, 8)
      .fill({ color: 0xdc2626, alpha: 0.96 })
      .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.9 });
    this.x10OverlayContainer.addChild(this.x10CardBacking);

    const x10Grad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xfffbeb },
        { offset: 0.42, color: 0xffe066 },
        { offset: 0.8, color: 0xf59e0b },
        { offset: 1, color: 0xb45309 },
      ],
    });
    this.x10Text = new Text({
      text: 'x10',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 30,
        fontWeight: '800',
        fill: x10Grad,
        stroke: { color: 0x450a0a, width: 5.5 },
        dropShadow: {
          color: 0xfef08a,
          alpha: 0.72,
          blur: 6,
          distance: 0,
        },
      },
    });
    this.x10Text.anchor.set(0.5);
    this.x10Text.position.set(0, 2);
    this.x10OverlayContainer.addChild(this.x10Text);
    this.cardContainer.addChild(this.x10OverlayContainer);

    // Golden sparks particle layer orbiting & bursting around the red card
    this.cardContainer.addChild(this.sparksContainer);
  }

  private createRadialAuraTexture(size: number): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 6, half, half, half);
      grad.addColorStop(0, 'rgba(255, 246, 186, 0.95)');
      grad.addColorStop(0.35, 'rgba(251, 191, 36, 0.58)');
      grad.addColorStop(0.68, 'rgba(245, 158, 11, 0.2)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    return Texture.from(canvas);
  }

  private createTigerTailTexture(): Texture {
    const w = 160;
    const h = 190;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const traceTailPath = () => {
        ctx.beginPath();
        ctx.moveTo(16, 168);
        ctx.bezierCurveTo(68, 174, 128, 146, 134, 84);
        ctx.bezierCurveTo(138, 46, 114, 24, 92, 34);
        ctx.bezierCurveTo(72, 42, 74, 66, 92, 72);
        ctx.bezierCurveTo(100, 74, 100, 92, 92, 108);
        ctx.bezierCurveTo(78, 132, 42, 138, 18, 134);
        ctx.closePath();
      };

      traceTailPath();
      const furGrad = ctx.createLinearGradient(16, 170, 134, 32);
      furGrad.addColorStop(0, '#c2540a');
      furGrad.addColorStop(0.35, '#f59e0b');
      furGrad.addColorStop(0.72, '#fbbf24');
      furGrad.addColorStop(1, '#d97706');
      ctx.fillStyle = furGrad;
      ctx.fill();

      ctx.save();
      traceTailPath();
      ctx.clip();

      const shadowGrad = ctx.createRadialGradient(84, 118, 18, 92, 128, 95);
      shadowGrad.addColorStop(0, 'rgba(92, 28, 6, 0)');
      shadowGrad.addColorStop(0.7, 'rgba(92, 28, 6, 0.28)');
      shadowGrad.addColorStop(1, 'rgba(66, 18, 4, 0.56)');
      ctx.fillStyle = shadowGrad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(254, 243, 199, 0.55)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(40, 158);
      ctx.bezierCurveTo(90, 152, 128, 124, 127, 74);
      ctx.stroke();

      ctx.fillStyle = '#3b1506';
      const stripes: Array<{ cx: number; cy: number; rx: number; ry: number; rot: number }> = [
        { cx: 56, cy: 148, rx: 6, ry: 20, rot: -0.25 },
        { cx: 88, cy: 135, rx: 6.5, ry: 20, rot: -0.58 },
        { cx: 112, cy: 112, rx: 6.5, ry: 21, rot: -1.05 },
        { cx: 117, cy: 82, rx: 6, ry: 19, rot: -1.52 },
        { cx: 100, cy: 50, rx: 18, ry: 18, rot: 0 },
      ];
      for (const st of stripes) {
        ctx.save();
        ctx.translate(st.cx, st.cy);
        ctx.rotate(st.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, st.rx, st.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();

      traceTailPath();
      ctx.strokeStyle = 'rgba(104, 34, 6, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    return Texture.from(canvas);
  }

  private getIdleFrame(index: number): Texture {
    return this.frames.idle[index] ?? this.frames.idle[0] ?? Texture.EMPTY;
  }

  private getReturnBaseFrame(): Texture {
    return this.frames.idle[5] ?? this.getIdleFrame(0);
  }

  private getEnvelopeFrame(index: number): Texture {
    return this.frames.envelopeFrames[index] ?? this.frames.envelopeFrames[0] ?? Texture.EMPTY;
  }

  private transitionBodyTexture(nextTexture: Texture, fadeMs: number): void {
    const prevTexture = this.sprite.texture;
    if (prevTexture === nextTexture || fadeMs <= 0) {
      this.sprite.texture = nextTexture;
      this.clearBodyCrossfade();
      return;
    }
    this.crossfadeSprite.texture = prevTexture;
    this.crossfadeSprite.alpha = 1;
    this.crossfadeSprite.visible = true;
    this.crossfadeSprite.scale.set(this.bodyScaleXCur, this.bodyScaleYCur);
    this.crossfadeSprite.rotation = this.bodyRotCur;
    this.sprite.texture = nextTexture;
    this.bodyCrossfadeDurationMs = fadeMs;
    this.bodyCrossfadeMs = fadeMs;
  }

  private clearBodyCrossfade(): void {
    this.bodyCrossfadeMs = 0;
    this.crossfadeSprite.alpha = 0;
    this.crossfadeSprite.visible = false;
  }

  private transitionEnvelopeTexture(nextTexture: Texture, fadeMs = 70): void {
    const prevTexture = this.envelopeSprite.texture;
    if (prevTexture === nextTexture || fadeMs <= 0) {
      this.envelopeSprite.texture = nextTexture;
      this.clearEnvelopeCrossfade();
      return;
    }
    this.envelopeCrossfadeSprite.texture = prevTexture;
    this.envelopeCrossfadeSprite.alpha = 1;
    this.envelopeCrossfadeSprite.visible = true;
    this.envelopeCrossfadeSprite.scale.copyFrom(this.envelopeSprite.scale);
    this.envelopeCrossfadeSprite.rotation = this.envelopeSprite.rotation;
    this.envelopeSprite.texture = nextTexture;
    this.envCrossfadeDurationMs = fadeMs;
    this.envCrossfadeMs = fadeMs;
  }

  private clearEnvelopeCrossfade(): void {
    this.envCrossfadeMs = 0;
    this.envelopeCrossfadeSprite.alpha = 0;
    this.envelopeCrossfadeSprite.visible = false;
  }

  private spawnCardSparks(count: number, speedScale = 1, burst = false): void {
    if (this.sparks.length >= 28 || !this.cardContainer.visible) return;
    const room = Math.min(count, 28 - this.sparks.length);
    for (let i = 0; i < room; i++) {
      const gfx = new Graphics();
      const radius = burst ? 3.8 + (i % 3) * 1.4 : 2.4 + (i % 2) * 1.1;
      gfx
        .beginPath()
        .moveTo(0, -radius * 1.45)
        .lineTo(radius * 0.42, -radius * 0.42)
        .lineTo(radius * 1.45, 0)
        .lineTo(radius * 0.42, radius * 0.42)
        .lineTo(0, radius * 1.45)
        .lineTo(-radius * 0.42, radius * 0.42)
        .lineTo(-radius * 1.45, 0)
        .lineTo(-radius * 0.42, -radius * 0.42)
        .closePath()
        .fill({ color: i % 3 === 0 ? 0xfffbeb : 0xffd55a });
      const angle = (Math.PI * 2 * i) / Math.max(1, room) + Math.random() * 0.65;
      const startDist = burst ? 10 + Math.random() * 16 : 22 + Math.random() * 24;
      const sx = Math.cos(angle) * startDist;
      const sy = Math.sin(angle) * startDist;
      const speed = (burst ? 0.055 + Math.random() * 0.075 : 0.015 + Math.random() * 0.025) * speedScale;
      gfx.position.set(sx, sy);
      this.sparksContainer.addChild(gfx);
      this.sparks.push({
        gfx,
        x: sx,
        y: sy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (burst ? 0.012 : 0.024),
        lifeMs: 0,
        maxLifeMs: burst ? 440 + Math.random() * 260 : 620 + Math.random() * 340,
        spinSpeed: (i % 2 === 0 ? 1 : -1) * (0.004 + Math.random() * 0.004),
        maxAlpha: burst ? 0.96 : 0.68,
      });
    }
  }

  private getActiveBreathSequence(): readonly IdleSubPhase[] {
    if (this.idleBreathCycleCount === 2 && this.frames.idle.length > 3) {
      return this.blinkBreathSequence;
    }
    return this.calmBreathSequence;
  }

  /**
   * Live stage-space (DESIGN_WIDTH x DESIGN_HEIGHT) center of the floating ? envelope
   * so Wild energy orbs converge directly onto the levitating envelope.
   */
  public getEnvelopeWorldPosition(): { x: number; y: number } {
    return {
      x: this.baseX + this.cardContainer.x * this.baseScale,
      y: this.baseY + this.cardContainer.y * this.baseScale,
    };
  }

  public triggerEnvelopeSpin(): void {
    if (this.frames.envelopeFrames.length === 0) return;
    if (this.mode === 'win' || this.mode === 'bonus10x') return;
    this.envBurstOneShot = false;
    this.envState = 'SPIN_3D';
    this.envStep = 0;
    this.envTimerMs = 0;
    this.transitionEnvelopeTexture(this.getEnvelopeFrame(this.envSpinPattern[0]), 70);
  }

  public triggerFeatureCardReveal(): void {
    this.impactFlashAlpha = 0.72;
    this.spawnCardSparks(12, 1.15, true);
    if (this.frames.envelopeFrames.length > 0) {
      this.envBurstOneShot = true;
      this.envState = 'BURST';
      this.envStep = 0;
      this.envTimerMs = 0;
      this.transitionEnvelopeTexture(this.getEnvelopeFrame(6), 70);
    }
  }

  public setMode(mode: TigerAnimationMode): void {
    const prev = this.mode;
    this.mode = mode;

    if (mode === 'spin') {
      if (prev !== 'spin') {
        this.triggerEnvelopeSpin();
      }
      if (this.bodyState === 'WIN' || this.bodyState === 'TEASE') {
        this.winImpactOneShot = false;
        this.bodyState = 'RETURNING';
        this.bodyStep = 0;
        this.bodyTimerMs = 0;
        this.transitionBodyTexture(this.getReturnBaseFrame(), 180);
      }
      return;
    }

    if (mode === 'tease') {
      if (prev !== 'tease' || this.bodyState !== 'TEASE') {
        this.triggerTease();
      }
      return;
    }

    if (mode === 'win' || mode === 'bonus10x') {
      if ((prev !== 'win' && prev !== 'bonus10x') || this.bodyState !== 'WIN') {
        this.winImpactOneShot = false;
        this.bodyState = 'WIN';
        this.bodyStep = 0;
        this.bodyTimerMs = 0;
        this.transitionBodyTexture(this.frames.win[0] ?? this.getIdleFrame(0), 120);
      }
      if (this.frames.envelopeFrames.length > 0 && this.envState !== 'BURST') {
        this.envBurstOneShot = false;
        this.envState = 'BURST';
        this.envStep = 0;
        this.envTimerMs = 0;
        this.transitionEnvelopeTexture(this.getEnvelopeFrame(this.envBurstLoopPattern[0]), 75);
      }
      if (mode === 'bonus10x') {
        this.impactFlashAlpha = Math.max(this.impactFlashAlpha, 0.85);
        this.spawnCardSparks(14, 1.35, true);
      } else if (prev !== 'win') {
        this.spawnCardSparks(8, 1.0, true);
      }
      return;
    }

    // Returning smoothly to calm IDLE
    if (this.bodyState === 'WIN' || this.bodyState === 'TEASE') {
      this.winImpactOneShot = false;
      this.bodyState = 'RETURNING';
      this.bodyStep = 0;
      this.bodyTimerMs = 0;
      this.transitionBodyTexture(this.getReturnBaseFrame(), 220);
    }
    if (this.envState === 'BURST') {
      this.envBurstOneShot = false;
      this.envState = 'HOVER';
      this.envStep = 0;
      this.envTimerMs = 0;
      this.transitionEnvelopeTexture(this.getEnvelopeFrame(0), 140);
    }
  }

  public getMode(): TigerAnimationMode {
    return this.mode;
  }

  public triggerTease(): void {
    if (this.frames.tease.length === 0) return;
    this.winImpactOneShot = false;
    this.bodyState = 'TEASE';
    this.bodyStep = 0;
    this.bodyTimerMs = 0;
    this.transitionBodyTexture(this.frames.tease[0], 110);
    this.spawnCardSparks(6, 0.9, true);
  }

  public triggerWildImpact(): void {
    this.impactFlashAlpha = 0.92;
    this.spawnCardSparks(14, 1.28, true);

    // Envelope smoothly bursts into golden starburst + sparkles
    if (this.frames.envelopeFrames.length > 0) {
      this.envBurstOneShot = this.mode !== 'win' && this.mode !== 'bonus10x';
      this.envState = 'BURST';
      this.envStep = 0;
      this.envTimerMs = 0;
      this.transitionEnvelopeTexture(this.getEnvelopeFrame(6), 65);
    }

    if (this.frames.win.length === 0) return;
    if (this.mode !== 'win' && this.mode !== 'bonus10x') {
      this.winImpactOneShot = true;
    }
    this.bodyState = 'WIN';
    this.bodyStep = 0;
    this.bodyTimerMs = 0;
    this.transitionBodyTexture(this.frames.win[0], 95);
  }

  private updateBody(deltaMS: number, t: number): void {
    const smoothLerp = Math.min(1, deltaMS * 0.014);
    let targetScaleX = 1;
    let targetScaleY = 1;
    let targetRot = 0;

    if (this.bodyState === 'TEASE') {
      this.bodyTimerMs += deltaMS;
      if (this.bodyTimerMs >= this.bodyActionStepMs) {
        this.bodyTimerMs -= this.bodyActionStepMs;
        this.bodyStep = (this.bodyStep + 1) % this.teasePattern.length;
        const idx = this.teasePattern[this.bodyStep];
        this.transitionBodyTexture(this.frames.tease[idx] ?? this.getIdleFrame(0), 92);
      }
      const pulse = Math.sin(t * 7.2);
      targetScaleX = 1.012 + pulse * 0.011;
      targetScaleY = 1.016 - pulse * 0.008;
      targetRot = Math.sin(t * 5.2) * 0.016;
    } else if (this.bodyState === 'WIN') {
      this.bodyTimerMs += deltaMS;
      if (this.bodyTimerMs >= this.bodyActionStepMs) {
        this.bodyTimerMs -= this.bodyActionStepMs;
        if (this.winImpactOneShot) {
          this.bodyStep++;
          if (this.bodyStep < this.winImpactPattern.length) {
            const idx = this.winImpactPattern[this.bodyStep];
            this.transitionBodyTexture(this.frames.win[idx] ?? this.getReturnBaseFrame(), 88);
          } else {
            this.winImpactOneShot = false;
            this.bodyState = 'RETURNING';
            this.bodyStep = 0;
            this.bodyTimerMs = 0;
            this.transitionBodyTexture(this.getReturnBaseFrame(), 180);
          }
        } else {
          this.bodyStep = (this.bodyStep + 1) % this.winLoopPattern.length;
          const idx = this.winLoopPattern[this.bodyStep];
          this.transitionBodyTexture(this.frames.win[idx] ?? this.getReturnBaseFrame(), 92);
        }
      }
      const cheer = Math.sin(t * 8.0);
      const boost = this.mode === 'bonus10x' ? 0.012 : 0;
      targetScaleX = 1.016 + boost - cheer * 0.01;
      targetScaleY = 1.024 + boost + cheer * 0.016;
      targetRot = Math.sin(t * 4.4) * 0.018;
    } else if (this.bodyState === 'RETURNING') {
      this.bodyTimerMs += deltaMS;
      if (this.bodyTimerMs >= 210) {
        this.bodyTimerMs = 0;
        this.bodyState = 'IDLE';
        this.bodyStep = 0;
        this.transitionBodyTexture(this.getIdleFrame(0), 240);
      }
      targetScaleX = 1;
      targetScaleY = 1;
      targetRot = 0;
    } else {
      // Continuous 60-FPS sinusoidal breathing + silky frame dissolves + natural blink every 3rd cycle
      const breathWave = Math.sin(t * ((Math.PI * 2) / 2.5));
      targetScaleX = 1 - breathWave * 0.0045;
      targetScaleY = 1 + breathWave * 0.0125;
      targetRot = Math.sin(t * 1.15) * 0.008;

      let activeSeq = this.getActiveBreathSequence();
      if (this.bodyStep >= activeSeq.length) {
        this.bodyStep = 0;
      }

      this.bodyTimerMs += deltaMS;
      const currentPhase = activeSeq[this.bodyStep];

      if (this.bodyTimerMs >= currentPhase.durationMs) {
        this.bodyTimerMs -= currentPhase.durationMs;

        this.bodyStep++;
        if (this.bodyStep >= activeSeq.length) {
          this.bodyStep = 0;
          this.idleBreathCycleCount = (this.idleBreathCycleCount + 1) % 3;
          activeSeq = this.getActiveBreathSequence();
        }

        const nextPhase = activeSeq[this.bodyStep];
        const nextTexture = this.getIdleFrame(nextPhase.frameIndex);
        this.transitionBodyTexture(nextTexture, nextPhase.fadeMs);
      }
    }

    this.bodyScaleXCur += (targetScaleX - this.bodyScaleXCur) * smoothLerp;
    this.bodyScaleYCur += (targetScaleY - this.bodyScaleYCur) * smoothLerp;
    this.bodyRotCur += (targetRot - this.bodyRotCur) * smoothLerp;

    this.sprite.scale.set(this.bodyScaleXCur, this.bodyScaleYCur);
    this.sprite.rotation = this.bodyRotCur;

    if (this.bodyCrossfadeMs > 0) {
      this.bodyCrossfadeMs = Math.max(0, this.bodyCrossfadeMs - deltaMS);
      const ratio = this.bodyCrossfadeMs / Math.max(1, this.bodyCrossfadeDurationMs);
      if (ratio <= 0.01) {
        this.clearBodyCrossfade();
      } else {
        // Smooth ease-out dissolve curve
        this.crossfadeSprite.alpha = ratio * (2 - ratio);
        this.crossfadeSprite.scale.set(this.bodyScaleXCur, this.bodyScaleYCur);
        this.crossfadeSprite.rotation = this.bodyRotCur;
      }
    }
  }

  private updateEnvelope(deltaMS: number, t: number): void {
    if (!this.cardContainer.visible) return;

    // Gentle hover synced cleanly with Tiger paw breathing follow-through
    const breathFollowY = (this.bodyScaleYCur - 1) * -42;
    const bobOffset = Math.sin(t * 1.85) * 2.4 + breathFollowY;
    const pawFollowX = Math.sin(t * 1.15) * 1.1;
    const tiltSway = Math.sin(t * 1.45) * 0.024 + this.bodyRotCur * 0.65;

    this.cardContainer.position.set(this.envBaseX + pawFollowX, this.envBaseY + bobOffset);

    let targetScaleMult = 1;
    let targetRot = this.envBaseTilt + tiltSway;

    if (this.envState === 'BURST') {
      this.envTimerMs += deltaMS;
      if (this.envTimerMs >= this.envBurstStepMs) {
        this.envTimerMs -= this.envBurstStepMs;
        if (this.envBurstOneShot) {
          this.envStep++;
          if (this.envStep < this.envBurstOneShotPattern.length) {
            this.transitionEnvelopeTexture(
              this.getEnvelopeFrame(this.envBurstOneShotPattern[this.envStep]),
              68
            );
          } else {
            this.envBurstOneShot = false;
            this.envState = 'HOVER';
            this.envStep = 0;
            this.transitionEnvelopeTexture(this.getEnvelopeFrame(0), 110);
          }
        } else {
          this.envStep = (this.envStep + 1) % this.envBurstLoopPattern.length;
          this.transitionEnvelopeTexture(
            this.getEnvelopeFrame(this.envBurstLoopPattern[this.envStep]),
            72
          );
        }
      }
      targetScaleMult = (this.mode === 'bonus10x' ? 1.13 : 1.07) + Math.sin(t * 8.6) * 0.045;
      targetRot = this.envBaseTilt + Math.sin(t * 5.8) * 0.045;
    } else if (this.envState === 'SPIN_3D') {
      this.envTimerMs += deltaMS;
      if (this.envTimerMs >= this.envSpinStepMs) {
        this.envTimerMs -= this.envSpinStepMs;
        this.envStep++;
        if (this.envStep < this.envSpinPattern.length) {
          this.transitionEnvelopeTexture(
            this.getEnvelopeFrame(this.envSpinPattern[this.envStep]),
            65
          );
        } else {
          this.envState = 'HOVER';
          this.envStep = 0;
          this.transitionEnvelopeTexture(this.getEnvelopeFrame(0), 90);
        }
      }
      targetScaleMult = 1.04 + Math.sin(t * 6.5) * 0.03;
    } else {
      // HOVER state: calm levitation with occasional 3D flourish spin (~6.5s) during IDLE
      if (this.envelopeSprite.texture !== this.getEnvelopeFrame(0)) {
        this.transitionEnvelopeTexture(this.getEnvelopeFrame(0), 100);
      }
      targetScaleMult = 1 + Math.sin(t * 2.2) * 0.012;

      if (this.mode === 'idle') {
        this.idleSpinCooldownMs -= deltaMS;
        if (this.idleSpinCooldownMs <= 0) {
          this.idleSpinCooldownMs = 6500;
          this.triggerEnvelopeSpin();
        }
      }
    }

    this.envScaleCur += (targetScaleMult - this.envScaleCur) * Math.min(1, deltaMS * 0.015);
    const appliedScale = this.envBaseScale * this.envScaleCur;
    this.envelopeSprite.scale.set(appliedScale);
    this.envelopeSprite.rotation = targetRot;

    if (this.envCrossfadeMs > 0) {
      this.envCrossfadeMs = Math.max(0, this.envCrossfadeMs - deltaMS);
      const ratio = this.envCrossfadeMs / Math.max(1, this.envCrossfadeDurationMs);
      if (ratio <= 0.01) {
        this.clearEnvelopeCrossfade();
      } else {
        this.envelopeCrossfadeSprite.alpha = ratio;
        this.envelopeCrossfadeSprite.scale.set(appliedScale);
        this.envelopeCrossfadeSprite.rotation = targetRot;
      }
    }

    // Smooth x10 multiplier reveal overlay when 10x full-screen bonus triggers
    const targetX10Alpha = this.mode === 'bonus10x' ? 1 : 0;
    this.x10RevealAlpha += (targetX10Alpha - this.x10RevealAlpha) * Math.min(1, deltaMS * 0.016);
    if (this.x10RevealAlpha > 0.015) {
      this.x10OverlayContainer.visible = true;
      this.x10OverlayContainer.alpha = Math.min(1, this.x10RevealAlpha);
      const pop = 0.86 + 0.14 * this.x10RevealAlpha + Math.sin(t * 9.5) * 0.045 * this.x10RevealAlpha;
      this.x10OverlayContainer.scale.set(pop);
      this.x10OverlayContainer.rotation = targetRot;
    } else {
      this.x10OverlayContainer.visible = false;
      this.x10OverlayContainer.alpha = 0;
    }
  }

  private updateCardSparks(deltaMS: number): void {
    const hotMode =
      this.mode === 'bonus10x' ||
      this.mode === 'tease' ||
      this.mode === 'win' ||
      this.envState === 'BURST';

    this.ambientSparkCooldownMs -= deltaMS;
    if (this.ambientSparkCooldownMs <= 0) {
      this.ambientSparkCooldownMs = this.mode === 'bonus10x' ? 95 : hotMode ? 150 : 520;
      this.spawnCardSparks(this.mode === 'bonus10x' ? 2 : 1, hotMode ? 1.15 : 0.72, false);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.lifeMs += deltaMS;
      const p = s.lifeMs / s.maxLifeMs;
      if (p >= 1) {
        s.gfx.destroy();
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * deltaMS;
      s.y += s.vy * deltaMS;
      s.gfx.position.set(s.x, s.y);
      s.gfx.rotation += s.spinSpeed * deltaMS;
      const fade = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
      s.gfx.alpha = Math.max(0, fade * s.maxAlpha);
      const scl = 0.75 + Math.sin(p * Math.PI) * 0.55;
      s.gfx.scale.set(scl);
    }
  }

  public update(deltaMS: number): void {
    this.elapsedSec += deltaMS * 0.001;
    const t = this.elapsedSec;

    // Waist stays anchored squarely on top of the gold cornice bar
    this.position.set(this.baseX, this.baseY);

    this.updateBody(deltaMS, t);
    this.updateEnvelope(deltaMS, t);
    this.updateCardSparks(deltaMS);

    // Smoothly interpolated golden aura modulation & organic striped tail sway
    const isHot =
      this.bodyState === 'TEASE' ||
      this.bodyState === 'WIN' ||
      this.mode === 'tease' ||
      this.mode === 'win' ||
      this.mode === 'bonus10x';

    const tailTargetSpeed =
      this.bodyState === 'WIN' || this.mode === 'win' || this.mode === 'bonus10x'
        ? 7.8
        : this.bodyState === 'TEASE' || this.mode === 'tease'
          ? 5.6
          : 2.51;
    const tailTargetAmp =
      this.bodyState === 'WIN' || this.mode === 'win' || this.mode === 'bonus10x'
        ? 0.14
        : this.bodyState === 'TEASE' || this.mode === 'tease'
          ? 0.095
          : 0.055;

    const tailLerp = Math.min(1, deltaMS * 0.01);
    this.tailSpeedCur += (tailTargetSpeed - this.tailSpeedCur) * tailLerp;
    this.tailAmpCur += (tailTargetAmp - this.tailAmpCur) * tailLerp;
    this.tailSprite.rotation = this.tailBaseRot + Math.sin(t * this.tailSpeedCur) * this.tailAmpCur;

    const targetAuraAlpha =
      this.mode === 'bonus10x'
        ? 0.72
        : this.bodyState === 'WIN'
          ? 0.54
          : this.bodyState === 'TEASE'
            ? 0.44
            : 0.22 + Math.sin(t * 1.65) * 0.04;
    this.auraSprite.alpha += (targetAuraAlpha - this.auraSprite.alpha) * Math.min(1, deltaMS * 0.015);
    this.auraSprite.rotation = t * (isHot ? 0.52 : 0.14);

    if (this.impactFlashAlpha > 0) {
      this.impactFlashAlpha = Math.max(0, this.impactFlashAlpha - deltaMS * 0.0022);
    }
    const baseEnvGlow =
      this.mode === 'bonus10x'
        ? 0.62 + Math.sin(t * 9.0) * 0.12
        : this.envState === 'BURST'
          ? 0.48 + Math.sin(t * 8.0) * 0.1
          : this.envState === 'SPIN_3D'
            ? 0.26
            : 0.1 + Math.sin(t * 1.8) * 0.035;
    this.envelopeGlowSprite.alpha = Math.min(0.95, baseEnvGlow + this.impactFlashAlpha);
    this.envelopeGlowSprite.scale.set(
      0.34 + (this.envState === 'BURST' ? 0.15 : 0) + this.impactFlashAlpha * 0.3
    );
  }

  public override destroy(): void {
    for (const s of this.sparks) {
      s.gfx.destroy();
    }
    this.sparks.length = 0;
    this.auraTexture.destroy(true);
    this.tailTexture.destroy(true);
    super.destroy({ children: true });
  }
}
