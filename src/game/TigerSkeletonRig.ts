import { Container, MeshPlane, Sprite, Texture } from 'pixi.js';
import { TigerAnimationMode } from './types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function gaussianWeight(dx: number, dy: number, rx: number, ry: number): number {
  const nx = dx / rx;
  const ny = dy / ry;
  return Math.exp(-(nx * nx + ny * ny));
}

export class TigerSkeletonRig extends Container {
  public readonly auraSprite: Sprite;
  public readonly shadowSprite: Sprite;
  public readonly mesh: MeshPlane;
  private readonly envelopeGlowSprite: Sprite;

  private readonly auraTexture: Texture;
  private readonly shadowTexture: Texture;
  private readonly restPositions: Float32Array;
  private readonly weightsTorso: Float32Array;
  private readonly weightsHead: Float32Array;
  private readonly weightsScepterArm: Float32Array;
  private readonly weightsTail: Float32Array;

  private readonly texWidth: number;
  private readonly texHeight: number;

  private mode: TigerAnimationMode = 'idle';
  private elapsedSec = 0;
  private baseX: number;
  private baseY: number;

  constructor(tigerTexture: Texture, x: number, y: number, baseScale = 0.62) {
    super();
    this.baseX = x;
    this.baseY = y;
    this.position.set(x, y);
    this.scale.set(baseScale);

    this.texWidth = Math.max(1, tigerTexture.width || 612);
    this.texHeight = Math.max(1, tigerTexture.height || 408);

    // Warm golden rim-light radial aura behind the mascot
    this.auraTexture = this.createRadialAuraTexture(320);
    this.auraSprite = new Sprite(this.auraTexture);
    this.auraSprite.anchor.set(0.5);
    this.auraSprite.blendMode = 'add';
    this.auraSprite.scale.set(1.78);
    this.auraSprite.alpha = 0.36;
    this.addChild(this.auraSprite);

    // Subtle warm shadow beneath the mascot for separation against emerald roof
    this.shadowTexture = this.createShadowTexture(260);
    this.shadowSprite = new Sprite(this.shadowTexture);
    this.shadowSprite.anchor.set(0.5);
    this.shadowSprite.position.set(0, this.texHeight * 0.28);
    this.shadowSprite.scale.set(1.35, 0.52);
    this.shadowSprite.alpha = 0.44;
    this.addChild(this.shadowSprite);

    // 16x16 deformable MeshPlane with vertex skinning weights
    this.mesh = new MeshPlane({
      texture: tigerTexture,
      verticesX: 16,
      verticesY: 16,
    });
    this.mesh.autoResize = false;
    this.mesh.pivot.set(this.texWidth * 0.5, this.texHeight * 0.5);
    this.mesh.position.set(0, 0);
    this.addChild(this.mesh);

    // Periodic golden shimmer accent over the x10 red envelope held in the right hand (viewer left)
    this.envelopeGlowSprite = new Sprite(this.auraTexture);
    this.envelopeGlowSprite.anchor.set(0.5);
    this.envelopeGlowSprite.blendMode = 'add';
    this.envelopeGlowSprite.position.set(-this.texWidth * 0.37, -this.texHeight * 0.25);
    this.envelopeGlowSprite.scale.set(0.52);
    this.envelopeGlowSprite.alpha = 0.22;
    this.addChild(this.envelopeGlowSprite);

    const posAttr = this.mesh.geometry.getAttribute('aPosition');
    const raw = posAttr.buffer.data as Float32Array;
    this.restPositions = Float32Array.from(raw);

    const vertexCount = this.restPositions.length / 2;
    this.weightsTorso = new Float32Array(vertexCount);
    this.weightsHead = new Float32Array(vertexCount);
    this.weightsScepterArm = new Float32Array(vertexCount);
    this.weightsTail = new Float32Array(vertexCount);

    for (let i = 0; i < vertexCount; i++) {
      const rx = this.restPositions[i * 2];
      const ry = this.restPositions[i * 2 + 1];
      const nx = rx / this.texWidth;
      const ny = ry / this.texHeight;

      // Head bone: sunglasses, ears & smile
      const wHead = gaussianWeight(nx - 0.56, ny - 0.23, 0.22, 0.2);
      // Torso bone: chest, red vest & white belly
      const wTorso = gaussianWeight(nx - 0.52, ny - 0.65, 0.24, 0.26);
      // Raised arm holding glowing x10 red envelope
      const wScepter = gaussianWeight(nx - 0.13, ny - 0.31, 0.18, 0.22);
      // Tail bone: curled striped tail on right side
      const wTail = gaussianWeight(nx - 0.89, ny - 0.58, 0.16, 0.22);

      const sum = Math.max(0.0001, wHead + wTorso + wScepter + wTail);
      this.weightsHead[i] = clamp01(wHead / sum);
      this.weightsTorso[i] = clamp01(wTorso / sum);
      this.weightsScepterArm[i] = clamp01(wScepter / sum);
      this.weightsTail[i] = clamp01(wTail / sum);
    }
  }

