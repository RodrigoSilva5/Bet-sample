import {
  Application,
  Circle,
  Container,
  FillGradient,
  Graphics,
  Sprite,
  Text,
  Texture,
} from 'pixi.js';
import { processGameAssetTexture } from './AssetProcessor';
import {
  ASSET_URLS,
  BET_LEVELS_CENTS,
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  formatBrlCurrency,
  PAYLINE_COLORS,
  PAYLINES,
  REEL_PHYSICS,
  SYMBOL_DEFS,
} from './config';
import { LayerManager, LayerZ } from './LayerManager';
import { createSymbolNode, ReelColumn } from './ReelColumn';
import {
  getWinTier,
  getWinTierLabel,
  shouldTriggerRespinSuspense,
  shouldTriggerSuspense,
} from './SlotMath';
import { SoundEngine } from './SoundEngine';
import { TigerSkeletonRig } from './TigerSkeletonRig';
import {
  FortuneTigerEngineOptions,
  Matrix3x3,
  MysteryRevealInfo,
  SlotEngineState,
  SpinApiResponse,
  SymbolId,
  WinningLineInfo,
  WinTier,
} from './types';

interface EmberParticle {
  gfx: Graphics;
  speedY: number;
  driftX: number;
  phase: number;
}

interface SparkParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  lifeMs: number;
  maxLifeMs: number;
}

interface CoinParticle {
  gfx: Graphics;
  vx: number;
  vy: number;
  rotSpeed: number;
  phase: number;
}

interface CoinBurstFx {
  sprite: Sprite;
  lifeMs: number;
  maxLifeMs: number;
  baseScale: number;
}

interface RollupState {
  active: boolean;
  elapsedMs: number;
  durationMs: number;
  targetCents: number;
  currentCents: number;
  betCents: number;
  isFullScreenWin: boolean;
  lastTickSoundMs: number;
  currentTier: WinTier;
  coinSpawnAccumMs: number;
  doneResolver: (() => void) | null;
}

export class FortuneTigerEngine {
  private readonly host: HTMLElement;
  private readonly options: FortuneTigerEngineOptions;
  private app: Application | null = null;
  private textures: Record<string, Texture> = {};
  private frameInnerRect = { x: 0.145, y: 0.255, w: 0.71, h: 0.62 };
  private sound: SoundEngine;

  private rootContainer = new Container();
  private viewportBgContainer = new Container();
  private viewportBgGfx = new Graphics();
  private viewportEmbers: EmberParticle[] = [];
  private viewportW = DESIGN_WIDTH;
  private viewportH = DESIGN_HEIGHT;
  private sceneContainer = new Container();
  private layers!: LayerManager;

  // Background & ambient particles
  private embers: EmberParticle[] = [];
  private sparks: SparkParticle[] = [];
  private coins: CoinParticle[] = [];
  private coinBursts: CoinBurstFx[] = [];

  // Mascot & Pagoda
  private tigerRig: TigerSkeletonRig | null = null;

  // Reels & Grid
  private reelColumns: ReelColumn[] = [];
  private winCellHalosLayer = new Container();
  private winCellHaloSprites: Sprite[] = [];
  private suspenseFrameGfx = new Graphics();
  private suspenseActive = false;
  private suspenseTimerId: number | null = null;
  private suspensePulseStep = 0;

  // Tigre da Sorte sticky feature visuals
  private stickySpritesLayer = new Container();
  private stickyFramesGfx = new Graphics();
  private featureEmblemContainer = new Container();
  private featureSymbolIconContainer = new Container();
  private featureTitleText!: Text;

  // Payline animation state
  private paylinesGfx = new Graphics();
  private activeWinningLines: WinningLineInfo[] = [];
  private winningCellCoords = new Set<string>();
  private paylineAnimTime = 0;

  // Centered inline grid win callout (for standard/LDW wins like original)
  private gridWinCalloutContainer = new Container();
  private gridWinCalloutLabel!: Text;
  private gridWinCalloutValue!: Text;

  // HUD controls & readouts
  private marqueeText!: Text;
  private balanceText!: Text;
  private betText!: Text;
  private winText!: Text;
  private spinBtnContainer = new Container();
  private spinSwirlContainer = new Container();
  private spinSwirlGfx = new Graphics();
  private spinSwirlAngle = 0;
  private minusBtnContainer!: Container;
  private plusBtnContainer!: Container;
  private turboBtnContainer!: Container;
  private turboRingGfx = new Graphics();
  private autoBtnContainer!: Container;
  private autoRingGfx = new Graphics();
  private soundHudContainer = new Container();
  private soundHudIconGfx = new Graphics();
  private modalSoundBtnBg = new Graphics();
  private modalSoundBtnLabel!: Text;

  // Win overlay & rollup state
  private winOverlayContainer = new Container();
  private overlayHaloSprite: Sprite | null = null;
  private winTierText!: Text;
  private winAmountText!: Text;
  private winSubHintText!: Text;
  private rollup: RollupState = {
    active: false,
    elapsedMs: 0,
    durationMs: 0,
    targetCents: 0,
    currentCents: 0,
    betCents: 1000,
    isFullScreenWin: false,
    lastTickSoundMs: 0,
    currentTier: 'NONE',
    coinSpawnAccumMs: 0,
    doneResolver: null,
  };

  // Modal
  private paytableModalContainer = new Container();

  // State & lifecycle
  private resizeObserver: ResizeObserver | null = null;
  private timers = new Set<number>();
  private initializing = false;
  private initialized = false;
  private destroyed = false;

  private balanceCents: number;
  private betIndex: number;
  private turboMode = false;
  private autoMode = false;
  private engineState: SlotEngineState = 'IDLE';
  private isSpinning = false;
  private paytableOpen = false;
  private elapsedTime = 0;
  private shakeIntensity = 0;
  private baseSceneX = 0;
  private baseSceneY = 0;

  // 9:16 Stage Grid Geometry (updated dynamically from processed gridFrame opening)
  private gridCenterX = 270;
  private gridCenterY = 452;
  private gridWinW = 368;
  private gridWinH = 294;
  private reelCenterX = 270;
  private reelCenterY = 468;
  private colWidth = 368 / 3;
  private rowHeight = 294 / 3;

  constructor(host: HTMLElement, options: FortuneTigerEngineOptions = {}) {
    this.host = host;
    this.options = options;
    this.balanceCents = Math.max(0, Math.round(options.initialBalanceCents ?? 0));
    this.sound = new SoundEngine(options.soundEnabled);

    const requestedBet = options.initialBetCents ?? 1000;
    const foundIdx = BET_LEVELS_CENTS.indexOf(requestedBet);
    this.betIndex = foundIdx >= 0 ? foundIdx : 2;
  }

  public async init(): Promise<void> {
    if (this.destroyed || this.initialized || this.initializing) return;
    this.initializing = true;

    const app = new Application();
    try {
      const rect = this.host.getBoundingClientRect();
      const initW = Math.max(300, Math.round(rect.width) || DESIGN_WIDTH);
      const initH = Math.max(420, Math.round(rect.height) || DESIGN_HEIGHT);

      await app.init({
        width: initW,
        height: initH,
        backgroundColor: 0x160205,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        preference: 'webgl',
      });

      if (this.destroyed) {
        app.destroy({ removeView: true }, { children: true });
        return;
      }

      this.app = app;
      app.canvas.style.display = 'block';
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      app.canvas.style.touchAction = 'manipulation';
      this.host.innerHTML = '';
      this.host.appendChild(app.canvas);

      // Load and cleanly alpha-cutout all 13 JPG assets into GPU textures
      const assetTasks: Array<{
        key: keyof typeof ASSET_URLS;
        mode: Parameters<typeof processGameAssetTexture>[1];
      }> = [
        { key: 'wild', mode: 'symbolStrictOuter' },
        { key: 'ingot', mode: 'symbol' },
        { key: 'ruyi', mode: 'symbol' },
        { key: 'pouch', mode: 'symbol' },
        { key: 'envelope', mode: 'symbol' },
        { key: 'firecracker', mode: 'symbol' },
        { key: 'orange', mode: 'symbol' },
        { key: 'mysteryCard', mode: 'symbolStrictOuter' },
        { key: 'tigerMascot', mode: 'tigerMascot' },
        { key: 'pagodaStage', mode: 'pagodaArch' },
        { key: 'gridFrame', mode: 'gridFrame' },
        { key: 'winHalo', mode: 'winHalo' },
        { key: 'coinBurst', mode: 'coinBurst' },
      ];

      const loaded = await Promise.all(
        assetTasks.map(async ({ key, mode }) => {
          const res = await processGameAssetTexture(ASSET_URLS[key], mode);
          return { key, res };
        })
      );

      if (this.destroyed) {
        for (const item of loaded) item.res.texture.destroy(true);
        app.destroy({ removeView: true }, { children: true });
        this.app = null;
        return;
      }

      for (const { key, res } of loaded) {
        this.textures[key] = res.texture;
        if (key === 'gridFrame' && res.innerRect) {
          this.frameInnerRect = res.innerRect;
        }
      }

      app.stage.addChild(this.rootContainer);
      this.viewportBgContainer.addChild(this.viewportBgGfx);
      this.rootContainer.addChild(this.viewportBgContainer);
      this.rootContainer.addChild(this.sceneContainer);
      this.layers = new LayerManager(this.sceneContainer);

      this.buildViewportBackdrop();
      this.buildBackgroundLayer();
      this.buildMascotAndPagodaLayers();
      this.buildReelsAndGridLayers();
      this.buildHudLayer();
      this.buildWinOverlayLayer();
      this.buildPaytableModalLayer();

      this.resizeStage();
      this.resizeObserver = new ResizeObserver(() => this.resizeStage());
      this.resizeObserver.observe(this.host);

      window.addEventListener('keydown', this.handleKeyDown);

      app.ticker.add((ticker) => {
        this.onTick(ticker.deltaMS);
      });

      this.initialized = true;
      this.syncSoundVisuals();
      this.syncBetButtonsState();
    } catch (err) {
      try {
        app.destroy({ removeView: true }, { children: true });
      } catch {
        // Ignore cleanup errors if WebGL context never initialized
      }
      this.app = null;
      throw err;
    } finally {
      this.initializing = false;
    }
  }

  public setBalanceCents(nextBalanceCents: number): void {
    this.balanceCents = Math.max(0, Math.round(nextBalanceCents));
    if (this.balanceText && !this.destroyed) {
      this.balanceText.text = formatBrlCurrency(this.balanceCents);
    }
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted, true);
    this.syncSoundVisuals();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.autoMode = false;

