import { BlurFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { REEL_PHYSICS, SYMBOL_DEFS } from './config';
import { pickSpinStripSymbol } from './SlotMath';
import { SymbolId } from './types';

export type ReelPhase =
  | 'IDLE'
  | 'ANTICIPATION'
  | 'ACCELERATING'
  | 'SPINNING'
  | 'DECELERATING'
  | 'SETTLING';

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

  if (symbolId === 'BLANK') {
    // Empty slot during Tigre da Sorte respins shows only the clean sandy reel background
    return node;
  }

  const def = SYMBOL_DEFS[symbolId];
  const tex = textures[def.assetKey];
  if (!tex) {
    return node;
  }

  const w = Math.max(1, tex.width || 256);
  const h = Math.max(1, tex.height || 256);
  // Fit cleanly within both column width and row height so symbols fill compact cells with cohesive 3D presence
  const maxW = colWidth * (symbolId === 'WILD' || symbolId === 'MYSTERY_CARD' ? 0.95 : 0.94);
  const maxH = rowHeight * (symbolId === 'WILD' || symbolId === 'MYSTERY_CARD' ? 0.95 : 0.96);
  const scale = Math.min(maxW / w, maxH / h);
  const shadowW = w * scale;
  const shadowH = h * scale;

  // Soft warm ambient contact shadow underneath sprite so symbols sit grounded on sandy reels
  const shadowTex = getWarmShadowTexture();
  const shadow = new Sprite(shadowTex);
  shadow.anchor.set(0.5);
  shadow.position.set(1.5, Math.round(shadowH * 0.13));
  shadow.scale.set((shadowW * 0.9) / 64, (shadowH * 0.72) / 64);
  shadow.alpha = 0.88;
  node.addChild(shadow);

  const sprite = new Sprite(tex);
  sprite.anchor.set(0.5);
  sprite.scale.set(scale);
  node.addChild(sprite);

  return node;
}

const COLUMN_SPEED_FACTORS = [1.0, 1.045, 0.96] as const;

export class ReelColumn {
  public readonly colIndex: number;
  public readonly container = new Container();
  public readonly cellNodes: Container[] = [];

  private readonly clipContainer = new Container();
  private readonly stripContainer = new Container();
  private readonly colMask = new Graphics();

  private readonly textures: Record<string, Texture>;
  private readonly colWidth: number;
  private readonly rowHeight: number;
  private readonly gridHeight: number;
  private readonly centerX: number;
  private readonly halfRowY: number;
  private readonly onColumnLanded: (colIndex: number) => void;

  private phase: ReelPhase = 'IDLE';
  private phaseElapsedMs = 0;
  private spinTimeMs = 0;
  private startDelayMs = 0;
  private offsetY = 0;
  private currentSpeed = 0;
  private targetMaxSpeed = REEL_PHYSICS.maxSpeedNormal;
  private isTurboSpin = false;

  // Deceleration & firm brake overshoot state
  private stopQueue: SymbolId[] = [];
  private decelWrapsRemaining = 0;
  private decelTotalTravel = 0;
  private decelTraveled = 0;
  private decelDurationMs = 280;
  private decelElapsedMs = 0;
  private overshootPx = 0;
  private settleStartOffsetY = 0;
  private settleDurationMs = 135;

  private respinTargetSymbol: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> | null = null;
  private lockedRows: [boolean, boolean, boolean] = [false, false, false];
  private pendingSymbols: [SymbolId, SymbolId, SymbolId] | null = null;
  private settleWaiters: Array<() => void> = [];

