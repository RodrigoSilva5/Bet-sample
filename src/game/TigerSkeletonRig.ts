import { Container, Sprite, Texture } from 'pixi.js';
import { TigerAnimationMode } from './types';

export interface TigerFrameSet {
  /** 6 frames from Idle/Blink sheet (0,1,2 = inhale, 3 = blink, 4 = exhale, 5 = return base) */
  idle: Texture[];
  /** 3 frames from Tease/Win sheet Row 1: Anticipation / Tease */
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
  smoothFade: boolean;
}

export class TigerSkeletonRig extends Container {
  public readonly auraSprite: Sprite;
  public readonly tailSprite: Sprite;
  public readonly sprite: Sprite;
  private readonly crossfadeSprite: Sprite;
  private readonly envelopeSprite: Sprite;
  private readonly envelopeGlowSprite: Sprite;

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

  private crossfadeRemainingMs = 0;
  private readonly crossfadeDurationMs = 220;

  private envState: EnvelopeState = 'HOVER';
  private envStep = 0;
  private envTimerMs = 0;
  private envBurstOneShot = false;
  private idleSpinCooldownMs = 7000;

  private impactFlashAlpha = 0;
  private elapsedSec = 0;

  private readonly baseX: number;
  private readonly baseY: number;
  private readonly tailBaseRot = -0.04;
  private readonly envBaseX: number;
  private readonly envBaseY: number;
  private readonly envBaseScale: number;
  private readonly envBaseTilt = -0.25; // ~ -14.3 deg aligned to raised palm thumb & index finger

  // Action cadences (~11-12 FPS for crisp Tease/Win/3D spin)
  private readonly bodyActionStepMs = 90;
  private readonly envSpinStepMs = 85;
  private readonly envBurstStepMs = 90;

  // Calm ~2.5s breathing timeline (sum = 2500ms)
  private readonly calmBreathSequence: readonly IdleSubPhase[] = [
    { frameIndex: 0, durationMs: 520, smoothFade: true },
    { frameIndex: 1, durationMs: 440, smoothFade: true },
    { frameIndex: 2, durationMs: 540, smoothFade: true },
    { frameIndex: 4, durationMs: 440, smoothFade: true },
    { frameIndex: 5, durationMs: 560, smoothFade: true },
  ];

  // Every 3rd breath cycle inserts a quick natural 150ms blink right at peak (sum = 2500ms)
  private readonly blinkBreathSequence: readonly IdleSubPhase[] = [
    { frameIndex: 0, durationMs: 520, smoothFade: true },
    { frameIndex: 1, durationMs: 440, smoothFade: true },
    { frameIndex: 2, durationMs: 390, smoothFade: true },
    { frameIndex: 3, durationMs: 150, smoothFade: false },
    { frameIndex: 4, durationMs: 440, smoothFade: false },
    { frameIndex: 5, durationMs: 560, smoothFade: true },
  ];

  private readonly teasePattern = [0, 1, 2, 1];
  private readonly winLoopPattern = [0, 1, 2, 1];
  private readonly winImpactPattern = [0, 1, 2];

  private readonly envSpinPattern = [0, 1, 2, 3, 4, 5, 0];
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

    // Fingertip-aligned position on the raised right paw (thumb & index finger) matching original reference
    this.envBaseX = pawLocalX - 24;
    this.envBaseY = pawLocalY - 58;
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

    // Previous-pose crossfade overlay so 2.5s calm breathing dissolves smoothly at 60 FPS
    this.crossfadeSprite = new Sprite(baseIdleTex);
    this.crossfadeSprite.anchor.set(0.5, waistY);
    this.crossfadeSprite.position.set(0, 0);
    this.crossfadeSprite.alpha = 0;
    this.crossfadeSprite.visible = false;
    this.addChild(this.crossfadeSprite);