    this.stopSuspenseTimer();
    this.resolveRollupEarly();

    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers.clear();

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown);
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.tigerRig) {
      this.tigerRig.destroy();
      this.tigerRig = null;
    }

    for (const tex of Object.values(this.textures)) {
      try {
        tex.destroy(true);
      } catch {
        // Ignore already destroyed textures
      }
    }
    this.textures = {};

    this.sound.destroy();
    this.layers?.destroy();
    this.embers = [];
    this.viewportEmbers = [];
    this.sparks = [];
    this.coins = [];
    this.coinBursts = [];
    this.winCellHaloSprites = [];
    this.reelColumns = [];

    if (this.app) {
      this.app.destroy({ removeView: true }, { children: true });
      this.app = null;
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.destroyed) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.code === 'Escape' && this.paytableOpen) {
      e.preventDefault();
      this.togglePaytable(false);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (this.rollup.active) {
        this.skipRollup();
      } else if (!this.paytableOpen && !this.isSpinning) {
        this.handleSpinPress();
      }
    }
  };

  private scheduleTimer(fn: () => void, delayMs: number): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.destroyed) fn();
    }, delayMs);
    this.timers.add(id);
    return id;
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.scheduleTimer(resolve, ms);
    });
  }

  private resizeStage(): void {
    if (!this.app || this.destroyed) return;
    const rect = this.host.getBoundingClientRect();
    const w = Math.max(300, Math.floor(rect.width));
    const h = Math.max(320, Math.floor(rect.height));

    this.viewportW = w;
    this.viewportH = h;
    this.app.renderer.resize(w, h);
    this.drawViewportBackdrop(w, h);

    // Preserve exact 9:16 proportions centered inside the host
    const scale = Math.min(w / DESIGN_WIDTH, h / DESIGN_HEIGHT);
    this.sceneContainer.scale.set(scale);
    this.baseSceneX = (w - DESIGN_WIDTH * scale) * 0.5;
    this.baseSceneY = (h - DESIGN_HEIGHT * scale) * 0.5;
    this.sceneContainer.position.set(this.baseSceneX, this.baseSceneY);
  }

  private buildViewportBackdrop(): void {
    for (let i = 0; i < 16; i++) {
      const ember = new Graphics();
      const radius = 1.5 + (i % 3) * 1.0;
      ember
        .circle(0, 0, radius)
        .fill({ color: i % 2 === 0 ? 0xffd55a : 0xfb923c, alpha: 0.4 });
      ember.position.set(((i * 97) % 1200) + 20, (i * 73) % 800);
      this.viewportBgContainer.addChild(ember);
      this.viewportEmbers.push({
        gfx: ember,
        speedY: 0.015 + (i % 4) * 0.007,
        driftX: ((i % 3) - 1) * 0.01 + 0.005,
        phase: i * 0.85,
      });
    }
  }

  private drawViewportBackdrop(w: number, h: number): void {
    const g = this.viewportBgGfx;
    g.clear();
    g.rect(0, 0, w, h).fill(0x220206);

    const cx = w * 0.5;
    const cy = h * 0.36;
    const maxR = Math.max(w, h) * 0.72;

    g.circle(cx, cy, maxR).fill({ color: 0x56050d, alpha: 0.52 });
    g.circle(cx, h * 0.25, Math.min(w, h) * 0.52).fill({ color: 0x990c18, alpha: 0.4 });
    g.circle(cx, h * 0.16, Math.min(w, h) * 0.32).fill({ color: 0xc81e2b, alpha: 0.24 });

    for (let i = 0; i < this.viewportEmbers.length; i++) {
      const ember = this.viewportEmbers[i];
      if (ember.gfx.x > w || ember.gfx.y > h) {
        ember.gfx.position.set((i * 97) % Math.max(1, w), (i * 73) % Math.max(1, h));
      }
    }
  }

  private buildBackgroundLayer(): void {
    const bgLayer = this.layers.getLayer(LayerZ.BACKGROUND);

    // 1. Deep ruby-red radial temple background
    const rubyGrad = new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.22 },
      innerRadius: 0.04,
      outerCenter: { x: 0.5, y: 0.35 },
      outerRadius: 0.88,
      colorStops: [
        { offset: 0, color: 0xdc2626 },
        { offset: 0.34, color: 0x8b0a15 },
        { offset: 0.72, color: 0x52040b },
        { offset: 1, color: 0x290205 },
      ],
    });
    const bgRect = new Graphics();
    bgRect.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill(rubyGrad);
    bgLayer.addChild(bgRect);

    // 2. Subtle ornamental sunburst rays & temple lattice rings behind mascot
    const ornamentGfx = new Graphics();
    const rayCx = DESIGN_WIDTH * 0.5;
    const rayCy = 152;
    const numRays = 18;
    for (let i = 0; i < numRays; i++) {
      const a1 = (i / numRays) * Math.PI * 2;
      const a2 = a1 + (Math.PI / numRays) * 0.55;
      const rOuter = 360;
      ornamentGfx
        .moveTo(rayCx, rayCy)
        .lineTo(rayCx + Math.cos(a1) * rOuter, rayCy + Math.sin(a1) * rOuter)
        .lineTo(rayCx + Math.cos(a2) * rOuter, rayCy + Math.sin(a2) * rOuter)
        .closePath()
        .fill({ color: 0xfbbf24, alpha: 0.055 });
    }
    // Delicate concentric temple medallions
    ornamentGfx
      .circle(rayCx, rayCy, 148)
      .stroke({ width: 1.5, color: 0xfde68a, alpha: 0.14 })
      .circle(rayCx, rayCy, 182)
      .stroke({ width: 1, color: 0xfbbf24, alpha: 0.1 });
    bgLayer.addChild(ornamentGfx);

    // 3. Emerald temple roof & cherry blossoms integrated cleanly at top
    const pagodaTex = this.textures.pagodaStage;
    if (pagodaTex) {
      const pagoda = new Sprite(pagodaTex);
      pagoda.anchor.set(0.5, 0);
      const targetPagodaW = DESIGN_WIDTH + 34;
      const pScale = targetPagodaW / Math.max(1, pagodaTex.width);
      pagoda.scale.set(pScale);
      pagoda.position.set(DESIGN_WIDTH * 0.5, -4);
      bgLayer.addChild(pagoda);
    }

    // 4. Warm crimson lower mist to blend pagoda pillars softly into 3x3 frame
    const mistGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(92, 5, 13, 0)' },
        { offset: 1, color: 'rgba(66, 3, 9, 0.92)' },
      ],
    });
    const mist = new Graphics();
    mist.rect(0, 195, DESIGN_WIDTH, 110).fill(mistGrad);
    bgLayer.addChild(mist);

    // 5. 20 floating golden embers
    for (let i = 0; i < 20; i++) {
      const ember = new Graphics();
      const radius = 1.4 + (i % 3) * 0.9;
      ember
        .circle(0, 0, radius)
        .fill({ color: i % 2 === 0 ? 0xffd55a : 0xfb923c, alpha: 0.62 });
      ember.position.set((i * 53) % DESIGN_WIDTH, (i * 87) % DESIGN_HEIGHT);
      bgLayer.addChild(ember);
      this.embers.push({
        gfx: ember,
        speedY: 0.02 + (i % 5) * 0.009,
        driftX: ((i % 3) - 1) * 0.012 + 0.006,
        phase: i * 0.68,
      });
    }
  }

  private buildMascotAndPagodaLayers(): void {
    const mascotLayer = this.layers.getLayer(LayerZ.MASCOT);
    const tigerTex = this.textures.tigerMascot;
    const desiredTigerHeight = 236;
    const tigerScale = tigerTex
      ? desiredTigerHeight / Math.max(1, tigerTex.height)
      : 0.52;

    // Prominent, crisp, high-contrast tiger centered right above the temple frame
    this.tigerRig = new TigerSkeletonRig(tigerTex, 270, 148, tigerScale);
    mascotLayer.addChild(this.tigerRig);
  }

  private buildReelsAndGridLayers(): void {
    const reelsLayer = this.layers.getLayer(LayerZ.REELS);
    const maskLayer = this.layers.getLayer(LayerZ.REEL_MASK);
    const gridLayer = this.layers.getLayer(LayerZ.GRID_FRAME);
    const paylinesLayer = this.layers.getLayer(LayerZ.PAYLINES);

    // Compute exact grid frame scaling & inner window coordinates
    const frameTex = this.textures.gridFrame;
    const targetFrameW = 516;
    const rawW = Math.max(1, frameTex?.width || 650);
    const rawH = Math.max(1, frameTex?.height || 680);
    const frameScaleX = targetFrameW / rawW;
    const naturalH = rawH * frameScaleX;
    const maxFrameH = 446;
    const frameScaleY = naturalH > maxFrameH ? maxFrameH / rawH : frameScaleX;
    const actualFrameW = rawW * frameScaleX;
    const actualFrameH = rawH * frameScaleY;

    this.gridCenterX = DESIGN_WIDTH * 0.5;
    this.gridCenterY = 452;

    const frameTopX = this.gridCenterX - actualFrameW * 0.5;
    const frameTopY = this.gridCenterY - actualFrameH * 0.5;

    // Expand reel window 3px under frame inner bevel so no hairline gap ever shows
    const bleed = 3;
    const startX = frameTopX + this.frameInnerRect.x * actualFrameW - bleed;
    const startY = frameTopY + this.frameInnerRect.y * actualFrameH - bleed;
    this.gridWinW = this.frameInnerRect.w * actualFrameW + bleed * 2;
    this.gridWinH = this.frameInnerRect.h * actualFrameH + bleed * 2;
    this.reelCenterX = startX + this.gridWinW * 0.5;
    this.reelCenterY = startY + this.gridWinH * 0.5;
    this.colWidth = this.gridWinW / 3;
    this.rowHeight = this.gridWinH / 3;

    // 1. Bright cream / soft warm gold reel background gradient (matches original PG Soft)
    const reelCreamGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xe6bc68 },
        { offset: 0.14, color: 0xfdf0c6 },
        { offset: 0.5, color: 0xfff9e2 },
        { offset: 0.86, color: 0xf9e5a6 },
        { offset: 1, color: 0xddb058 },
      ],
    });
    const wellBg = new Graphics();
    wellBg
      .roundRect(startX - 2, startY - 2, this.gridWinW + 4, this.gridWinH + 4, 8)
      .fill(reelCreamGrad);
    reelsLayer.addChild(wellBg);

    // Subtle per-column radial sheen + thin shiny gold vertical dividers
    const dividersGfx = new Graphics();
    for (let divIdx = 1; divIdx <= 2; divIdx++) {
      const dx = startX + divIdx * this.colWidth;
      // Soft dark-gold groove shadow
      dividersGfx
        .moveTo(dx, startY)
        .lineTo(dx, startY + this.gridWinH)
        .stroke({ width: 3.5, color: 0x92400e, alpha: 0.22 });
      // Metallic gold core
      dividersGfx
        .moveTo(dx, startY)
        .lineTo(dx, startY + this.gridWinH)
        .stroke({ width: 2, color: 0xeab308, alpha: 0.9 });
      // Bright highlight hairline
      dividersGfx
        .moveTo(dx - 0.5, startY)
        .lineTo(dx - 0.5, startY + this.gridWinH)
        .stroke({ width: 0.9, color: 0xfef9c3, alpha: 0.95 });
    }
    reelsLayer.addChild(dividersGfx);

    // 2. Mask placed cleanly in LayerZ.REEL_MASK
    const reelMask = new Graphics();
    reelMask.roundRect(startX, startY, this.gridWinW, this.gridWinH, 6).fill(0xffffff);
    maskLayer.addChild(reelMask);

    const maskedReelsContainer = new Container();
    maskedReelsContainer.mask = reelMask;
    reelsLayer.addChild(maskedReelsContainer);

    // Win radial halo layer BEHIND the symbols inside the clipped 3x3 reel box
    maskedReelsContainer.addChild(this.winCellHalosLayer);

    const initialMatrix: Matrix3x3 = [
      ['FIRECRACKER', 'INGOT', 'ENVELOPE'],
      ['FIRECRACKER', 'POUCH', 'RUYI'],
      ['ORANGE', 'ORANGE', 'ORANGE'],
    ];

    for (let col = 0; col < 3; col++) {
      const reelCol = new ReelColumn(
        col,
        initialMatrix[col],
        this.textures,
        this.colWidth,
        this.rowHeight,
        startX + col * this.colWidth,
        startY,
        (colIdx) => this.handleColumnLanded(colIdx)
      );
      maskedReelsContainer.addChild(reelCol.container);
      this.reelColumns.push(reelCol);
    }

    // 3. Soft inner edge shadows along top, bottom, left, right of the 3x3 cream window
    const innerShadowGfx = new Graphics();
    const topShadow = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(69, 26, 3, 0.42)' },
        { offset: 1, color: 'rgba(69, 26, 3, 0)' },
      ],
    });
    const botShadow = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(69, 26, 3, 0)' },
        { offset: 1, color: 'rgba(69, 26, 3, 0.38)' },
      ],
    });
    const leftShadow = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 1, y: 0 },
      colorStops: [
        { offset: 0, color: 'rgba(69, 26, 3, 0.28)' },
        { offset: 1, color: 'rgba(69, 26, 3, 0)' },
      ],
    });
    const rightShadow = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 1, y: 0 },
      colorStops: [
        { offset: 0, color: 'rgba(69, 26, 3, 0)' },
        { offset: 1, color: 'rgba(69, 26, 3, 0.28)' },
      ],
    });
    innerShadowGfx.rect(startX, startY, this.gridWinW, 18).fill(topShadow);
    innerShadowGfx.rect(startX, startY + this.gridWinH - 16, this.gridWinW, 16).fill(botShadow);
    innerShadowGfx.rect(startX, startY, 12, this.gridWinH).fill(leftShadow);
    innerShadowGfx.rect(startX + this.gridWinW - 12, startY, 12, this.gridWinH).fill(rightShadow);
    reelsLayer.addChild(innerShadowGfx);

    // 4. Ornate golden-red dragon 3x3 frame overlay
    if (frameTex) {
      const gridFrame = new Sprite(frameTex);
      gridFrame.anchor.set(0.5);
      gridFrame.position.set(this.gridCenterX, this.gridCenterY);
      gridFrame.scale.set(frameScaleX, frameScaleY);
      gridLayer.addChild(gridFrame);
    }

    // Subtle payline number badges (1, 2, 3, 4, 5) on outer pillar edges
    this.buildPaylineNumberMarkers(gridLayer, startX, startY);

    // Sticky locked cells layer & golden sticky frames
    gridLayer.addChild(this.stickySpritesLayer);
    gridLayer.addChild(this.stickyFramesGfx);

    // Pulsing amber/gold suspense frame around Column 3
    this.suspenseFrameGfx.visible = false;
    gridLayer.addChild(this.suspenseFrameGfx);

    // Floating "TIGRE DA SORTE" emblem + target symbol icon
    this.buildFeatureEmblem(gridLayer);

    // Winning payline beams & pulsing cell outlines
    paylinesLayer.addChild(this.paylinesGfx);

    // Centered bold gold win value over grid (for normal/LDW wins)
    this.buildGridWinCallout(paylinesLayer);
  }

  private buildPaylineNumberMarkers(
    gridLayer: Container,
    startX: number,
    startY: number
  ): void {
    const markers: Array<{ num: string; y: number; side: 'left' | 'right' | 'both' }> = [
      { num: '4', y: startY + this.rowHeight * 0.16, side: 'left' },
      { num: '2', y: startY + this.rowHeight * 0.5, side: 'both' },
      { num: '1', y: startY + this.rowHeight * 1.5, side: 'both' },
      { num: '3', y: startY + this.rowHeight * 2.5, side: 'both' },
      { num: '5', y: startY + this.rowHeight * 2.84, side: 'left' },
    ];

    for (const m of markers) {
      const sides: Array<'left' | 'right'> = m.side === 'both' ? ['left', 'right'] : [m.side];
      for (const s of sides) {
        const badgeX = s === 'left' ? startX - 18 : startX + this.gridWinW + 18;
        const badge = new Graphics();
        badge
          .circle(badgeX, m.y, 10)
          .fill(0x7f0912)
          .stroke({ width: 1.4, color: 0xfbbf24, alpha: 0.92 });
        gridLayer.addChild(badge);

        const label = new Text({
          text: m.num,
          style: {
            fontFamily: 'Plus Jakarta Sans, sans-serif',
            fontSize: 10.5,
            fontWeight: '800',
            fill: 0xfef3c7,
          },
        });
        label.anchor.set(0.5);
        label.position.set(badgeX, m.y + 0.5);
        gridLayer.addChild(label);
      }
    }
  }

  private buildGridWinCallout(paylinesLayer: Container): void {
    this.gridWinCalloutContainer.visible = false;
    this.gridWinCalloutContainer.position.set(this.reelCenterX, this.reelCenterY);

    const glowPill = new Graphics();
    glowPill
      .roundRect(-124, -44, 248, 88, 22)
      .fill({ color: 0x260406, alpha: 0.52 })
      .stroke({ width: 1.5, color: 0xfde047, alpha: 0.45 });
    this.gridWinCalloutContainer.addChild(glowPill);

    this.gridWinCalloutLabel = new Text({
      text: 'GANHO',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 16,
        fontWeight: '800',
        fill: 0xfef08a,
        stroke: { color: 0x240402, width: 4.5 },
        letterSpacing: 1.2,
      },
    });
    this.gridWinCalloutLabel.anchor.set(0.5);
    this.gridWinCalloutLabel.position.set(0, -20);
    this.gridWinCalloutContainer.addChild(this.gridWinCalloutLabel);

    this.gridWinCalloutValue = new Text({
      text: 'R$ 0,00',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 32,
        fontWeight: '800',
        fill: 0xffe066,
        stroke: { color: 0x220402, width: 6.5 },
        dropShadow: {
          color: 0x000000,
          alpha: 0.72,
          blur: 6,
          distance: 3,
        },
      },
    });
    this.gridWinCalloutValue.anchor.set(0.5);
    this.gridWinCalloutValue.position.set(0, 14);
    this.gridWinCalloutContainer.addChild(this.gridWinCalloutValue);

    paylinesLayer.addChild(this.gridWinCalloutContainer);
  }

  private buildFeatureEmblem(parentLayer: Container): void {
    this.featureEmblemContainer.visible = false;
    this.featureEmblemContainer.position.set(270, 260);

    const badge = new Graphics();
    badge
      .roundRect(-138, -23, 276, 46, 23)
      .fill({ color: 0x3b050c, alpha: 0.96 })
      .stroke({ width: 2.5, color: 0xffd55a, alpha: 0.95 });
    this.featureEmblemContainer.addChild(badge);

    this.featureSymbolIconContainer.position.set(-104, 0);
    this.featureEmblemContainer.addChild(this.featureSymbolIconContainer);

    this.featureTitleText = new Text({
      text: 'TIGRE DA SORTE',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 14.5,
        fontWeight: '800',
        fill: 0xffd55a,
        letterSpacing: 0.8,
      },
    });
    this.featureTitleText.anchor.set(0, 0.5);
    this.featureTitleText.position.set(-74, 0);
    this.featureEmblemContainer.addChild(this.featureTitleText);

    parentLayer.addChild(this.featureEmblemContainer);
  }

  private showFeatureEmblem(
    targetSymbol: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'>
  ): void {
    this.featureSymbolIconContainer.removeChildren().forEach((c) => c.destroy());
    const icon = createSymbolNode(targetSymbol, this.textures, 42, 42);
    icon.scale.set(0.85);
    this.featureSymbolIconContainer.addChild(icon);
    const symName = SYMBOL_DEFS[targetSymbol].name.split(' ')[0].toUpperCase();
    this.featureTitleText.text = `TIGRE DA SORTE · ${symName}`;
    this.featureEmblemContainer.visible = true;
  }

  private buildHudLayer(): void {
    const hudLayer = this.layers.getLayer(LayerZ.HUD);

    // 1. Lower crimson-mahogany temple HUD base panel
    const hudPanelGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x5c060e },
        { offset: 0.35, color: 0x3a0308 },
        { offset: 1, color: 0x1e0104 },
      ],
    });
    const hudBase = new Graphics();
    hudBase.rect(0, 682, DESIGN_WIDTH, DESIGN_HEIGHT - 682).fill(hudPanelGrad);
    hudLayer.addChild(hudBase);

    // 2. Ornamental Status / Message Strip seamlessly integrated under the 3x3 frame
    const bannerX = 24;
    const bannerY = 674;
    const bannerW = DESIGN_WIDTH - 48;
    const bannerH = 42;

    const bannerGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xb91c1c },
        { offset: 0.5, color: 0x8b0a14 },
        { offset: 1, color: 0x58050b },
      ],
    });
    const bannerGfx = new Graphics();
    // Outer metallic gold rim
    bannerGfx
      .roundRect(bannerX - 2, bannerY - 2, bannerW + 4, bannerH + 4, 14)
      .fill(0x92400e)
      .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.85 });
    // Inner crimson ornamental strip
    bannerGfx
      .roundRect(bannerX, bannerY, bannerW, bannerH, 12)
      .fill(bannerGrad)
      .stroke({ width: 1.8, color: 0xfbbf24, alpha: 0.95 });

    // Ornamental golden corner diamonds on left & right of banner
    for (const dx of [bannerX + 16, bannerX + bannerW - 16]) {
      const cy = bannerY + bannerH * 0.5;
      bannerGfx
        .moveTo(dx, cy - 6)
        .lineTo(dx + 6, cy)
        .lineTo(dx, cy + 6)
        .lineTo(dx - 6, cy)
        .closePath()
        .fill(0xfde047);
    }
    hudLayer.addChild(bannerGfx);

    this.marqueeText = new Text({
      text: 'GANHE ATÉ 2.500X!',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 15,
        fontWeight: '800',
        fill: 0xffe066,
        stroke: { color: 0x2a0305, width: 3.5 },
        letterSpacing: 0.7,
      },
    });
    this.marqueeText.anchor.set(0.5);
    this.marqueeText.position.set(DESIGN_WIDTH * 0.5, bannerY + bannerH * 0.5 + 0.5);
    hudLayer.addChild(this.marqueeText);

    // 3. Aligned Metric Visors: SALDO | APOSTA | GANHO
    const visorW = 160;
    const visorH = 44;
    const visorY = 734;
    const visorSpecs = [
      {
        key: 'bal' as const,
        x: 20,
        label: 'SALDO',
        defaultText: formatBrlCurrency(this.balanceCents),
        valueColor: 0xffffff,
        clickable: true,
      },
      {
        key: 'bet' as const,
        x: 190,
        label: 'APOSTA',
        defaultText: formatBrlCurrency(BET_LEVELS_CENTS[this.betIndex]),
        valueColor: 0xffffff,
        clickable: false,
      },
      {
        key: 'win' as const,
        x: 360,
        label: 'GANHO',
        defaultText: formatBrlCurrency(0),
        valueColor: 0xffd55a,
        clickable: false,
      },
    ];

    for (const spec of visorSpecs) {
      const visorGroup = new Container();
      visorGroup.position.set(spec.x, visorY);

      const box = new Graphics();
      box
        .roundRect(0, 0, visorW, visorH, 12)
        .fill({ color: 0x160204, alpha: 0.88 })
        .stroke({ width: 1.4, color: 0xd4a037, alpha: 0.85 });
      visorGroup.addChild(box);

      // Clean golden vector icon on left
      const iconGfx = new Graphics();
      this.drawVisorIcon(iconGfx, spec.key, 20, visorH * 0.5);
      visorGroup.addChild(iconGfx);

      const labelText = new Text({
        text: spec.label,
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 9.5,
          fontWeight: '700',
          fill: 0xfcd34d,
          letterSpacing: 0.8,
        },
      });
      labelText.position.set(36, 6);
      visorGroup.addChild(labelText);

      const valText = new Text({
        text: spec.defaultText,
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 13.5,
          fontWeight: '800',
          fill: spec.valueColor,
        },
      });
      valText.position.set(36, 20);
      visorGroup.addChild(valText);

      if (spec.clickable) {
        visorGroup.eventMode = 'static';
        visorGroup.cursor = 'pointer';
        visorGroup.on('pointertap', () => {
          this.sound.playClick();
          this.options.onOpenDeposit?.();
        });
      }

      hudLayer.addChild(visorGroup);
      if (spec.key === 'bal') this.balanceText = valText;
      else if (spec.key === 'bet') this.betText = valText;
      else this.winText = valText;
    }

    // 4. Symmetrical Bottom Controls Row (TURBO | - | SPIN | + | AUTO)
    const controlsY = 864;

    this.turboBtnContainer = this.buildSecondaryControlButton(
      hudLayer,
      64,
      controlsY,
      25,
      'TURBO',
      this.turboRingGfx,
      (g) => {
        // Sharp lightning bolt
        g.moveTo(2, -10)
          .lineTo(-7, 2)
          .lineTo(0, 2)
          .lineTo(-2, 10)
          .lineTo(7, -2)
          .lineTo(0, -2)
          .closePath()
          .fill(0xfde047);
      },
      () => this.toggleTurbo()
    );

    this.minusBtnContainer = this.buildSecondaryControlButton(
      hudLayer,
      152,
      controlsY,
      27,
      '',
      null,
      (g) => {
        g.roundRect(-9, -2, 18, 4, 2).fill(0xfef3c7);
      },
      () => this.changeBet(-1)
    );

    this.buildCenterSpinButton(hudLayer, 270, controlsY);

    this.plusBtnContainer = this.buildSecondaryControlButton(
      hudLayer,
      388,
      controlsY,
      27,
      '',
      null,
      (g) => {
        g.roundRect(-9, -2, 18, 4, 2).fill(0xfef3c7);
        g.roundRect(-2, -9, 4, 18, 2).fill(0xfef3c7);
      },
      () => this.changeBet(1)
    );

    this.autoBtnContainer = this.buildSecondaryControlButton(
      hudLayer,
      476,
      controlsY,
      25,
      'AUTO',
      this.autoRingGfx,
      (g) => {
        // Circular auto arrow + play triangle
        g.arc(0, 0, 9.5, -Math.PI * 0.75, Math.PI * 0.85).stroke({
          width: 2.2,
          color: 0xfef3c7,
          cap: 'round',
        });
        g.moveTo(-2, -4)
          .lineTo(5, 0)
          .lineTo(-2, 4)
          .closePath()
          .fill(0xfde047);
      },
      () => this.toggleAuto()
    );

    this.redrawModeRings();

    // 5. Compact Top-Right Utility Buttons: Paytable (?) & Sound
    this.buildTopRightUtilityButtons(hudLayer);
  }

  private drawVisorIcon(
    g: Graphics,
    key: 'bal' | 'bet' | 'win',
    cx: number,
    cy: number
  ): void {
    if (key === 'bal') {
      // Golden wallet
      g.roundRect(cx - 9, cy - 7, 18, 14, 3)
        .fill(0xfbbf24)
        .stroke({ width: 1.2, color: 0xfef08a });
      g.roundRect(cx + 1, cy - 2.5, 8, 5, 2).fill(0x78350f);
      g.circle(cx + 5, cy, 1.4).fill(0xfef08a);
    } else if (key === 'bet') {
      // Golden casino chip / coin stack
      g.circle(cx, cy, 8.5)
        .fill(0xf59e0b)
        .stroke({ width: 1.5, color: 0xfef08a });
      g.circle(cx, cy, 4.5).stroke({ width: 1.2, color: 0x78350f });
    } else {
      // Golden trophy cup
      g.moveTo(cx - 7, cy - 7)
        .lineTo(cx + 7, cy - 7)
        .lineTo(cx + 4.5, cy + 1)
        .lineTo(cx - 4.5, cy + 1)
        .closePath()
        .fill(0xfde047);
      g.rect(cx - 1.5, cy + 1, 3, 5).fill(0xf59e0b);
      g.roundRect(cx - 5, cy + 5.5, 10, 2.5, 1).fill(0xfbbf24);
    }
  }

  private buildCenterSpinButton(layer: Container, x: number, y: number): void {
    this.spinBtnContainer.position.set(x, y);
    this.spinBtnContainer.eventMode = 'static';
    this.spinBtnContainer.cursor = 'pointer';
    this.spinBtnContainer.hitArea = new Circle(0, 0, 56);

    // Outer deep shadow
    const dropShadow = new Graphics();
    dropShadow.circle(0, 5, 56).fill({ color: 0x0b0102, alpha: 0.72 });
    this.spinBtnContainer.addChild(dropShadow);

    // Double raised metallic gold bezel
    const outerGoldGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xfef08a },
        { offset: 0.45, color: 0xf59e0b },
        { offset: 1, color: 0x78350f },
      ],
    });
    const innerGoldGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 1 },
      end: { x: 0, y: 0 },
      colorStops: [
        { offset: 0, color: 0xfef08a },
        { offset: 0.5, color: 0xd97706 },
        { offset: 1, color: 0x92400e },
      ],
    });
    const bezel = new Graphics();
    bezel.circle(0, 0, 54).fill(outerGoldGrad);
    bezel.circle(0, 0, 49).fill(innerGoldGrad);
    this.spinBtnContainer.addChild(bezel);

    // Glossy radial emerald green core
    const emeraldGrad = new FillGradient({
      type: 'radial',
      center: { x: 0.42, y: 0.28 },
      innerRadius: 0.05,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.56,
      colorStops: [
        { offset: 0, color: 0x6ee7b7 },
        { offset: 0.38, color: 0x10b981 },
        { offset: 0.78, color: 0x059669 },
        { offset: 1, color: 0x064e3b },
      ],
    });
    const core = new Graphics();
    core
      .circle(0, 0, 45)
      .fill(emeraldGrad)
      .stroke({ width: 1.5, color: 0xa7f3d0, alpha: 0.75 });
    // Glossy top specular arc
    core.ellipse(0, -21, 24, 10).fill({ color: 0xffffff, alpha: 0.24 });
    this.spinBtnContainer.addChild(core);

    // Rotating circular twin arrows icon in the center
    this.spinSwirlContainer.position.set(0, 0);
    const r = 21;
    this.spinSwirlGfx
      .arc(0, 0, r, -Math.PI * 0.85, -Math.PI * 0.12)
      .stroke({ width: 4.5, color: 0xecfdf5, alpha: 0.96, cap: 'round' })
      .arc(0, 0, r, Math.PI * 0.15, Math.PI * 0.88)
      .stroke({ width: 4.5, color: 0xfef9c3, alpha: 0.96, cap: 'round' });

    // Arrowheads on the twin circular arcs
    const drawArrowHead = (angle: number, color: number) => {
      const tipX = Math.cos(angle) * r;
      const tipY = Math.sin(angle) * r;
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      const tx = -ny;
      const ty = nx;
      this.spinSwirlGfx
        .moveTo(tipX + tx * 8, tipY + ty * 8)
        .lineTo(tipX + nx * 6 - tx * 2, tipY + ny * 6 - ty * 2)
        .lineTo(tipX - nx * 6 - tx * 2, tipY - ny * 6 - ty * 2)
        .closePath()
        .fill(color);
    };
    drawArrowHead(-Math.PI * 0.1, 0xecfdf5);
    drawArrowHead(Math.PI * 0.9, 0xfef9c3);

    this.spinSwirlContainer.addChild(this.spinSwirlGfx);
    this.spinBtnContainer.addChild(this.spinSwirlContainer);

    // Tactile hover & press feedback
    this.spinBtnContainer.on('pointerover', () => {
      if (!this.isSpinning) this.spinBtnContainer.scale.set(1.03);
    });
    this.spinBtnContainer.on('pointerout', () => {
      this.spinBtnContainer.scale.set(1);
    });
    this.spinBtnContainer.on('pointerdown', () => {
      this.spinBtnContainer.scale.set(0.93);
    });
    this.spinBtnContainer.on('pointerup', () => {
      this.spinBtnContainer.scale.set(1.02);
    });
    this.spinBtnContainer.on('pointerupoutside', () => {
      this.spinBtnContainer.scale.set(1);
    });
    this.spinBtnContainer.on('pointertap', () => this.handleSpinPress());

    layer.addChild(this.spinBtnContainer);
  }

  private buildSecondaryControlButton(
    layer: Container,
    x: number,
    y: number,
    radius: number,
    label: string,
    activeRingGfx: Graphics | null,
    drawIcon: (g: Graphics) => void,
    onTap: () => void
  ): Container {
    const group = new Container();
    group.position.set(x, y);
    group.eventMode = 'static';
    group.cursor = 'pointer';
    group.hitArea = new Circle(0, 0, radius + 8);

    const metalGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x3b1116 },
        { offset: 0.5, color: 0x22070a },
        { offset: 1, color: 0x120204 },
      ],
    });
    const bg = new Graphics();
    bg.circle(0, 2, radius + 2).fill({ color: 0x090102, alpha: 0.6 });
    bg.circle(0, 0, radius)
      .fill(metalGrad)
      .stroke({ width: 1.8, color: 0xd4a037, alpha: 0.86 });
    bg.circle(0, 0, radius - 3).stroke({ width: 0.8, color: 0xfef08a, alpha: 0.28 });
    group.addChild(bg);

    const hoverHighlight = new Graphics();
    hoverHighlight.circle(0, 0, radius - 1).fill({ color: 0xfbbf24, alpha: 0.16 });
    hoverHighlight.alpha = 0;
    group.addChild(hoverHighlight);

    const iconGfx = new Graphics();
    drawIcon(iconGfx);
    group.addChild(iconGfx);

    if (activeRingGfx) {
      group.addChild(activeRingGfx);
    }

    if (label) {
      const txt = new Text({
        text: label,
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 10,
          fontWeight: '800',
          fill: 0xfde68a,
          letterSpacing: 0.6,
        },
      });
      txt.anchor.set(0.5);
      txt.position.set(0, radius + 14);
      group.addChild(txt);
    }

    group.on('pointerover', () => {
      if (group.alpha > 0.6) hoverHighlight.alpha = 0.8;
    });
    group.on('pointerout', () => {
      hoverHighlight.alpha = 0;
      group.scale.set(1);
    });
    group.on('pointerdown', () => {
      if (group.alpha > 0.6) {
        hoverHighlight.alpha = 1;
        group.scale.set(0.92);
      }
    });
    group.on('pointerup', () => {
      hoverHighlight.alpha = 0.4;
      group.scale.set(1);
    });
    group.on('pointerupoutside', () => {
      hoverHighlight.alpha = 0;
      group.scale.set(1);
    });
    group.on('pointertap', onTap);

    layer.addChild(group);
    return group;
  }

  private buildTopRightUtilityButtons(hudLayer: Container): void {
    // Paytable / Rules button (40x40px target)
    const infoBtn = new Container();
    infoBtn.position.set(448, 32);
    infoBtn.eventMode = 'static';
    infoBtn.cursor = 'pointer';
    infoBtn.hitArea = new Circle(0, 0, 22);

    const infoBg = new Graphics();
    infoBg
      .roundRect(-19, -19, 38, 38, 12)
      .fill({ color: 0x2b0408, alpha: 0.86 })
      .stroke({ width: 1.4, color: 0xd4a037, alpha: 0.8 });
    infoBtn.addChild(infoBg);

    const infoIcon = new Graphics();
    infoIcon.roundRect(-8, -6, 16, 2.2, 1).fill(0xffd55a);
    infoIcon.roundRect(-8, -1, 16, 2.2, 1).fill(0xffd55a);
    infoIcon.roundRect(-8, 4, 16, 2.2, 1).fill(0xffd55a);
    infoBtn.addChild(infoIcon);
    infoBtn.on('pointertap', () => this.togglePaytable(true));
    hudLayer.addChild(infoBtn);

    // Sound toggle button (40x40px target)
    this.soundHudContainer.position.set(498, 32);
    this.soundHudContainer.eventMode = 'static';
    this.soundHudContainer.cursor = 'pointer';
    this.soundHudContainer.hitArea = new Circle(0, 0, 22);

    const bg = new Graphics();
    bg.roundRect(-19, -19, 38, 38, 12)
      .fill({ color: 0x2b0408, alpha: 0.86 })
      .stroke({ width: 1.4, color: 0xd4a037, alpha: 0.8 });
    this.soundHudContainer.addChild(bg);
    this.soundHudContainer.addChild(this.soundHudIconGfx);

    this.soundHudContainer.on('pointertap', () => {
      const nextMuted = this.sound.toggleMute();
      if (nextMuted) {
        this.sound.playToggle(false);
      }
      this.syncSoundVisuals();
      this.options.onToggleSound?.(!nextMuted);
    });

    hudLayer.addChild(this.soundHudContainer);
  }

  private drawSoundIconGraphics(): void {
    const g = this.soundHudIconGfx;
    g.clear();
    const muted = this.sound.isMuted();
    const color = muted ? 0x9ca3af : 0xffd55a;

    g.moveTo(-9, -4)
      .lineTo(-4, -4)
      .lineTo(2, -8)
      .lineTo(2, 8)
      .lineTo(-4, 4)
      .lineTo(-9, 4)
      .closePath()
      .fill(color);

    if (!muted) {
      g.arc(3, 0, 5, -Math.PI * 0.35, Math.PI * 0.35).stroke({
        width: 2,
        color: 0x34d399,
        cap: 'round',
      });
      g.arc(3, 0, 8.5, -Math.PI * 0.35, Math.PI * 0.35).stroke({
        width: 1.8,
        color: 0xffd55a,
        cap: 'round',
      });
    } else {
      g.moveTo(4, -5)
        .lineTo(11, 5)
        .moveTo(11, -5)
        .lineTo(4, 5)
        .stroke({ width: 2, color: 0xfb7185, cap: 'round' });
    }
  }

  private syncSoundVisuals(): void {
    this.drawSoundIconGraphics();
    if (this.modalSoundBtnLabel && this.modalSoundBtnBg) {
      const muted = this.sound.isMuted();
      this.modalSoundBtnBg.clear();
      this.modalSoundBtnBg
        .roundRect(0, 0, 152, 34, 10)
        .fill(muted ? 0x451218 : 0x064e3b)
        .stroke({ width: 1.2, color: muted ? 0xfb7185 : 0x34d399, alpha: 0.85 });
      this.modalSoundBtnLabel.text = muted ? 'SOM: MUDO' : 'SOM: ATIVO';
      this.modalSoundBtnLabel.style.fill = muted ? 0xfecdd3 : 0xa7f3d0;
    }
  }

  private syncBetButtonsState(): void {
    if (!this.minusBtnContainer || !this.plusBtnContainer) return;
    const locked = this.isSpinning || this.rollup.active;
    const canMinus = !locked && this.betIndex > 0;
    const canPlus = !locked && this.betIndex < BET_LEVELS_CENTS.length - 1;
    this.minusBtnContainer.alpha = canMinus ? 1 : 0.4;
    this.minusBtnContainer.cursor = canMinus ? 'pointer' : 'default';
    this.plusBtnContainer.alpha = canPlus ? 1 : 0.4;
    this.plusBtnContainer.cursor = canPlus ? 'pointer' : 'default';
  }

  private buildWinOverlayLayer(): void {
    const winLayer = this.layers.getLayer(LayerZ.WIN_OVERLAY);
    this.winOverlayContainer.visible = false;
    this.winOverlayContainer.eventMode = 'static';
    this.winOverlayContainer.cursor = 'pointer';
    this.winOverlayContainer.on('pointertap', () => this.skipRollup());

    const backdrop = new Graphics();
    backdrop.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x160204, alpha: 0.76 });
    this.winOverlayContainer.addChild(backdrop);

    // Processed radial gold Halo behind celebration card
    if (this.textures.winHalo) {
      const halo = new Sprite(this.textures.winHalo);
      halo.anchor.set(0.5);
      halo.position.set(270, 448);
      halo.blendMode = 'add';
      const haloScale = 520 / Math.max(1, this.textures.winHalo.width);
      halo.scale.set(haloScale);
      halo.alpha = 0.85;
      this.overlayHaloSprite = halo;
      this.winOverlayContainer.addChild(halo);
    }

    const card = new Graphics();
    card
      .roundRect(46, 368, 448, 214, 26)
      .fill({ color: 0x3b050c, alpha: 0.96 })
      .stroke({ width: 3.5, color: 0xffd55a, alpha: 0.96 });
    this.winOverlayContainer.addChild(card);

    this.winTierText = new Text({
      text: 'BIG WIN',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 32,
        fontWeight: '800',
        fill: 0xffe066,
        stroke: { color: 0x240402, width: 6 },
        letterSpacing: 1.2,
      },
    });
    this.winTierText.anchor.set(0.5);
    this.winTierText.position.set(270, 424);
    this.winOverlayContainer.addChild(this.winTierText);

    this.winAmountText = new Text({
      text: 'R$ 0,00',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 42,
        fontWeight: '800',
        fill: 0xffe57f,
        stroke: { color: 0x240402, width: 7.5 },
        dropShadow: {
          color: 0x000000,
          alpha: 0.7,
          blur: 6,
          distance: 3,
        },
      },
    });
    this.winAmountText.anchor.set(0.5);
    this.winAmountText.position.set(270, 492);
    this.winOverlayContainer.addChild(this.winAmountText);

    this.winSubHintText = new Text({
      text: 'Toque ou pressione Espaço para continuar',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 12,
        fontWeight: '600',
        fill: 0xfde68a,
      },
    });
    this.winSubHintText.anchor.set(0.5);
    this.winSubHintText.position.set(270, 550);
    this.winOverlayContainer.addChild(this.winSubHintText);

    winLayer.addChild(this.winOverlayContainer);
  }

  private buildPaytableModalLayer(): void {
    const modalLayer = this.layers.getLayer(LayerZ.MODAL);
    this.paytableModalContainer.visible = false;
    this.paytableModalContainer.eventMode = 'static';

    const backdrop = new Graphics();
    backdrop.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x0b0103, alpha: 0.9 });
    backdrop.eventMode = 'static';
    backdrop.on('pointertap', () => this.togglePaytable(false));
    this.paytableModalContainer.addChild(backdrop);

    const cardW = 476;
    const cardH = 740;
    const cardX = (DESIGN_WIDTH - cardW) / 2;
    const cardY = (DESIGN_HEIGHT - cardH) / 2;

    const panel = new Graphics();
    panel
      .roundRect(cardX, cardY, cardW, cardH, 24)
      .fill(0x210408)
      .stroke({ width: 2, color: 0xfbbf24, alpha: 0.85 });
    panel.eventMode = 'static';
    this.paytableModalContainer.addChild(panel);

    const title = new Text({
      text: 'TABELA DE PAGAMENTOS',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 21,
        fontWeight: '800',
        fill: 0xffd55a,
      },
    });
    title.anchor.set(0.5);
    title.position.set(DESIGN_WIDTH / 2, cardY + 34);
    this.paytableModalContainer.addChild(title);

    const subtitle = new Text({
      text: '5 linhas fixas · Tela cheia multiplica prêmios por 10x',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 12.5,
        fontWeight: '600',
        fill: 0xfde68a,
      },
    });
    subtitle.anchor.set(0.5);
    subtitle.position.set(DESIGN_WIDTH / 2, cardY + 58);
    this.paytableModalContainer.addChild(subtitle);

    const soundBtnGroup = new Container();
    soundBtnGroup.position.set(cardX + cardW - 174, cardY + 78);
    soundBtnGroup.eventMode = 'static';
    soundBtnGroup.cursor = 'pointer';
    soundBtnGroup.on('pointertap', () => {
      const nextMuted = this.sound.toggleMute();
      if (nextMuted) {
        this.sound.playToggle(false);
      }
      this.syncSoundVisuals();
      this.options.onToggleSound?.(!nextMuted);
    });
    soundBtnGroup.addChild(this.modalSoundBtnBg);

    this.modalSoundBtnLabel = new Text({
      text: 'SOM: ATIVO',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 12,
        fontWeight: '800',
        fill: 0xa7f3d0,
      },
    });
    this.modalSoundBtnLabel.anchor.set(0.5);
    this.modalSoundBtnLabel.position.set(76, 17);
    soundBtnGroup.addChild(this.modalSoundBtnLabel);
    this.paytableModalContainer.addChild(soundBtnGroup);

    const audioTitle = new Text({
      text: 'Áudio do Jogo',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 13,
        fontWeight: '700',
        fill: 0xfef3c7,
      },
    });
    audioTitle.position.set(cardX + 24, cardY + 86);
    this.paytableModalContainer.addChild(audioTitle);

    const symbols = Object.values(SYMBOL_DEFS);
    symbols.forEach((def, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const boxW = 208;
      const boxH = 78;
      const bx = cardX + 22 + col * (boxW + 16);
      const by = cardY + 124 + row * (boxH + 8);

      const cellBox = new Graphics();
      cellBox
        .roundRect(bx, by, boxW, boxH, 14)
        .fill(0x36060d)
        .stroke({ width: 1, color: 0xfbbf24, alpha: 0.38 });
      this.paytableModalContainer.addChild(cellBox);

      const iconNode = createSymbolNode(def.id, this.textures, 72, 72);
      iconNode.scale.set(0.75);
      iconNode.position.set(bx + 38, by + boxH / 2);
      this.paytableModalContainer.addChild(iconNode);

      const nameText = new Text({
        text: def.name,
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 12.5,
          fontWeight: '700',
          fill: 0xffffff,
        },
      });
      nameText.position.set(bx + 76, by + 17);
      this.paytableModalContainer.addChild(nameText);

      const payLabel =
        def.id === 'MYSTERY_CARD' ? 'Revela até 10x' : `${def.payout}x linha`;
      const payText = new Text({
        text: payLabel,
        style: {
          fontFamily: 'Cinzel, serif',
          fontSize: 14.5,
          fontWeight: '800',
          fill: 0xffd55a,
        },
      });
      payText.position.set(bx + 76, by + 40);
      this.paytableModalContainer.addChild(payText);
    });

    const infoY = cardY + 520;
    const infoBox = new Graphics();
    infoBox
      .roundRect(cardX + 22, infoY, cardW - 44, 124, 16)
      .fill(0x31050b)
      .stroke({ width: 1, color: 0xf59e0b, alpha: 0.48 });
    this.paytableModalContainer.addChild(infoBox);

    const ruleHeading = new Text({
      text: 'RECURSO TIGRE DA SORTE (ATÉ 10X)',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 14,
        fontWeight: '800',
        fill: 0xffd55a,
      },
    });
    ruleHeading.position.set(cardX + 36, infoY + 14);
    this.paytableModalContainer.addChild(ruleHeading);

    const ruleBody = new Text({
      text:
        'Durante qualquer giro, o Tigre pode sortear um símbolo especial e travar todos os iguais + Wilds com respins automáticos (exibindo apenas espaços vazios, Wilds ou o símbolo alvo).\nPreenchendo as 9 casas, o ganho total é multiplicado por 10x!',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 12,
        fontWeight: '500',
        fill: 0xfef3c7,
        wordWrap: true,
        wordWrapWidth: cardW - 72,
        lineHeight: 18,
      },
    });
    ruleBody.position.set(cardX + 36, infoY + 38);
    this.paytableModalContainer.addChild(ruleBody);

    const btnY = cardY + cardH - 68;
    const hasDepositCta = Boolean(this.options.onOpenDeposit);

    if (hasDepositCta) {
      const depBtn = new Graphics();
      depBtn
        .roundRect(cardX + 22, btnY, 208, 46, 12)
        .fill(0xe11d48)
        .stroke({ width: 1, color: 0xfbbf24, alpha: 0.55 });
      depBtn.eventMode = 'static';
      depBtn.cursor = 'pointer';
      depBtn.on('pointertap', () => {
        this.sound.playClick();
        this.togglePaytable(false);
        this.options.onOpenDeposit?.();
      });
      this.paytableModalContainer.addChild(depBtn);

      const depLabel = new Text({
        text: 'Depositar PIX',
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 13.5,
          fontWeight: '700',
          fill: 0xffffff,
        },
      });
      depLabel.anchor.set(0.5);
      depLabel.position.set(cardX + 22 + 104, btnY + 23);
      this.paytableModalContainer.addChild(depLabel);
    }

    const closeX = hasDepositCta ? cardX + 246 : cardX + 22;
    const closeW = hasDepositCta ? 208 : cardW - 44;
    const closeBtn = new Graphics();
    closeBtn
      .roundRect(closeX, btnY, closeW, 46, 12)
      .fill(0xf59e0b)
      .stroke({ width: 1, color: 0xfef08a, alpha: 0.75 });
    closeBtn.eventMode = 'static';
    closeBtn.cursor = 'pointer';
    closeBtn.on('pointertap', () => this.togglePaytable(false));
    this.paytableModalContainer.addChild(closeBtn);

    const closeLabel = new Text({
      text: 'Voltar ao Jogo',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 13.5,
        fontWeight: '800',
        fill: 0x1a0305,
      },
    });
    closeLabel.anchor.set(0.5);
    closeLabel.position.set(closeX + closeW / 2, btnY + 23);
    this.paytableModalContainer.addChild(closeLabel);

    modalLayer.addChild(this.paytableModalContainer);
  }

  private redrawModeRings(): void {
    this.turboRingGfx.clear();
    if (this.turboMode) {
      this.turboRingGfx
        .circle(0, 0, 26)
        .stroke({ width: 3, color: 0x10b981, alpha: 0.96 })
        .circle(0, 0, 29)
        .stroke({ width: 1.5, color: 0xfde047, alpha: 0.65 });
    }

    this.autoRingGfx.clear();
    if (this.autoMode) {
      this.autoRingGfx
        .circle(0, 0, 26)
        .stroke({ width: 3, color: 0x10b981, alpha: 0.96 })
        .circle(0, 0, 29)
        .stroke({ width: 1.5, color: 0xfde047, alpha: 0.65 });
    }
  }

  private toggleTurbo(): void {
    this.turboMode = !this.turboMode;
    this.sound.playToggle(this.turboMode);
    this.redrawModeRings();
    this.setMarquee(this.turboMode ? 'MODO TURBO ATIVO' : 'MODO TURBO DESATIVADO');
  }

  private toggleAuto(): void {
    this.autoMode = !this.autoMode;
    this.sound.playToggle(this.autoMode);
    this.redrawModeRings();
    if (this.autoMode && !this.isSpinning && !this.rollup.active) {
      this.handleSpinPress();
    } else if (!this.autoMode) {
      this.setMarquee('GIRO AUTOMÁTICO PAUSADO');
    }
  }

  private changeBet(delta: -1 | 1): void {
    if (this.isSpinning || this.rollup.active) return;
    const nextIdx = Math.max(0, Math.min(BET_LEVELS_CENTS.length - 1, this.betIndex + delta));
    if (nextIdx === this.betIndex) return;
    this.sound.playClick();
    this.betIndex = nextIdx;
    const betCents = BET_LEVELS_CENTS[this.betIndex];
    this.betText.text = formatBrlCurrency(betCents);
    this.syncBetButtonsState();
    this.setMarquee(`APOSTA: ${formatBrlCurrency(betCents)}`);
  }

  private togglePaytable(open: boolean): void {
    this.sound.playClick();
    this.paytableOpen = open;
    this.paytableModalContainer.visible = open;
    this.syncSoundVisuals();
  }

  private setMarquee(msg: string): void {
    if (this.marqueeText && !this.destroyed) {
      this.marqueeText.text = msg;
    }
  }

  private spawnSparks(x: number, y: number, count: number, spread = 4.6): void {
    const vfxLayer = this.layers.getLayer(LayerZ.VFX_PARTICLES);
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const radius = 2 + Math.random() * 2.5;
      g.circle(0, 0, radius).fill({
        color: i % 2 === 0 ? 0xffd55a : 0xfef08a,
        alpha: 0.98,
      });
      g.position.set(x + (Math.random() - 0.5) * 26, y + (Math.random() - 0.5) * 10);
      vfxLayer.addChild(g);

      const angle = -Math.PI * (0.15 + Math.random() * 0.7);
      const speed = spread * (0.55 + Math.random() * 0.75);
      this.sparks.push({
        gfx: g,
        vx: Math.cos(angle) * speed * (Math.random() < 0.5 ? -1 : 1) * 0.7,
        vy: Math.sin(angle) * speed,
        lifeMs: 0,
        maxLifeMs: 360 + Math.random() * 240,
      });
    }
  }

  private spawnCoinBurstVfx(x: number, y: number, targetPx = 220): void {
    const tex = this.textures.coinBurst;
    if (!tex) return;
    const vfxLayer = this.layers.getLayer(LayerZ.VFX_PARTICLES);
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5);
    sprite.position.set(x, y);
    const baseScale = targetPx / Math.max(1, tex.width);
    sprite.scale.set(baseScale * 0.35);
    sprite.alpha = 0.95;
    vfxLayer.addChild(sprite);
    this.coinBursts.push({
      sprite,
      lifeMs: 0,
      maxLifeMs: 620,
      baseScale,
    });
  }

  private spawnColumnLandingSparks(colIndex: number): void {
    const startX = this.reelCenterX - this.gridWinW / 2;
    const bottomY = this.reelCenterY + this.gridWinH / 2 - 12;
    const colCenterX = startX + (colIndex + 0.5) * this.colWidth;
    this.spawnSparks(colCenterX, bottomY, 5, 4.2);
  }

  private spawnFallingCoin(): void {
    const vfxLayer = this.layers.getLayer(LayerZ.VFX_PARTICLES);
    const g = new Graphics();
    g.circle(0, 0, 10)
      .fill(0xfbbf24)
      .stroke({ width: 2, color: 0xfef08a, alpha: 0.95 });
    g.rect(-3, -3, 6, 6).fill(0x92400e);

    const startX = 60 + Math.random() * (DESIGN_WIDTH - 120);
    g.position.set(startX, -18);
    vfxLayer.addChild(g);

    this.coins.push({
      gfx: g,
      vx: (Math.random() - 0.5) * 3.4,
      vy: 2.8 + Math.random() * 3.2,
      rotSpeed: 0.08 + Math.random() * 0.12,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private clearCoins(): void {
    for (const c of this.coins) {
      c.gfx.destroy();
    }
    this.coins = [];
  }

  private handleColumnLanded(colIndex: number): void {
    this.sound.playReelStop(colIndex);
    this.spawnColumnLandingSparks(colIndex);
  }

  private startSuspenseEffects(): void {
    this.suspenseActive = true;
    this.suspenseFrameGfx.visible = true;
    this.suspensePulseStep = 0;
    this.stopSuspenseTimer();
    this.sound.playSuspensePulse(this.suspensePulseStep++);
    this.suspenseTimerId = window.setInterval(() => {
      if (this.destroyed || !this.suspenseActive) {
        this.stopSuspenseTimer();
        return;
      }
      this.sound.playSuspensePulse(this.suspensePulseStep++);
    }, REEL_PHYSICS.suspensePulseMs);
  }

  private stopSuspenseTimer(): void {
    this.suspenseActive = false;
    this.suspenseFrameGfx.visible = false;
    this.suspenseFrameGfx.clear();
    if (this.suspenseTimerId !== null) {
      window.clearInterval(this.suspenseTimerId);
      this.suspenseTimerId = null;
    }
  }

  private clearWinningHighlights(): void {
    this.activeWinningLines = [];
    this.winningCellCoords.clear();
    this.paylinesGfx.clear();
    this.gridWinCalloutContainer.visible = false;
    for (const halo of this.winCellHaloSprites) {
      halo.destroy();
    }
    this.winCellHaloSprites = [];
    this.winCellHalosLayer.removeChildren();
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        this.reelColumns[c]?.getVisibleCellNode(r)?.scale.set(1, 1);
      }
    }
  }

  private spawnWinningCellHalos(): void {
    const haloTex = this.textures.winHalo;
    if (!haloTex) return;
    const startX = this.reelCenterX - this.gridWinW / 2;
    const startY = this.reelCenterY - this.gridWinH / 2;
    const baseHaloScale = (Math.min(this.colWidth, this.rowHeight) * 1.32) / Math.max(1, haloTex.width);

    for (const coord of this.winningCellCoords) {
      const [cStr, rStr] = coord.split('_');
      const c = Number(cStr);
      const r = Number(rStr);
      const halo = new Sprite(haloTex);
      halo.anchor.set(0.5);
      halo.blendMode = 'add';
      halo.position.set(
        startX + (c + 0.5) * this.colWidth,
        startY + (r + 0.5) * this.rowHeight
      );
      halo.scale.set(baseHaloScale);
      halo.alpha = 0.86;
      this.winCellHalosLayer.addChild(halo);
      this.winCellHaloSprites.push(halo);
    }
  }

  private async handleSpinPress(): Promise<void> {
    if (
      this.paytableOpen ||
      this.engineState !== 'IDLE' ||
      this.isSpinning ||
      this.rollup.active ||
      this.destroyed
    ) {
      return;
    }

    const betCents = BET_LEVELS_CENTS[this.betIndex];
    if (this.balanceCents < betCents) {
      this.autoMode = false;
      this.redrawModeRings();
      this.setMarquee('SALDO INSUFICIENTE · DEPOSITE PIX');
      this.options.onInsufficientBalance?.();
      return;
    }

    this.engineState = 'SPINNING';
    this.isSpinning = true;
    this.syncBetButtonsState();
    this.clearWinningHighlights();
    this.clearStickyVisuals();
    this.clearCoins();
    this.featureEmblemContainer.visible = false;
    this.winOverlayContainer.visible = false;
    this.winText.text = formatBrlCurrency(0);
    this.tigerRig?.setMode('spin');

    this.sound.playSpinStart();
    this.setMarquee(this.turboMode ? 'MODO TURBO ATIVO' : 'BOA SORTE!');

    const balanceBeforeSpin = this.balanceCents;
    this.setBalanceCents(balanceBeforeSpin - betCents);

    for (let col = 0; col < 3; col++) {
      this.reelColumns[col].clearLockedRows();
      this.reelColumns[col].startSpin({
        turbo: this.turboMode,
        skipAnticipation: false,
      });
    }

    const spinStartMs = performance.now();
    const spinCtx = this.options.getSpinContext?.();

    let responseData: SpinApiResponse;
    try {
      const res = await fetch('/api/slots/fortune-tiger/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          betCents,
          availableBalanceCents: balanceBeforeSpin,
          ...(spinCtx || {}),
        }),
      });
      responseData = (await res.json()) as SpinApiResponse;
      if (!res.ok || !responseData.success) {
        throw new Error(responseData.error || 'Erro ao processar giro no servidor.');
      }
    } catch (err) {
      for (let c = 0; c < 3; c++) this.reelColumns[c].haltImmediate();
      this.tigerRig?.setMode('idle');
      this.setBalanceCents(balanceBeforeSpin);
      this.engineState = 'IDLE';
      this.isSpinning = false;
      this.autoMode = false;
      this.redrawModeRings();
      this.syncBetButtonsState();
      const message = err instanceof Error ? err.message : 'Falha de conexão ao girar.';
      this.setMarquee('FALHA DE CONEXÃO');
      this.options.onError?.(message);
      return;
    }

    if (this.destroyed) return;

    this.options.onBetCommitted?.(
      responseData.betCents,
      Math.max(0, balanceBeforeSpin - responseData.betCents)
    );

    const baseStops = this.turboMode
      ? REEL_PHYSICS.turboStopTimesMs
      : REEL_PHYSICS.normalStopTimesMs;
    const elapsedSinceStart = performance.now() - spinStartMs;

    await this.wait(Math.max(0, baseStops[0] - elapsedSinceStart));
    if (this.destroyed) return;
    this.reelColumns[0].stopWithSymbols(responseData.initialMatrix[0]);

    await this.wait(baseStops[1] - baseStops[0]);
    if (this.destroyed) return;
    this.reelColumns[1].stopWithSymbols(responseData.initialMatrix[1]);

    const suspenseTriggered =
      !responseData.tigreDaSorte?.triggered &&
      shouldTriggerSuspense(responseData.initialMatrix[0], responseData.initialMatrix[1]);

    if (suspenseTriggered) {
      this.reelColumns[2].setSuspenseBoost(true, this.turboMode);
      this.startSuspenseEffects();
      this.setMarquee('QUASE LÁ!');
      const extraMs = this.turboMode
        ? REEL_PHYSICS.suspenseExtraTurboMs
        : REEL_PHYSICS.suspenseExtraNormalMs;
      await this.wait(baseStops[2] - baseStops[1] + extraMs);
      this.stopSuspenseTimer();
    } else {
      await this.wait(baseStops[2] - baseStops[1]);
    }
    if (this.destroyed) return;

    this.reelColumns[2].stopWithSymbols(responseData.initialMatrix[2]);
    this.engineState = 'EVALUATING';
    await this.wait(this.turboMode ? 100 : 210);
    if (this.destroyed) return;

    // Carta Misteriosa Reveal Sequence
    if (responseData.mysteryReveal?.triggered && responseData.mysteryReveal.revealedSymbol) {
      await this.runMysteryCardReveal(responseData.mysteryReveal, responseData.finalMatrix);
      if (this.destroyed) return;
    }

    // Tigre da Sorte Sticky Respin Sequence
    if (
      responseData.tigreDaSorte?.triggered &&
      responseData.tigreDaSorte.targetSymbol &&
      responseData.tigreDaSorte.steps.length > 0
    ) {
      await this.runTigreDaSorteFeature(
        responseData.tigreDaSorte.targetSymbol,
        responseData.tigreDaSorte.steps
      );
      if (this.destroyed) return;
    }

    const winCents = responseData.totalWinCents;
    this.setBalanceCents(responseData.newBalanceCents);

    const serverTier = responseData.payout?.win_tier;
    const tier: WinTier =
      serverTier || getWinTier(winCents, betCents, responseData.isFullScreenWin);
    const isWinAnimation = responseData.payout?.is_win_animation ?? winCents > 0;

    if (winCents > 0 && isWinAnimation) {
      this.engineState = 'CELEBRATING';
      this.activeWinningLines = responseData.winningLines;
      this.winningCellCoords.clear();
      for (const line of responseData.winningLines) {
        for (const [c, r] of line.cells) {
          this.winningCellCoords.add(`${c}_${r}`);
        }
      }
      this.paylineAnimTime = 0;
      this.spawnWinningCellHalos();
      this.spawnCoinBurstVfx(this.reelCenterX, this.reelCenterY, 240);

      this.tigerRig?.setMode(responseData.isFullScreenWin ? 'bonus10x' : 'win');
      this.sound.playWinFanfare(tier);

      if (responseData.isFullScreenWin) {
        this.shakeIntensity = 9.5;
        this.setMarquee(`10× TELA CHEIA! +${formatBrlCurrency(winCents)}`);
      } else if (tier === 'BIG_WIN' || tier === 'MEGA_WIN') {
        this.shakeIntensity = 5.5;
        this.setMarquee(`${getWinTierLabel(tier)}! +${formatBrlCurrency(winCents)}`);
      } else {
        this.setMarquee(`GANHO ${formatBrlCurrency(winCents)}!`);
      }

      if (tier === 'BIG_WIN' || tier === 'MEGA_WIN' || tier === 'FULL_SCREEN') {
        await this.runProgressiveWinOverlay(winCents, betCents, responseData.isFullScreenWin);
      } else {
        this.gridWinCalloutLabel.text = 'GANHO';
        this.gridWinCalloutValue.text = formatBrlCurrency(0);
        this.gridWinCalloutContainer.visible = true;
        await this.runHudOnlyRollup(winCents);
      }

      if (this.destroyed) return;
      this.options.onWinCredited?.(winCents, responseData.newBalanceCents);
    } else {
      this.winText.text = formatBrlCurrency(0);
      this.tigerRig?.setMode('idle');
      this.setMarquee('TENTE NOVAMENTE');
    }

    this.options.onSpinCompleted?.(responseData);

    this.engineState = 'IDLE';
    this.isSpinning = false;
    this.syncBetButtonsState();
    if (!this.autoMode && winCents === 0) {
      this.tigerRig?.setMode('idle');
    }

    if (this.autoMode && !this.destroyed) {
      const nextDelay = winCents > 0 ? (this.turboMode ? 420 : 950) : this.turboMode ? 240 : 420;
      this.scheduleTimer(() => {
        if (
          this.autoMode &&
          this.engineState === 'IDLE' &&
          !this.isSpinning &&
          !this.rollup.active &&
          !this.destroyed
        ) {
          this.handleSpinPress();
        }
      }, nextDelay);
    }
  }

  private async runMysteryCardReveal(
    mystery: MysteryRevealInfo,
    finalMatrix: Matrix3x3
  ): Promise<void> {
    if (!mystery.triggered || !mystery.revealedSymbol) return;
    this.sound.playMysteryReveal();
    this.setMarquee(
      mystery.globalMultiplier === 10
        ? 'CARTA MISTERIOSA · 10X!'
        : 'CARTA MISTERIOSA REVELADA!'
    );

    const startX = this.reelCenterX - this.gridWinW / 2;
    const startY = this.reelCenterY - this.gridWinH / 2;

    for (const [c, r] of mystery.cells) {
      const cx = startX + (c + 0.5) * this.colWidth;
      const cy = startY + (r + 0.5) * this.rowHeight;
      this.spawnSparks(cx, cy, 12, 5.2);
    }

    await this.wait(this.turboMode ? 180 : 420);
    if (this.destroyed) return;

    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        if (
          mystery.globalMultiplier === 10 ||
          mystery.cells.some(([mc, mr]) => mc === c && mr === r)
        ) {
          this.reelColumns[c]?.replaceCellSymbol(r, finalMatrix[c][r]);
          const cx = startX + (c + 0.5) * this.colWidth;
          const cy = startY + (r + 0.5) * this.rowHeight;
          this.spawnSparks(cx, cy, 8, 4.5);
        }
      }
    }

    await this.wait(this.turboMode ? 140 : 320);
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        this.reelColumns[c]?.getVisibleCellNode(r)?.scale.set(1, 1);
      }
    }
  }

  private async runTigreDaSorteFeature(
    targetSymbol: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'>,
    steps: SpinApiResponse['tigreDaSorte']['steps']
  ): Promise<void> {
    this.sound.playFeatureTrigger();
    this.tigerRig?.setMode('bonus10x');
    this.shakeIntensity = 6.5;
    this.spawnSparks(this.reelCenterX, this.reelCenterY - 30, 18, 6.2);
    this.spawnCoinBurstVfx(this.reelCenterX, this.reelCenterY, 270);
    this.showFeatureEmblem(targetSymbol);
    this.setMarquee('TIGRE DA SORTE ATIVADO!');

    let totalLocked = 0;

    for (let stepIdx = 0; stepIdx < steps.length; stepIdx++) {
      if (this.destroyed) return;
      const step = steps[stepIdx];

      if (stepIdx === 0) {
        this.applyStickyOverlay(step.matrix, step.lockedMask, step.newlyLockedCells);
        totalLocked += step.newlyLockedCells.length;
        if (step.newlyLockedCells.length > 0) {
          this.sound.playStickyLock(totalLocked);
        }
        await this.wait(this.turboMode ? 360 : 680);
        continue;
      }

      this.setMarquee(`RESPIN TIGRE DA SORTE (${stepIdx})`);
      this.sound.playSpinStart();

      const prevMask = steps[stepIdx - 1].lockedMask;
      const respinSuspense = shouldTriggerRespinSuspense(prevMask);
      if (respinSuspense) {
        this.startSuspenseEffects();
      }

      for (let col = 0; col < 3; col++) {
        this.reelColumns[col].setLockedRows([
          Boolean(prevMask[col]?.[0]),
          Boolean(prevMask[col]?.[1]),
          Boolean(prevMask[col]?.[2]),
        ]);
        this.reelColumns[col].startSpin({
          turbo: this.turboMode,
          suspense: respinSuspense,
          skipAnticipation: true,
          respinTargetSymbol: targetSymbol,
        });
      }

      const baseDelay = this.turboMode
        ? REEL_PHYSICS.respinTurboBaseMs
        : REEL_PHYSICS.respinNormalBaseMs;
      const colStep = this.turboMode
        ? REEL_PHYSICS.respinTurboColMs
        : REEL_PHYSICS.respinNormalColMs;

      for (let col = 0; col < 3; col++) {
        await this.wait(col === 0 ? baseDelay : colStep);
        if (this.destroyed) return;
        this.reelColumns[col].stopWithSymbols(step.matrix[col]);
      }

      this.stopSuspenseTimer();
      await this.wait(this.turboMode ? 120 : 190);
      if (this.destroyed) return;

      this.applyStickyOverlay(step.matrix, step.lockedMask, step.newlyLockedCells);
      if (step.newlyLockedCells.length > 0) {
        totalLocked += step.newlyLockedCells.length;
        this.sound.playStickyLock(totalLocked);
      }

      await this.wait(this.turboMode ? 180 : 320);
    }

    for (let col = 0; col < 3; col++) {
      this.reelColumns[col].clearLockedRows();
    }
  }

  private applyStickyOverlay(
    matrix: Matrix3x3,
    lockedMask: boolean[][],
    newlyLocked: [number, number][]
  ): void {
    this.stickySpritesLayer.removeChildren().forEach((c) => c.destroy());
    this.stickyFramesGfx.clear();

    const startX = this.reelCenterX - this.gridWinW / 2;
    const startY = this.reelCenterY - this.gridWinH / 2;

    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        if (!lockedMask[c]?.[r]) continue;
        const sym = matrix[c][r];
        const cx = startX + (c + 0.5) * this.colWidth;
        const cy = startY + (r + 0.5) * this.rowHeight;

        const stickySprite = createSymbolNode(sym, this.textures, this.colWidth, this.rowHeight);
        stickySprite.position.set(cx, cy);
        this.stickySpritesLayer.addChild(stickySprite);

        this.stickyFramesGfx
          .roundRect(
            startX + c * this.colWidth + 6,
            startY + r * this.rowHeight + 6,
            this.colWidth - 12,
            this.rowHeight - 12,
            14
          )
          .stroke({ width: 3.5, color: 0xffd55a, alpha: 0.96 })
          .fill({ color: 0xfbbf24, alpha: 0.14 });
      }
    }

    for (const [nc, nr] of newlyLocked) {
      const cx = startX + (nc + 0.5) * this.colWidth;
      const cy = startY + (nr + 0.5) * this.rowHeight;
      this.spawnSparks(cx, cy, 9, 4.8);
    }
  }

  private clearStickyVisuals(): void {
    this.stickySpritesLayer.removeChildren().forEach((c) => c.destroy());
    this.stickyFramesGfx.clear();
  }

  private async runHudOnlyRollup(targetCents: number): Promise<void> {
    return new Promise((resolve) => {
      const durationMs = this.turboMode ? 360 : 720;
      this.rollup = {
        active: true,
        elapsedMs: 0,
        durationMs,
        targetCents,
        currentCents: 0,
        betCents: BET_LEVELS_CENTS[this.betIndex],
        isFullScreenWin: false,
        lastTickSoundMs: 0,
        currentTier: 'NORMAL',
        coinSpawnAccumMs: 0,
        doneResolver: resolve,
      };
    });
  }

  private async runProgressiveWinOverlay(
    targetCents: number,
    betCents: number,
    isFullScreenWin: boolean
  ): Promise<void> {
    this.winOverlayContainer.visible = true;
    this.winAmountText.text = formatBrlCurrency(0);
    this.winTierText.text = 'BIG WIN';
    this.spawnCoinBurstVfx(270, 456, 360);

    const finalTier = getWinTier(targetCents, betCents, isFullScreenWin);
    const baseDur =
      finalTier === 'FULL_SCREEN' || finalTier === 'MEGA_WIN'
        ? 2200
        : 1450;
    const durationMs = this.turboMode ? Math.round(baseDur * 0.45) : baseDur;

    return new Promise((resolve) => {
      this.rollup = {
        active: true,
        elapsedMs: 0,
        durationMs,
        targetCents,
        currentCents: 0,
        betCents,
        isFullScreenWin,
        lastTickSoundMs: 0,
        currentTier: 'BIG_WIN',
        coinSpawnAccumMs: 0,
        doneResolver: () => {
          this.scheduleTimer(() => {
            if (!this.destroyed) {
              this.winOverlayContainer.visible = false;
              this.tigerRig?.setMode('idle');
            }
            resolve();
          }, this.turboMode ? 280 : 620);
        },
      };
    });
  }

  private skipRollup(): void {
    if (!this.rollup.active) return;
    this.sound.playClick();
    this.rollup.elapsedMs = this.rollup.durationMs;
    this.rollup.currentCents = this.rollup.targetCents;
    this.winText.text = formatBrlCurrency(this.rollup.targetCents);
    if (this.gridWinCalloutContainer.visible) {
      this.gridWinCalloutValue.text = formatBrlCurrency(this.rollup.targetCents);
    }

    if (this.winOverlayContainer.visible) {
      const finalTier = getWinTier(
        this.rollup.targetCents,
        this.rollup.betCents,
        this.rollup.isFullScreenWin
      );
      this.winTierText.text = getWinTierLabel(finalTier);
      this.winAmountText.text = formatBrlCurrency(this.rollup.targetCents);
    }

    this.resolveRollupEarly();
  }

  private resolveRollupEarly(): void {
    const res = this.rollup.doneResolver;
    this.rollup.active = false;
    this.rollup.doneResolver = null;
    if (res) res();
  }

  private drawAnimatedPaylines(t: number): void {
    this.paylinesGfx.clear();
    if (this.activeWinningLines.length === 0) return;

    const startX = this.reelCenterX - this.gridWinW / 2;
    const startY = this.reelCenterY - this.gridWinH / 2;

    // 1. Pulse winning symbols scale smoothly up to 1.08x
    const pulseScale = 1.04 + Math.sin(t * 7.2) * 0.04;
    for (const coord of this.winningCellCoords) {
      const [cStr, rStr] = coord.split('_');
      const c = Number(cStr);
      const r = Number(rStr);
      this.reelColumns[c]?.getVisibleCellNode(r)?.scale.set(pulseScale);
    }

    // Pulse radial golden halos behind winning cells
    for (let i = 0; i < this.winCellHaloSprites.length; i++) {
      const halo = this.winCellHaloSprites[i];
      halo.rotation = t * 0.65 * (i % 2 === 0 ? 1 : -1);
      halo.alpha = 0.72 + Math.sin(t * 6.5 + i) * 0.2;
    }

    // 2. Pulsing golden cell borders + colored payline beams 1..5 with sweeping energy orb
    const sweepProgress = (t * 0.85) % 1;
    const cellPulseAlpha = 0.6 + 0.38 * Math.sin(t * 8.0);

    for (const line of this.activeWinningLines) {
      const color = PAYLINE_COLORS[line.lineIndex] ?? 0xffd55a;
      const pts = PAYLINES[line.lineIndex].map((row, col) => ({
        x: startX + (col + 0.5) * this.colWidth,
        y: startY + (row + 0.5) * this.rowHeight,
      }));

      this.paylinesGfx
        .moveTo(pts[0].x, pts[0].y)
        .lineTo(pts[1].x, pts[1].y)
        .lineTo(pts[2].x, pts[2].y)
        .stroke({ width: 9, color, alpha: 0.34, cap: 'round', join: 'round' })
        .moveTo(pts[0].x, pts[0].y)
        .lineTo(pts[1].x, pts[1].y)
        .lineTo(pts[2].x, pts[2].y)
        .stroke({ width: 3.5, color: 0xfef08a, alpha: 0.96, cap: 'round', join: 'round' });

      let orbX = pts[0].x;
      let orbY = pts[0].y;
      if (sweepProgress < 0.5) {
        const localT = sweepProgress * 2;
        orbX = pts[0].x + (pts[1].x - pts[0].x) * localT;
        orbY = pts[0].y + (pts[1].y - pts[0].y) * localT;
      } else {
        const localT = (sweepProgress - 0.5) * 2;
        orbX = pts[1].x + (pts[2].x - pts[1].x) * localT;
        orbY = pts[1].y + (pts[2].y - pts[1].y) * localT;
      }
      this.paylinesGfx.circle(orbX, orbY, 9).fill({ color, alpha: 0.45 });
      this.paylinesGfx.circle(orbX, orbY, 4.5).fill({ color: 0xffffff, alpha: 0.98 });

      for (const [c, r] of line.cells) {
        this.paylinesGfx
          .roundRect(
            startX + c * this.colWidth + 5,
            startY + r * this.rowHeight + 5,
            this.colWidth - 10,
            this.rowHeight - 10,
            14
          )
          .stroke({ width: 3.5, color: 0xffd55a, alpha: cellPulseAlpha });
      }
    }
  }

  private onTick(deltaMS: number): void {
    if (this.destroyed) return;
    const frameFactor = Math.min(2.5, deltaMS / 16.6667);
    this.elapsedTime += deltaMS * 0.001;

    // 1. Floating golden embers
    for (const ember of this.embers) {
      ember.gfx.y -= ember.speedY * deltaMS;
      ember.gfx.x += Math.sin(this.elapsedTime * 1.6 + ember.phase) * ember.driftX * deltaMS;
      if (ember.gfx.y < -12) ember.gfx.y = DESIGN_HEIGHT + 12;
      if (ember.gfx.x < -12) ember.gfx.x = DESIGN_WIDTH + 12;
      else if (ember.gfx.x > DESIGN_WIDTH + 12) ember.gfx.x = -12;
    }

    for (const ember of this.viewportEmbers) {
      ember.gfx.y -= ember.speedY * deltaMS;
      ember.gfx.x += Math.sin(this.elapsedTime * 1.4 + ember.phase) * ember.driftX * deltaMS;
      if (ember.gfx.y < -16) ember.gfx.y = this.viewportH + 16;
      if (ember.gfx.x < -16) ember.gfx.x = this.viewportW + 16;
      else if (ember.gfx.x > this.viewportW + 16) ember.gfx.x = -16;
    }

    // 2. Mascot skeletal rig
    this.tigerRig?.update(deltaMS);

    // 3. Spin emerald swirl arrows
    const swirlStep = this.isSpinning ? 0.16 : 0.016;
    this.spinSwirlAngle += swirlStep * frameFactor;
    this.spinSwirlContainer.rotation = this.spinSwirlAngle;

    // 4. Reel columns physics (anticipation / motionStretch + BlurFilter / overshoot)
    for (let c = 0; c < 3; c++) {
      this.reelColumns[c]?.update(deltaMS);
    }

    // 5. Suspense amber/gold pulsing highlight around Column 3
    if (this.suspenseActive) {
      this.suspenseFrameGfx.clear();
      const startX = this.reelCenterX - this.gridWinW / 2;
      const startY = this.reelCenterY - this.gridWinH / 2;
      const col3X = startX + 2 * this.colWidth;
      const pulse = 0.55 + 0.45 * Math.sin(this.elapsedTime * 18);
      this.suspenseFrameGfx
        .roundRect(col3X + 3, startY + 3, this.colWidth - 6, this.gridWinH - 6, 12)
        .stroke({ width: 5, color: 0xf59e0b, alpha: pulse * 0.9 })
        .stroke({ width: 2.2, color: 0xfef08a, alpha: pulse });
    }

    // 6. Animated payline beams, radial halos & winning cell 1.08x pulses
    if (this.activeWinningLines.length > 0) {
      this.paylineAnimTime += deltaMS * 0.001;
      this.drawAnimatedPaylines(this.paylineAnimTime);
    }

    if (this.overlayHaloSprite && this.winOverlayContainer.visible) {
      this.overlayHaloSprite.rotation += 0.008 * frameFactor;
    }

    // 7. Progressive rollup counter + 65ms ticks + live Tier Up + Coin Rain
    if (this.rollup.active) {
      this.rollup.elapsedMs += deltaMS;
      const rawProgress = Math.min(1, this.rollup.elapsedMs / Math.max(1, this.rollup.durationMs));
      const eased = 1 - Math.pow(1 - rawProgress, 2.1);
      const nextCents = Math.round(this.rollup.targetCents * eased);
      this.rollup.currentCents = nextCents;
      this.winText.text = formatBrlCurrency(nextCents);

      if (this.gridWinCalloutContainer.visible) {
        this.gridWinCalloutValue.text = formatBrlCurrency(nextCents);
        const popScale = 1 + Math.sin(rawProgress * Math.PI) * 0.08;
        this.gridWinCalloutContainer.scale.set(popScale);
      }

      if (this.rollup.elapsedMs - this.rollup.lastTickSoundMs >= 65) {
        this.rollup.lastTickSoundMs = this.rollup.elapsedMs;
        this.sound.playRollupTick(rawProgress);
      }

      if (this.winOverlayContainer.visible) {
        this.winAmountText.text = formatBrlCurrency(nextCents);
        const liveTier = getWinTier(
          nextCents,
          this.rollup.betCents,
          this.rollup.isFullScreenWin && rawProgress >= 0.85
        );
        if (
          liveTier !== 'NONE' &&
          liveTier !== 'LDW' &&
          liveTier !== 'NORMAL' &&
          liveTier !== this.rollup.currentTier
        ) {
          this.rollup.currentTier = liveTier;
          this.winTierText.text = getWinTierLabel(liveTier);
          this.winTierText.scale.set(1.25);
          const tierIdx =
            liveTier === 'FULL_SCREEN' ? 2 : liveTier === 'MEGA_WIN' ? 1 : 0;
          this.sound.playTierUp(tierIdx);
          this.shakeIntensity = Math.max(this.shakeIntensity, 4.5 + tierIdx * 1.5);
        } else {
          this.winTierText.scale.x += (1 - this.winTierText.scale.x) * 0.14;
          this.winTierText.scale.y += (1 - this.winTierText.scale.y) * 0.14;
        }

        this.rollup.coinSpawnAccumMs += deltaMS;
        while (this.rollup.coinSpawnAccumMs >= 55) {
          this.rollup.coinSpawnAccumMs -= 55;
          this.spawnFallingCoin();
        }
      }

      if (rawProgress >= 1) {
        this.winText.text = formatBrlCurrency(this.rollup.targetCents);
        if (this.gridWinCalloutContainer.visible) {
          this.gridWinCalloutValue.text = formatBrlCurrency(this.rollup.targetCents);
          this.gridWinCalloutContainer.scale.set(1);
        }
        if (this.winOverlayContainer.visible) {
          const finalTier = getWinTier(
            this.rollup.targetCents,
            this.rollup.betCents,
            this.rollup.isFullScreenWin
          );
          this.winTierText.text = getWinTierLabel(finalTier);
          this.winAmountText.text = formatBrlCurrency(this.rollup.targetCents);
        }
        this.resolveRollupEarly();
      }
    }

    // 8. Sparks update
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.lifeMs += deltaMS;
      s.gfx.x += s.vx * frameFactor;
      s.gfx.y += s.vy * frameFactor;
      s.vy += 0.16 * frameFactor;
      const ratio = s.lifeMs / s.maxLifeMs;
      s.gfx.alpha = Math.max(0, 1 - ratio);
      if (ratio >= 1) {
        s.gfx.destroy();
        this.sparks.splice(i, 1);
      }
    }

    // 9. Coin burst sprites update
    for (let i = this.coinBursts.length - 1; i >= 0; i--) {
      const cb = this.coinBursts[i];
      cb.lifeMs += deltaMS;
      const ratio = Math.min(1, cb.lifeMs / cb.maxLifeMs);
      cb.sprite.scale.set(cb.baseScale * (0.4 + ratio * 0.85));
      cb.sprite.alpha = ratio < 0.25 ? ratio * 4 : Math.max(0, (1 - ratio) * 1.33);
      if (ratio >= 1) {
        cb.sprite.destroy();
        this.coinBursts.splice(i, 1);
      }
    }

    // 10. Coin rain update with gravity
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.gfx.x += c.vx * frameFactor;
      c.gfx.y += c.vy * frameFactor;
      c.vy += 0.28 * frameFactor;
      c.phase += c.rotSpeed * frameFactor;
      c.gfx.scale.x = Math.cos(c.phase);
      if (c.gfx.y > DESIGN_HEIGHT + 30) {
        c.gfx.destroy();
        this.coins.splice(i, 1);
      }
    }

    // 11. Damped camera screen shake
    if (this.shakeIntensity > 0.15) {
      const sx = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * 2 * this.shakeIntensity;
      this.sceneContainer.position.set(this.baseSceneX + sx, this.baseSceneY + sy);
      this.shakeIntensity *= Math.pow(0.88, frameFactor);
    } else if (this.shakeIntensity > 0) {
      this.shakeIntensity = 0;
      this.sceneContainer.position.set(this.baseSceneX, this.baseSceneY);
    }
  }
}

export { formatBrlCurrency };