  private createRadialAuraTexture(size: number): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 6, half, half, half);
      grad.addColorStop(0, 'rgba(255, 244, 178, 0.95)');
      grad.addColorStop(0.35, 'rgba(251, 191, 36, 0.62)');
      grad.addColorStop(0.68, 'rgba(245, 158, 11, 0.22)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    return Texture.from(canvas);
  }

  private createShadowTexture(size: number): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
      grad.addColorStop(0, 'rgba(28, 3, 6, 0.85)');
      grad.addColorStop(0.55, 'rgba(40, 4, 8, 0.45)');
      grad.addColorStop(1, 'rgba(40, 4, 8, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    return Texture.from(canvas);
  }

  public setMode(mode: TigerAnimationMode): void {
    this.mode = mode;
  }

  public getMode(): TigerAnimationMode {
    return this.mode;
  }

  public update(deltaMS: number): void {
    this.elapsedSec += deltaMS * 0.001;
    const t = this.elapsedSec;

    let floatY = 0;
    let breathAmp = 0.018;
    let headTilt = 0;
    let headBobY = 0;
    let scepterSwing = 0;
    let scepterLiftY = 0;
    let tailWagX = 0;
    let tailWagY = 0;
    let targetAuraAlpha = 0.28;
    let auraPulseScale = 1.65;

    switch (this.mode) {
      case 'idle': {
        floatY = Math.sin(t * 2.1) * 2.0; // ±2px
        breathAmp = 0.02 + Math.sin(t * 2.1) * 0.012;
        headTilt = Math.sin(t * 1.45) * 0.045;
        headBobY = Math.sin(t * 2.1 + 0.4) * 2.5;
        scepterSwing = Math.sin(t * 2.4) * 4.5;
        scepterLiftY = Math.cos(t * 2.4) * 3.0;
        tailWagX = Math.sin(t * 3.1) * 6.0;
        tailWagY = Math.cos(t * 3.1) * 2.5;
        targetAuraAlpha = 0.26 + Math.sin(t * 2.0) * 0.06;
        auraPulseScale = 1.62 + Math.sin(t * 2.0) * 0.05;
        break;
      }
      case 'spin': {
        floatY = Math.sin(t * 6.5) * 3.2;
        breathAmp = 0.028 + Math.sin(t * 7.2) * 0.015;
        headTilt = Math.sin(t * 5.2) * 0.075;
        headBobY = Math.sin(t * 6.5 + 0.3) * 4.0;
        scepterSwing = Math.sin(t * 8.0) * 8.5;
        scepterLiftY = Math.cos(t * 8.0) * 5.5;
        tailWagX = Math.sin(t * 9.0) * 9.5;
        tailWagY = Math.cos(t * 9.0) * 4.0;
        targetAuraAlpha = 0.45;
        auraPulseScale = 1.72 + Math.sin(t * 6.5) * 0.07;
        break;
      }
      case 'win': {
        floatY = Math.abs(Math.sin(t * 7.5)) * -7.0;
        breathAmp = 0.032 + Math.sin(t * 8.5) * 0.02;
        headTilt = Math.sin(t * 7.8) * 0.1;
        headBobY = Math.sin(t * 7.5) * 5.0;
        scepterSwing = Math.sin(t * 10.5) * 12.0;
        scepterLiftY = -Math.abs(Math.cos(t * 10.5)) * 8.0;
        tailWagX = Math.sin(t * 12.0) * 13.0;
        tailWagY = Math.cos(t * 12.0) * 5.5;
        targetAuraAlpha = 0.52;
        auraPulseScale = 1.82 + Math.sin(t * 7.5) * 0.09;
        break;
      }
      case 'bonus10x': {
        floatY = Math.abs(Math.sin(t * 9.2)) * -12.0;
        breathAmp = 0.045 + Math.sin(t * 10.0) * 0.025;
        headTilt = Math.sin(t * 9.5) * 0.13;
        headBobY = Math.sin(t * 9.2) * 6.5;
        scepterSwing = Math.sin(t * 13.0) * 17.0;
        scepterLiftY = -Math.abs(Math.cos(t * 13.0)) * 12.0;
        tailWagX = Math.sin(t * 14.5) * 16.0;
        tailWagY = Math.cos(t * 14.5) * 7.0;
        targetAuraAlpha = 0.85 + Math.sin(t * 10.0) * 0.12;
        auraPulseScale = 2.0 + Math.sin(t * 10.0) * 0.14;
        break;
      }
    }

    this.position.set(this.baseX, this.baseY + floatY);
    this.auraSprite.alpha += (targetAuraAlpha - this.auraSprite.alpha) * Math.min(1, deltaMS * 0.012);
    this.auraSprite.scale.set(auraPulseScale);
    this.auraSprite.rotation = t * (this.mode === 'bonus10x' ? 0.85 : 0.25);

    const envBurst = Math.pow(0.5 + 0.5 * Math.sin(t * 1.9), 3);
    const envBaseAlpha = this.mode === 'bonus10x' ? 0.65 : this.mode === 'win' ? 0.42 : 0.12;
    this.envelopeGlowSprite.alpha = envBaseAlpha + envBurst * 0.34;
    this.envelopeGlowSprite.position.set(
      -this.texWidth * 0.37 + scepterSwing * 0.8,
      -this.texHeight * 0.25 + scepterLiftY * 0.8
    );
    this.envelopeGlowSprite.scale.set(0.46 + envBurst * 0.22);

    const posAttr = this.mesh.geometry.getAttribute('aPosition');
    const data = posAttr.buffer.data as Float32Array;
    const cx = this.texWidth * 0.5;
    const cy = this.texHeight * 0.5;
    const headPivotY = this.texHeight * 0.36;

    const vertexCount = this.restPositions.length / 2;
    for (let i = 0; i < vertexCount; i++) {
      const rx = this.restPositions[i * 2];
      const ry = this.restPositions[i * 2 + 1];

      const wt = this.weightsTorso[i];
      const wh = this.weightsHead[i];
      const ws = this.weightsScepterArm[i];
      const wl = this.weightsTail[i];

      // Torso radial breathing expansion
      const torsoDx = (rx - cx) * breathAmp * wt;
      const torsoDy = (ry - cy) * breathAmp * 0.7 * wt;

      // Head tilt rotation around neck pivot + vertical bounce
      const hdx = rx - cx;
      const hdy = ry - headPivotY;
      const cosH = Math.cos(headTilt * wh);
      const sinH = Math.sin(headTilt * wh);
      const headDx = hdx * cosH - hdy * sinH - hdx;
      const headDy = hdx * sinH + hdy * cosH - hdy + headBobY * wh;

      // Ruyi scepter arm celebration swing
      const scepterDx = scepterSwing * ws;
      const scepterDy = scepterLiftY * ws;

      // Tail harmonic wag
      const tailDx = tailWagX * wl;
      const tailDy = tailWagY * wl;

      data[i * 2] = rx + torsoDx + headDx + scepterDx + tailDx;
      data[i * 2 + 1] = ry + torsoDy + headDy + scepterDy + tailDy;
    }

    posAttr.buffer.update();
  }

  public override destroy(): void {
    this.auraTexture.destroy(true);
    this.shadowTexture.destroy(true);
    super.destroy({ children: true });
  }
}