    // Additive glow & burst halo behind/around the floating ? envelope
    this.envelopeGlowSprite = new Sprite(this.auraTexture);
    this.envelopeGlowSprite.anchor.set(0.5);
    this.envelopeGlowSprite.blendMode = 'add';
    this.envelopeGlowSprite.position.set(this.envBaseX, this.envBaseY);
    this.envelopeGlowSprite.scale.set(0.32);
    this.envelopeGlowSprite.alpha = 0.1;
    this.addChild(this.envelopeGlowSprite);

    // Floating 9-frame Red ? Envelope child layer
    const baseEnvTex = this.frames.envelopeFrames[0] ?? Texture.EMPTY;
    this.envelopeSprite = new Sprite(baseEnvTex);
    this.envelopeSprite.anchor.set(0.5);
    this.envelopeSprite.position.set(this.envBaseX, this.envBaseY);
    this.envelopeSprite.scale.set(this.envBaseScale);
    this.envelopeSprite.rotation = this.envBaseTilt;
    this.envelopeSprite.visible = this.frames.envelopeFrames.length > 0;
    this.addChild(this.envelopeSprite);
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
      // Base S/J-curved tail body from lower-left hip anchor up into right archway space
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

      // Warm golden-orange fur gradient matching Tiger coat
      traceTailPath();
      const furGrad = ctx.createLinearGradient(16, 170, 134, 32);
      furGrad.addColorStop(0, '#c2540a');
      furGrad.addColorStop(0.35, '#f59e0b');
      furGrad.addColorStop(0.72, '#fbbf24');
      furGrad.addColorStop(1, '#d97706');
      ctx.fillStyle = furGrad;
      ctx.fill();

      // Clip interior shading & stripes to exact tail silhouette
      ctx.save();
      traceTailPath();
      ctx.clip();

      // Subtle dark underside shadow for 3D cylindrical volume
      const shadowGrad = ctx.createRadialGradient(84, 118, 18, 92, 128, 95);
      shadowGrad.addColorStop(0, 'rgba(92, 28, 6, 0)');
      shadowGrad.addColorStop(0.7, 'rgba(92, 28, 6, 0.28)');
      shadowGrad.addColorStop(1, 'rgba(66, 18, 4, 0.56)');
      ctx.fillStyle = shadowGrad;
      ctx.fillRect(0, 0, w, h);

      // Soft warm cream rim highlight along upper outer crest
      ctx.strokeStyle = 'rgba(254, 243, 199, 0.55)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(40, 158);
      ctx.bezierCurveTo(90, 152, 128, 124, 127, 74);
      ctx.stroke();

      // Dark espresso tiger stripes wrapping around the curve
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

      // Crisp warm subtle outline so tail separates cleanly against red arch & sky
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

