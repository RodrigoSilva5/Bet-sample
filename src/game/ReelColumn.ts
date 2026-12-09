import { BlurFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { REEL_PHYSICS, SYMBOL_DEFS } from './config';
import { pickSpinStripSymbol } from './SlotMath';
import { SymbolId } from './types';

export type ReelPhase = 'IDLE' | 'ANTICIPATION' | 'SPINNING' | 'OVERSHOOT';

let warmShadowTexture: Texture | null = null;

function getWarmShadowTexture(): Texture {
  if (warmShadowTexture) return warmShadowTexture;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
    grad.addColorStop(0, 'rgba(69, 24, 3, 0.44)');
    grad.addColorStop(0.5, 'rgba(92, 36, 4, 0.22)');
    grad.addColorStop(1, 'rgba(92, 36, 4, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  warmShadowTexture = Texture.from(canvas);
  return warmShadowTexture;
}

export function createSymbolNode(
  symbolId: SymbolId,
  textures: Record<string, Texture>,
  colWidth: number,
  rowHeight: number
): Container {
  const node = new Container();
  node.label = symbolId;

  const targetBox = Math.min(colWidth, rowHeight) * 0.8;

  if (symbolId === 'BLANK') {
    // Subtle translucent warm cream-gold recess shown only during Tigre da Sorte respins
    const blankTile = new Graphics();
    blankTile
      .roundRect(-targetBox / 2, -targetBox / 2, targetBox, targetBox, 14)
      .fill({ color: 0xb45309, alpha: 0.1 })
      .stroke({ width: 1.2, color: 0xd97706, alpha: 0.28 });
    node.addChild(blankTile);
    return node;
  }

  const def = SYMBOL_DEFS[symbolId];
  const tex = textures[def.assetKey];
  if (!tex) {
    return node;
  }

  const w = Math.max(1, tex.width || 256);
  const h = Math.max(1, tex.height || 256);
  // Fit cleanly within both column width and row height (~90%x92%) so symbols look full and lush
  const maxW = colWidth * (symbolId === 'WILD' || symbolId === 'MYSTERY_CARD' ? 0.89 : 0.91);
  const maxH = rowHeight * (symbolId === 'WILD' || symbolId === 'MYSTERY_CARD' ? 0.91 : 0.93);
  const scale = Math.min(maxW / w, maxH / h);
  const shadowW = w * scale;
  const shadowH = h * scale;

  // Soft warm ambient drop-shadow behind sprite so symbols settle naturally on sandy reels
  const shadowTex = getWarmShadowTexture();
  const shadow = new Sprite(shadowTex);
  shadow.anchor.set(0.5);
  shadow.position.set(1.5, shadowH * 0.1);
  shadow.scale.set((shadowW * 0.92) / 64, (shadowH * 0.72) / 64);
  node.addChild(shadow);

  const sprite = new Sprite(tex);
  sprite.anchor.set(0.5);
  sprite.scale.set(scale);
  node.addChild(sprite);

  return node;
}

export class ReelColumn {
  public readonly colIndex: number;
  public readonly container = new Container();
  public readonly cellNodes: Container[] = [];

  private readonly textures: Record<string, Texture>;
  private readonly colWidth: number;
  private readonly rowHeight: number;
  private readonly onColumnLanded: (colIndex: number) => void;

  private phase: ReelPhase = 'IDLE';
  private phaseElapsedMs = 0;
  private offsetY = 0;
  private currentSpeed = 0;
  private targetMaxSpeed = REEL_PHYSICS.maxSpeedNormal;
  private overshootRemainingMs = 0;
  private readonly overshootDurationMs = 175;
  private respinTargetSymbol: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> | null = null;
  private lockedRows: [boolean, boolean, boolean] = [false, false, false];
  private pendingSymbols: [SymbolId, SymbolId, SymbolId] | null = null;
  private readonly motionBlurFilter = new BlurFilter({
    strengthX: 0,
    strengthY: 0,
    quality: 2,
  });

  constructor(
    colIndex: number,
    initialSymbols: [SymbolId, SymbolId, SymbolId],
    textures: Record<string, Texture>,
    colWidth: number,
    rowHeight: number,
    x: number,
    y: number,
    onColumnLanded: (colIndex: number) => void
  ) {
    this.colIndex = colIndex;
    this.textures = textures;
    this.colWidth = colWidth;
    this.rowHeight = rowHeight;
    this.onColumnLanded = onColumnLanded;

    this.container.position.set(x, y);

    // 4 vertical slots: 0..2 visible, 3 wraps smoothly at top/bottom
    for (let slotIdx = 0; slotIdx < 4; slotIdx++) {
      const sym: SymbolId =
        slotIdx < 3 ? initialSymbols[slotIdx] : pickSpinStripSymbol(null);
      const cell = createSymbolNode(sym, textures, colWidth, rowHeight);
      cell.position.set(colWidth * 0.5, (slotIdx + 0.5) * rowHeight);
      this.container.addChild(cell);
      this.cellNodes.push(cell);
    }
  }

  public isActive(): boolean {
    return this.phase !== 'IDLE';
  }

  public setLockedRows(rows: [boolean, boolean, boolean]): void {
    this.lockedRows = [...rows] as [boolean, boolean, boolean];
    this.syncRowVisibility();
  }

  public clearLockedRows(): void {
    this.lockedRows = [false, false, false];
    this.syncRowVisibility();
  }

  private syncRowVisibility(): void {
    for (let r = 0; r < 3; r++) {
      this.cellNodes[r].visible = !this.lockedRows[r];
    }
    this.cellNodes[3].visible = this.phase === 'SPINNING';
  }

  public startSpin(options: {
    turbo: boolean;
    suspense?: boolean;
    skipAnticipation?: boolean;
    respinTargetSymbol?: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> | null;
  }): void {
    this.pendingSymbols = null;
    this.phaseElapsedMs = 0;
    this.offsetY = 0;
    this.overshootRemainingMs = 0;
    this.respinTargetSymbol = options.respinTargetSymbol ?? null;

    if (options.turbo) {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedTurbo;
    } else if (options.suspense) {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedSuspense;
    } else {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedNormal;
    }

    if (options.skipAnticipation) {
      this.phase = 'SPINNING';
      this.currentSpeed = this.targetMaxSpeed * 0.62;
    } else {
      this.phase = 'ANTICIPATION';
      this.currentSpeed = 0;
    }
    this.clearDimming();
    this.syncRowVisibility();
  }

  public setSuspenseBoost(enabled: boolean, turbo: boolean): void {
    if (turbo) {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedTurbo;
    } else {
      this.targetMaxSpeed = enabled ? REEL_PHYSICS.maxSpeedSuspense : REEL_PHYSICS.maxSpeedNormal;
    }
  }

  public stopWithSymbols(symbols: [SymbolId, SymbolId, SymbolId]): void {
    this.pendingSymbols = symbols;
    this.applySymbolsImmediate(symbols);
    this.phase = 'OVERSHOOT';
    this.phaseElapsedMs = 0;
    this.overshootRemainingMs = this.overshootDurationMs;
    this.currentSpeed = 0;
    this.offsetY = 0;
    this.motionBlurFilter.strengthY = 0;
    this.container.filters = null;

    // Reset stretch back to crisp 1.0 upon landing
    for (const node of this.cellNodes) {
      node.scale.set(1, 1);
    }
    this.syncRowVisibility();
    this.onColumnLanded(this.colIndex);
  }

  public haltImmediate(symbols?: [SymbolId, SymbolId, SymbolId]): void {
    this.phase = 'IDLE';
    this.phaseElapsedMs = 0;
    this.offsetY = 0;
    this.currentSpeed = 0;
    this.overshootRemainingMs = 0;
    this.motionBlurFilter.strengthY = 0;
    this.container.filters = null;
    if (symbols) {
      this.applySymbolsImmediate(symbols);
    }
    for (let r = 0; r < 3; r++) {
      this.cellNodes[r].scale.set(1, 1);
      this.cellNodes[r].position.set(this.colWidth * 0.5, (r + 0.5) * this.rowHeight);
    }
    this.syncRowVisibility();
  }

  public getVisibleCellNode(row: number): Container | undefined {
    return this.cellNodes[row];
  }

  public setCellDimmed(row: number, dimmed: boolean): void {
    const cell = this.cellNodes[row];
    if (!cell) return;
    cell.alpha = dimmed ? 0.72 : 1;
    for (const child of cell.children) {
      if (child instanceof Sprite) {
        child.tint = dimmed ? 0x9b8e7e : 0xffffff;
      }
    }
  }

  public clearDimming(): void {
    for (let r = 0; r < 3; r++) {
      this.setCellDimmed(r, false);
    }
  }

  public replaceCellSymbol(row: number, symbolId: SymbolId): void {
    const cell = this.cellNodes[row];
    if (!cell) return;
    this.replaceNodeSymbol(cell, symbolId);
    cell.scale.set(1.18, 1.18);
  }

  private applySymbolsImmediate(symbols: [SymbolId, SymbolId, SymbolId]): void {
    for (let row = 0; row < 3; row++) {
      this.replaceNodeSymbol(this.cellNodes[row], symbols[row]);
      this.cellNodes[row].position.set(this.colWidth * 0.5, (row + 0.5) * this.rowHeight);
    }
    this.replaceNodeSymbol(this.cellNodes[3], symbols[0]);
    this.cellNodes[3].position.set(this.colWidth * 0.5, 3.5 * this.rowHeight);
  }

  private replaceNodeSymbol(cell: Container, symbolId: SymbolId): void {
    if (cell.label === symbolId) return;
    cell.removeChildren().forEach((child) => child.destroy());
    const fresh = createSymbolNode(symbolId, this.textures, this.colWidth, this.rowHeight);
    cell.label = symbolId;
    while (fresh.children.length > 0) {
      cell.addChild(fresh.children[0]);
    }
    fresh.destroy();
  }

  public update(deltaMS: number): void {
    if (this.phase === 'IDLE') return;

    const frameFactor = Math.min(2.5, deltaMS / 16.6667);
    this.phaseElapsedMs += deltaMS;

    if (this.phase === 'ANTICIPATION') {
      const progress = Math.min(1, this.phaseElapsedMs / REEL_PHYSICS.anticipationMs);
      // Recoil slightly upward (-10px over 75ms) before dropping downward
      const recoilY = Math.sin(progress * Math.PI * 0.5) * REEL_PHYSICS.anticipationPx;
      for (let row = 0; row < 3; row++) {
        this.cellNodes[row].position.set(
          this.colWidth * 0.5,
          (row + 0.5) * this.rowHeight + recoilY
        );
      }
      if (progress >= 1) {
        this.phase = 'SPINNING';
        this.phaseElapsedMs = 0;
        this.currentSpeed = this.targetMaxSpeed * 0.45;
        this.syncRowVisibility();
      }
      return;
    }

    if (this.phase === 'SPINNING') {
      this.currentSpeed += (this.targetMaxSpeed - this.currentSpeed) * Math.min(1, 0.24 * frameFactor);
      this.offsetY += this.currentSpeed * frameFactor;

      const stretchRatio = Math.min(
        1,
        this.currentSpeed / Math.max(1, REEL_PHYSICS.maxSpeedTurbo)
      );
      const motionStretch = 1 + (REEL_PHYSICS.maxStretchY - 1) * stretchRatio;

      // Subtle vertical motion blur proportional to velocity
      const targetBlurY = stretchRatio > 0.32 ? stretchRatio * 10.5 : 0;
      if (targetBlurY > 0.4) {
        this.motionBlurFilter.strengthX = 0;
        this.motionBlurFilter.strengthY = targetBlurY;
        if (!this.container.filters) {
          this.container.filters = [this.motionBlurFilter];
        }
      } else if (this.container.filters) {
        this.motionBlurFilter.strengthY = 0;
        this.container.filters = null;
      }

      while (this.offsetY >= this.rowHeight) {
        this.offsetY -= this.rowHeight;
        const prev0 = (this.cellNodes[0].label || 'ORANGE') as SymbolId;
        const prev1 = (this.cellNodes[1].label || 'POUCH') as SymbolId;
        const prev2 = (this.cellNodes[2].label || 'INGOT') as SymbolId;
        const nextSym = pickSpinStripSymbol(this.respinTargetSymbol);

        this.replaceNodeSymbol(this.cellNodes[0], nextSym);
        this.replaceNodeSymbol(this.cellNodes[1], prev0);
        this.replaceNodeSymbol(this.cellNodes[2], prev1);
        this.replaceNodeSymbol(this.cellNodes[3], prev2);
      }

      for (let row = 0; row < 4; row++) {
        const yPos = (row - 0.5) * this.rowHeight + this.offsetY;
        const node = this.cellNodes[row];
        node.position.set(this.colWidth * 0.5, yPos);
        node.scale.set(1 / Math.sqrt(motionStretch), motionStretch);
        if (row < 3 && this.lockedRows[row]) {
          node.visible = false;
        } else {
          node.visible = true;
        }
      }
      return;
    }

    if (this.phase === 'OVERSHOOT') {
      this.overshootRemainingMs = Math.max(0, this.overshootRemainingMs - deltaMS);
      const t = 1 - this.overshootRemainingMs / this.overshootDurationMs;
      // Elastic overshoot bounce of 11px downward decaying cleanly back to 0
      const bounceY = Math.sin(t * Math.PI) * (1 - t * 0.35) * REEL_PHYSICS.overshootBouncePx;
      for (let row = 0; row < 3; row++) {
        this.cellNodes[row].position.set(
          this.colWidth * 0.5,
          (row + 0.5) * this.rowHeight + bounceY
        );
      }
      if (this.overshootRemainingMs <= 0) {
        this.phase = 'IDLE';
        for (let row = 0; row < 3; row++) {
          this.cellNodes[row].position.set(
            this.colWidth * 0.5,
            (row + 0.5) * this.rowHeight
          );
        }
        if (this.pendingSymbols) {
          this.applySymbolsImmediate(this.pendingSymbols);
        }
        this.syncRowVisibility();
      }
    }
  }
}