  private readonly motionBlurFilter = new BlurFilter({
    strengthX: 0,
    strengthY: 0,
    quality: 4,
    kernelSize: 7,
    padding: 24,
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
    this.colWidth = Math.round(colWidth);
    this.rowHeight = Math.round(rowHeight);
    this.gridHeight = this.rowHeight * 3;
    this.centerX = Math.round(this.colWidth * 0.5);
    this.halfRowY = Math.round(this.rowHeight * 0.5);
    this.onColumnLanded = onColumnLanded;

    this.container.position.set(Math.round(x), Math.round(y));

    // Strict per-column overflow:hidden clipping mask along exact top/bottom/side grid bounds
    this.colMask.rect(0, 0, this.colWidth, this.gridHeight).fill(0xffffff);
    this.container.addChild(this.colMask);

    this.clipContainer.mask = this.colMask;
    this.container.addChild(this.clipContainer);
    this.clipContainer.addChild(this.stripContainer);

    // 5 vertical slots:
    // 0..2: visible rows 0..2
    // 3: bottom exit/anticipation buffer (y = 3.5 * rowHeight)
    // 4: top incoming buffer (y = -0.5 * rowHeight)
    for (let slotIdx = 0; slotIdx < 5; slotIdx++) {
      const sym: SymbolId =
        slotIdx < 3 ? initialSymbols[slotIdx] : pickSpinStripSymbol(null);
      const cell = createSymbolNode(sym, textures, this.colWidth, this.rowHeight);
      const logicalRow = slotIdx === 4 ? -1 : slotIdx;
      cell.position.set(this.centerX, this.cellCenterY(logicalRow));
      cell.visible = slotIdx < 3;
      this.stripContainer.addChild(cell);
      this.cellNodes.push(cell);
    }
  }

  private cellCenterY(logicalRow: number): number {
    return logicalRow * this.rowHeight + this.halfRowY;
  }

  public isActive(): boolean {
    return this.phase !== 'IDLE';
  }

  public waitUntilSettled(): Promise<void> {
    if (this.phase === 'IDLE') return Promise.resolve();
    return new Promise((resolve) => {
      this.settleWaiters.push(resolve);
    });
  }

  private resolveSettleWaiters(): void {
    if (this.settleWaiters.length === 0) return;
    const waiters = this.settleWaiters.splice(0, this.settleWaiters.length);
    for (const done of waiters) done();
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
    if (this.phase === 'IDLE') {
      this.cellNodes[3].visible = false;
      this.cellNodes[4].visible = false;
    } else {
      this.cellNodes[3].visible = this.offsetY < -0.25 && !this.lockedRows[2];
      this.cellNodes[4].visible = this.offsetY > 0.25 && !this.lockedRows[0];
    }
  }

  private clearMotionBlur(): void {
    this.motionBlurFilter.strengthX = 0;
    this.motionBlurFilter.strengthY = 0;
    if (this.stripContainer.filters) {
      this.stripContainer.filters = null;
    }
  }

  private applyOrganicBlur(speedPxPerFrame: number): number {
    const speedRatio = Math.min(
      1,
      Math.max(0, speedPxPerFrame / Math.max(1, REEL_PHYSICS.maxSpeedTurbo))
    );
    const stretchAmt =
      1 + (REEL_PHYSICS.maxStretchY - 1) * Math.pow(speedRatio, 1.35);

    if (speedRatio > 0.08) {
      const norm = (speedRatio - 0.08) / 0.92;
      const smooth = norm * norm * (3 - 2 * norm);
      const blurY = smooth * 7.2;
      // Subtle horizontal bleed prevents separable Gaussian scanline banding
      const blurX = blurY * 0.08;
      this.motionBlurFilter.strengthX = blurX;
      this.motionBlurFilter.strengthY = blurY;
      if (!this.stripContainer.filters) {
        this.stripContainer.filters = [this.motionBlurFilter];
      }
    } else {
      this.clearMotionBlur();
    }

    return stretchAmt;
  }

  public startSpin(options: {
    turbo: boolean;
    suspense?: boolean;
    skipAnticipation?: boolean;
    respinTargetSymbol?: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'> | null;
  }): void {
    this.resolveSettleWaiters();
    this.pendingSymbols = null;
    this.stopQueue = [];
    this.decelWrapsRemaining = 0;
    this.phaseElapsedMs = 0;
    this.spinTimeMs = 0;
    this.offsetY = 0;
    this.isTurboSpin = options.turbo;
    this.respinTargetSymbol = options.respinTargetSymbol ?? null;

    if (options.turbo) {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedTurbo;
    } else if (options.suspense) {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedSuspense;
    } else {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedNormal;
    }

    // Subtle per-column start stagger so columns peel into spin organically
    this.startDelayMs = options.skipAnticipation
      ? this.colIndex * (options.turbo ? 6 : 16)
      : this.colIndex * (options.turbo ? 8 : 22);

    if (options.skipAnticipation) {
      this.phase = 'ACCELERATING';
      this.currentSpeed = this.targetMaxSpeed * 0.35;
    } else {
      this.phase = 'ANTICIPATION';
      this.currentSpeed = 0;
    }

    this.clearMotionBlur();
    this.clearDimming();
    this.syncRowVisibility();
  }

  public setSuspenseBoost(enabled: boolean, turbo: boolean): void {
    this.isTurboSpin = turbo;
    if (turbo) {
      this.targetMaxSpeed = REEL_PHYSICS.maxSpeedTurbo;
    } else {
      this.targetMaxSpeed = enabled
        ? REEL_PHYSICS.maxSpeedSuspense
        : REEL_PHYSICS.maxSpeedNormal;
    }
  }

  public stopWithSymbols(symbols: [SymbolId, SymbolId, SymbolId]): void {
    if (this.phase === 'DECELERATING' || this.phase === 'SETTLING') {
      this.pendingSymbols = symbols;
      return;
    }
    if (this.phase === 'IDLE') {
      this.haltImmediate(symbols);
      this.onColumnLanded(this.colIndex);
      return;
    }

    this.pendingSymbols = symbols;
    const colFactor = COLUMN_SPEED_FACTORS[this.colIndex] ?? 1.0;
    const minEntryFrameSpeed = this.targetMaxSpeed * colFactor * 0.82;
    const entrySpeedPxPerFrame = Math.max(this.currentSpeed, minEntryFrameSpeed);
    const entrySpeedPxPerMs = entrySpeedPxPerFrame / 16.6667;

    // Ensure offsetY starts cleanly >= 0 when entering downward deceleration
    if (this.offsetY < 0) {
      this.offsetY = 0;
    }

    // 4 wraps feed [target2, target1, target0, topFiller] smoothly into rows [0, 1, 2]
    this.stopQueue = [
      symbols[2],
      symbols[1],
      symbols[0],
      pickSpinStripSymbol(this.respinTargetSymbol),
    ];
    this.decelWrapsRemaining = 4;
    this.overshootPx = this.isTurboSpin
      ? Math.max(4, Math.round(REEL_PHYSICS.overshootBouncePx * 0.625))
      : REEL_PHYSICS.overshootBouncePx;

    const distToExactRest = 4 * this.rowHeight - this.offsetY;
    this.decelTotalTravel = distToExactRest + this.overshootPx;
    this.decelTraveled = 0;
    this.decelElapsedMs = 0;

    // Derive duration from entry velocity & curve power (1.9) so transition is C1-continuous
    const brakingPower = 1.9;
    const naturalDuration = (brakingPower * this.decelTotalTravel) / entrySpeedPxPerMs;
    const minMs = this.isTurboSpin ? 135 : 220;
    const maxMs = this.isTurboSpin ? 245 : 430;
    this.decelDurationMs = Math.max(minMs, Math.min(maxMs, naturalDuration));

    this.phase = 'DECELERATING';
    this.phaseElapsedMs = 0;
    this.syncRowVisibility();
  }

  public haltImmediate(symbols?: [SymbolId, SymbolId, SymbolId]): void {
    this.phase = 'IDLE';
    this.phaseElapsedMs = 0;
    this.spinTimeMs = 0;
    this.startDelayMs = 0;
    this.offsetY = 0;
    this.currentSpeed = 0;
    this.stopQueue = [];
    this.decelWrapsRemaining = 0;
    this.clearMotionBlur();

    if (symbols) {
      this.applySymbolsImmediate(symbols);
    }
    this.snapCellsToExactRest();
    this.syncRowVisibility();
    this.resolveSettleWaiters();
  }

  private snapCellsToExactRest(): void {
    for (let r = 0; r < 3; r++) {
      this.cellNodes[r].scale.set(1, 1);
      this.cellNodes[r].position.set(this.centerX, this.cellCenterY(r));
    }
    this.cellNodes[3].scale.set(1, 1);
    this.cellNodes[3].position.set(this.centerX, this.cellCenterY(3));
    this.cellNodes[4].scale.set(1, 1);
    this.cellNodes[4].position.set(this.centerX, this.cellCenterY(-1));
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
      this.cellNodes[row].position.set(this.centerX, this.cellCenterY(row));
    }
    this.replaceNodeSymbol(this.cellNodes[3], pickSpinStripSymbol(this.respinTargetSymbol));
    this.cellNodes[3].position.set(this.centerX, this.cellCenterY(3));
    this.replaceNodeSymbol(this.cellNodes[4], pickSpinStripSymbol(this.respinTargetSymbol));
    this.cellNodes[4].position.set(this.centerX, this.cellCenterY(-1));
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

  private shiftStripDown(nextTopSymbol: SymbolId): void {
    // Recycle bottom buffer container back to top incoming buffer without rebuilding visible nodes
    const recycled = this.cellNodes[3];
    this.cellNodes[3] = this.cellNodes[2];
    this.cellNodes[2] = this.cellNodes[1];
    this.cellNodes[1] = this.cellNodes[0];
    this.cellNodes[0] = this.cellNodes[4];
    this.cellNodes[4] = recycled;
    this.replaceNodeSymbol(recycled, nextTopSymbol);
  }

  private positionStripCells(stretchY: number): void {
    const invSqrt = stretchY > 1.001 ? 1 / Math.sqrt(stretchY) : 1;
    const scaleY = stretchY > 1.001 ? stretchY : 1;

    for (let row = 0; row < 3; row++) {
      const node = this.cellNodes[row];
      node.position.set(this.centerX, this.cellCenterY(row) + this.offsetY);
      node.scale.set(invSqrt, scaleY);
      node.visible = !this.lockedRows[row];
    }

    const botNode = this.cellNodes[3];
    botNode.position.set(this.centerX, this.cellCenterY(3) + this.offsetY);
    botNode.scale.set(invSqrt, scaleY);
    botNode.visible = this.offsetY < -0.25 && !this.lockedRows[2];

    const topNode = this.cellNodes[4];
    topNode.position.set(this.centerX, this.cellCenterY(-1) + this.offsetY);
    topNode.scale.set(invSqrt, scaleY);
    topNode.visible = this.offsetY > 0.25 && !this.lockedRows[0];
  }

  public update(deltaMS: number): void {
    if (this.phase === 'IDLE') return;

    if (this.startDelayMs > 0) {
      this.startDelayMs = Math.max(0, this.startDelayMs - deltaMS);
      if (this.startDelayMs > 0) return;
    }

    const frameFactor = Math.min(2.5, deltaMS / 16.6667);
    this.phaseElapsedMs += deltaMS;
    this.spinTimeMs += deltaMS;

    const colFactor = COLUMN_SPEED_FACTORS[this.colIndex] ?? 1.0;
    const cruiseSpeed = this.targetMaxSpeed * colFactor;

    if (this.phase === 'ANTICIPATION') {
      const dur = this.isTurboSpin
        ? Math.max(28, Math.round(REEL_PHYSICS.anticipationMs * 0.55))
        : REEL_PHYSICS.anticipationMs;
      const progress = Math.min(1, this.phaseElapsedMs / dur);
      // Crisp mechanical upward recoil before launching downward
      this.offsetY = Math.sin(progress * Math.PI * 0.5) * REEL_PHYSICS.anticipationPx;
      this.positionStripCells(1);

      if (progress >= 1) {
        this.phase = 'ACCELERATING';
        this.phaseElapsedMs = 0;
        this.currentSpeed = cruiseSpeed * 0.18;
      }
      return;
    }

    if (this.phase === 'ACCELERATING') {
      const accelDur = this.isTurboSpin ? 55 : 115;
      const t = Math.min(1, this.phaseElapsedMs / accelDur);
      const eased = 1 - Math.pow(1 - t, 2.2);
      this.currentSpeed = cruiseSpeed * (0.18 + 0.82 * eased);
      this.offsetY += this.currentSpeed * frameFactor;

      while (this.offsetY >= this.rowHeight) {
        this.offsetY -= this.rowHeight;
        this.shiftStripDown(pickSpinStripSymbol(this.respinTargetSymbol));
      }

      const stretch = this.applyOrganicBlur(this.currentSpeed);
      this.positionStripCells(stretch);

      if (t >= 1) {
        this.phase = 'SPINNING';
        this.phaseElapsedMs = 0;
        this.currentSpeed = cruiseSpeed;
      }
      return;
    }

    if (this.phase === 'SPINNING') {
      // Smoothly converge to target cruise speed (supports dynamic suspense boost)
      this.currentSpeed += (cruiseSpeed - this.currentSpeed) * Math.min(1, 0.2 * frameFactor);
      // Subtle per-column phase modulation so columns feel organic rather than robotic
      const phaseMod =
        1 + 0.018 * Math.sin(this.spinTimeMs * 0.0085 + this.colIndex * 2.0944);
      const effectiveSpeed = this.currentSpeed * phaseMod;
      this.offsetY += effectiveSpeed * frameFactor;

      while (this.offsetY >= this.rowHeight) {
        this.offsetY -= this.rowHeight;
        this.shiftStripDown(pickSpinStripSymbol(this.respinTargetSymbol));
      }

      const stretch = this.applyOrganicBlur(effectiveSpeed);
      this.positionStripCells(stretch);
      return;
    }

    if (this.phase === 'DECELERATING') {
      this.decelElapsedMs = Math.min(this.decelDurationMs, this.decelElapsedMs + deltaMS);
      const t = this.decelElapsedMs / Math.max(1, this.decelDurationMs);
      const curve = 1 - Math.pow(1 - t, 1.9);
      const targetTraveled = this.decelTotalTravel * curve;
      const stepPx = Math.max(0, targetTraveled - this.decelTraveled);
      this.decelTraveled = targetTraveled;

      this.currentSpeed = deltaMS > 0 ? (stepPx / deltaMS) * 16.6667 : 0;
      this.offsetY += stepPx;

      while (this.decelWrapsRemaining > 0 && this.offsetY >= this.rowHeight) {
        this.offsetY -= this.rowHeight;
        this.decelWrapsRemaining--;
        const nextSym =
          this.stopQueue.shift() ?? pickSpinStripSymbol(this.respinTargetSymbol);
        this.shiftStripDown(nextSym);
      }

      const stretch = this.applyOrganicBlur(this.currentSpeed);
      this.positionStripCells(stretch);

      if (t >= 1) {
        // Safety flush if floating-point epsilon left a wrap pending
        while (this.decelWrapsRemaining > 0) {
          this.offsetY -= this.rowHeight;
          this.decelWrapsRemaining--;
          const nextSym =
            this.stopQueue.shift() ?? pickSpinStripSymbol(this.respinTargetSymbol);
          this.shiftStripDown(nextSym);
        }
        if (this.pendingSymbols) {
          for (let r = 0; r < 3; r++) {
            this.replaceNodeSymbol(this.cellNodes[r], this.pendingSymbols[r]);
          }
        }
        this.currentSpeed = 0;
        this.clearMotionBlur();
        this.settleStartOffsetY = Math.max(0, this.offsetY);
        this.settleDurationMs = this.isTurboSpin ? 75 : 135;
        this.phase = 'SETTLING';
        this.phaseElapsedMs = 0;
        this.positionStripCells(1);
        this.onColumnLanded(this.colIndex);
      }
      return;
    }

    if (this.phase === 'SETTLING') {
      const u = Math.min(1, this.phaseElapsedMs / Math.max(1, this.settleDurationMs));
      // Firm brake snap from slight downward overshoot back to exact 0
      const easeBack = 1 - Math.pow(1 - u, 2.5);
      this.offsetY = this.settleStartOffsetY * (1 - easeBack);
      this.positionStripCells(1);

      if (u >= 1) {
        this.phase = 'IDLE';
        this.offsetY = 0;
        this.currentSpeed = 0;
        if (this.pendingSymbols) {
          this.applySymbolsImmediate(this.pendingSymbols);
        }
        this.snapCellsToExactRest();
        this.syncRowVisibility();
        this.resolveSettleWaiters();
      }
    }
  }
}