  private clearCrossfade(): void {
    this.crossfadeRemainingMs = 0;
    this.crossfadeSprite.alpha = 0;
    this.crossfadeSprite.visible = false;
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
      x: this.baseX + this.envelopeSprite.x * this.baseScale,
      y: this.baseY + this.envelopeSprite.y * this.baseScale,
    };
  }

  public triggerEnvelopeSpin(): void {
    if (this.frames.envelopeFrames.length === 0) return;
    if (this.mode === 'win' || this.mode === 'bonus10x') return;
    this.envBurstOneShot = false;
    this.envState = 'SPIN_3D';
    this.envStep = 0;
    this.envTimerMs = 0;
    this.envelopeSprite.texture = this.getEnvelopeFrame(this.envSpinPattern[0]);
  }

  public setMode(mode: TigerAnimationMode): void {
    const prev = this.mode;
    this.mode = mode;

    if (mode === 'spin') {
      if (prev !== 'spin') {
        this.triggerEnvelopeSpin();
      }
      if (this.bodyState === 'WIN' || this.bodyState === 'TEASE') {
        this.clearCrossfade();
        this.winImpactOneShot = false;
        this.bodyState = 'RETURNING';
        this.bodyStep = 0;
        this.bodyTimerMs = 0;
        this.sprite.texture = this.getReturnBaseFrame();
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
        this.clearCrossfade();
        this.winImpactOneShot = false;
        this.bodyState = 'WIN';
        this.bodyStep = 0;
        this.bodyTimerMs = 0;
        this.sprite.texture = this.frames.win[0] ?? this.getIdleFrame(0);
      }
      if (this.frames.envelopeFrames.length > 0 && this.envState !== 'BURST') {
        this.envBurstOneShot = false;
        this.envState = 'BURST';
        this.envStep = 0;
        this.envTimerMs = 0;
        this.envelopeSprite.texture = this.getEnvelopeFrame(this.envBurstLoopPattern[0]);
      }
      return;
    }

    // Returning to calm IDLE
    if (this.bodyState === 'WIN' || this.bodyState === 'TEASE') {
      this.clearCrossfade();
      this.winImpactOneShot = false;
      this.bodyState = 'RETURNING';
      this.bodyStep = 0;
      this.bodyTimerMs = 0;
      this.sprite.texture = this.getReturnBaseFrame();
    }
    if (this.envState === 'BURST') {
      this.envBurstOneShot = false;
      this.envState = 'HOVER';
      this.envStep = 0;
      this.envTimerMs = 0;
      this.envelopeSprite.texture = this.getEnvelopeFrame(0);
    }
  }

  public getMode(): TigerAnimationMode {
    return this.mode;
  }

  public triggerTease(): void {
    if (this.frames.tease.length === 0) return;
    this.clearCrossfade();
    this.winImpactOneShot = false;
    this.bodyState = 'TEASE';
    this.bodyStep = 0;
    this.bodyTimerMs = 0;
    this.sprite.texture = this.frames.tease[0];
  }

  public triggerWildImpact(): void {
    this.impactFlashAlpha = 0.86;

    // Envelope switches immediately to Row 3 (pop -> intense golden ? burst -> radiant aura + sparkles)
    if (this.frames.envelopeFrames.length > 0) {
      this.envBurstOneShot = this.mode !== 'win' && this.mode !== 'bonus10x';
      this.envState = 'BURST';
      this.envStep = 0;
      this.envTimerMs = 0;
      this.envelopeSprite.texture = this.getEnvelopeFrame(6);
    }

    if (this.frames.win.length === 0) return;
    this.clearCrossfade();
    if (this.mode !== 'win' && this.mode !== 'bonus10x') {
      this.winImpactOneShot = true;
    }
    this.bodyState = 'WIN';
    this.bodyStep = 0;
    this.bodyTimerMs = 0;
    this.sprite.texture = this.frames.win[0];
  }

  private updateBody(deltaMS: number, t: number): void {
    if (this.bodyState === 'TEASE') {
      this.clearCrossfade();
      this.bodyTimerMs += deltaMS;
      if (this.bodyTimerMs >= this.bodyActionStepMs) {
        this.bodyTimerMs -= this.bodyActionStepMs;
        this.bodyStep = (this.bodyStep + 1) % this.teasePattern.length;
        const idx = this.teasePattern[this.bodyStep];
        this.sprite.texture = this.frames.tease[idx] ?? this.getIdleFrame(0);
      }
      const lean = 1.012 + Math.sin(t * 7.5) * 0.01;
      this.sprite.scale.set(lean, lean * (1 + Math.sin(t * 7.5 + 0.6) * 0.008));
      return;
    }

    if (this.bodyState === 'WIN') {
      this.clearCrossfade();
      this.bodyTimerMs += deltaMS;
      if (this.bodyTimerMs >= this.bodyActionStepMs) {
        this.bodyTimerMs -= this.bodyActionStepMs;
        if (this.winImpactOneShot) {
          this.bodyStep++;
          if (this.bodyStep < this.winImpactPattern.length) {
            const idx = this.winImpactPattern[this.bodyStep];
            this.sprite.texture = this.frames.win[idx] ?? this.getReturnBaseFrame();
          } else {
            this.winImpactOneShot = false;
            this.bodyState = 'RETURNING';
            this.bodyStep = 0;
            this.bodyTimerMs = 0;
            this.sprite.texture = this.getReturnBaseFrame();
          }
        } else {
          this.bodyStep = (this.bodyStep + 1) % this.winLoopPattern.length;
          const idx = this.winLoopPattern[this.bodyStep];
          this.sprite.texture = this.frames.win[idx] ?? this.getReturnBaseFrame();
        }
      }
      const cheer = 1.018 + Math.sin(t * 8.2) * 0.014;
      this.sprite.scale.set(cheer);
      return;
    }

    if (this.bodyState === 'RETURNING') {
      this.clearCrossfade();
      this.bodyTimerMs += deltaMS;
      if (this.bodyTimerMs >= this.bodyActionStepMs) {
        this.bodyTimerMs = 0;
        this.bodyState = 'IDLE';
        this.bodyStep = 0;
        this.sprite.texture = this.getIdleFrame(0);
      }
      this.sprite.scale.set(1);
      return;
    }

    // IDLE / calm SPIN: ~2.5s slow breathing loop with silky crossfades and quick 150ms blink every 3rd cycle
    this.sprite.scale.set(1);
    this.crossfadeSprite.scale.set(1);

    let activeSeq = this.getActiveBreathSequence();
    if (this.bodyStep >= activeSeq.length) {
      this.bodyStep = 0;
    }

    this.bodyTimerMs += deltaMS;
    const currentPhase = activeSeq[this.bodyStep];

    if (this.bodyTimerMs >= currentPhase.durationMs) {
      this.bodyTimerMs -= currentPhase.durationMs;
      const prevTexture = this.sprite.texture;

      this.bodyStep++;
      if (this.bodyStep >= activeSeq.length) {
        this.bodyStep = 0;
        this.idleBreathCycleCount = (this.idleBreathCycleCount + 1) % 3;
        activeSeq = this.getActiveBreathSequence();
      }

      const nextPhase = activeSeq[this.bodyStep];
      const nextTexture = this.getIdleFrame(nextPhase.frameIndex);
      this.sprite.texture = nextTexture;

      if (nextPhase.smoothFade && prevTexture !== nextTexture) {
        this.crossfadeSprite.texture = prevTexture;
        this.crossfadeSprite.alpha = 1;
        this.crossfadeSprite.visible = true;
        this.crossfadeRemainingMs = this.crossfadeDurationMs;
      } else {
        this.clearCrossfade();
      }
    }

    if (this.crossfadeRemainingMs > 0) {
      this.crossfadeRemainingMs = Math.max(0, this.crossfadeRemainingMs - deltaMS);
      const ratio = this.crossfadeRemainingMs / this.crossfadeDurationMs;
      if (ratio <= 0.01) {
        this.clearCrossfade();
      } else {
        this.crossfadeSprite.alpha = ratio;
      }
    }
  }

  private updateEnvelope(deltaMS: number, t: number): void {
    if (!this.envelopeSprite.visible) return;

    // Gentle hover right against the raised paw fingertips (thumb & index)
    const bobOffset = Math.sin(t * 1.65) * 2.0;
    const tiltSway = Math.sin(t * 1.25) * 0.018;
    const ex = this.envBaseX;
    const ey = this.envBaseY + bobOffset;
    this.envelopeSprite.position.set(ex, ey);
    this.envelopeGlowSprite.position.set(ex, ey);

    if (this.envState === 'BURST') {
      this.envTimerMs += deltaMS;
      if (this.envTimerMs >= this.envBurstStepMs) {
        this.envTimerMs -= this.envBurstStepMs;
        if (this.envBurstOneShot) {
          this.envStep++;
          if (this.envStep < this.envBurstOneShotPattern.length) {
            this.envelopeSprite.texture = this.getEnvelopeFrame(
              this.envBurstOneShotPattern[this.envStep]
            );
          } else {
            this.envBurstOneShot = false;
            this.envState = 'HOVER';
            this.envStep = 0;
            this.envelopeSprite.texture = this.getEnvelopeFrame(0);
          }
        } else {
          this.envStep = (this.envStep + 1) % this.envBurstLoopPattern.length;
          this.envelopeSprite.texture = this.getEnvelopeFrame(
            this.envBurstLoopPattern[this.envStep]
          );
        }
      }
      const burstPulse = 1.07 + Math.sin(t * 9.0) * 0.05;
      this.envelopeSprite.scale.set(this.envBaseScale * burstPulse);
      this.envelopeSprite.rotation = this.envBaseTilt + Math.sin(t * 6.0) * 0.04;
      return;
    }

    if (this.envState === 'SPIN_3D') {
      this.envTimerMs += deltaMS;
      if (this.envTimerMs >= this.envSpinStepMs) {
        this.envTimerMs -= this.envSpinStepMs;
        this.envStep++;
        if (this.envStep < this.envSpinPattern.length) {
          this.envelopeSprite.texture = this.getEnvelopeFrame(this.envSpinPattern[this.envStep]);
        } else {
          this.envState = 'HOVER';
          this.envStep = 0;
          this.envelopeSprite.texture = this.getEnvelopeFrame(0);
        }
      }
      const spinLift = 1.03 + Math.sin(t * 6.5) * 0.025;
      this.envelopeSprite.scale.set(this.envBaseScale * spinLift);
      this.envelopeSprite.rotation = this.envBaseTilt + tiltSway;
      return;
    }

    // HOVER state: calm levitation with occasional 3D flourish spin (~7s) during IDLE
    this.envelopeSprite.texture = this.getEnvelopeFrame(0);
    this.envelopeSprite.scale.set(this.envBaseScale);
    this.envelopeSprite.rotation = this.envBaseTilt + tiltSway;

    if (this.mode === 'idle') {
      this.idleSpinCooldownMs -= deltaMS;
      if (this.idleSpinCooldownMs <= 0) {
        this.idleSpinCooldownMs = 7000;
        this.triggerEnvelopeSpin();
      }
    }
  }

  public update(deltaMS: number): void {
    this.elapsedSec += deltaMS * 0.001;
    const t = this.elapsedSec;

    // Waist stays anchored squarely on top of the gold cornice bar
    this.position.set(this.baseX, this.baseY);

    this.updateBody(deltaMS, t);
    this.updateEnvelope(deltaMS, t);

    // Subtle ambient golden aura modulation & organic striped tail sway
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
          : 2.51; // synced to ~2.5s calm breath cycle
    const tailAmp =
      this.bodyState === 'WIN' || this.mode === 'win' || this.mode === 'bonus10x'
        ? 0.14
        : this.bodyState === 'TEASE' || this.mode === 'tease'
          ? 0.095
          : 0.055;
    this.tailSprite.rotation = this.tailBaseRot + Math.sin(t * tailTargetSpeed) * tailAmp;

    const targetAuraAlpha =
      this.mode === 'bonus10x'
        ? 0.68
        : this.bodyState === 'WIN'
          ? 0.52
          : this.bodyState === 'TEASE'
            ? 0.42
            : 0.22 + Math.sin(t * 1.65) * 0.04;
    this.auraSprite.alpha += (targetAuraAlpha - this.auraSprite.alpha) * Math.min(1, deltaMS * 0.015);
    this.auraSprite.rotation = t * (isHot ? 0.52 : 0.14);

    // Subtle shimmer around floating envelope + bright burst when absorbing Wild energy orbs
    if (this.impactFlashAlpha > 0) {
      this.impactFlashAlpha = Math.max(0, this.impactFlashAlpha - deltaMS * 0.0022);
    }
    const baseEnvGlow =
      this.envState === 'BURST'
        ? 0.48 + Math.sin(t * 8.0) * 0.1
        : this.envState === 'SPIN_3D'
          ? 0.24
          : 0.08 + Math.sin(t * 1.65) * 0.03;
    this.envelopeGlowSprite.alpha = Math.min(0.95, baseEnvGlow + this.impactFlashAlpha);
    this.envelopeGlowSprite.scale.set(
      0.32 + (this.envState === 'BURST' ? 0.14 : 0) + this.impactFlashAlpha * 0.28
    );
  }

  public override destroy(): void {
    this.auraTexture.destroy(true);
    this.tailTexture.destroy(true);
    super.destroy({ children: true });
  }
}
