import {
  Application,
  Assets,
  Circle,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
} from 'pixi.js';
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

  // Mascot & Pagoda
  private tigerRig: TigerSkeletonRig | null = null;

  // Reels & Grid
  private reelColumns: ReelColumn[] = [];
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

  // HUD controls & readouts
  private marqueeText!: Text;
  private balanceText!: Text;
  private betText!: Text;
  private winText!: Text;
  private spinSwirlGfx = new Graphics();
  private spinSwirlAngle = 0;
  private turboRingGfx = new Graphics();
  private autoRingGfx = new Graphics();
  private soundHudContainer = new Container();
  private soundHudIconGfx = new Graphics();
  private modalSoundBtnBg = new Graphics();
  private modalSoundBtnLabel!: Text;

  // Win overlay & rollup state
  private winOverlayContainer = new Container();
  private wildBannerSprite: Sprite | null = null;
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

  // Geometry on logical 540 x 960 stage (measured directly against PNG sprite alpha bounds)
  // GridFrame PNG (669x373): outer 299x337, inner 3x3 window 239x277 centered at (334, 202) vs anchor (334.5, 186.5)
  private readonly gridCenterX = 270;
  private readonly gridCenterY = 460;
  private readonly gridScaleX = 1.24;
  private readonly gridScaleY = 1.12;
  private readonly gridWinW = 239 * 1.24; // 296.36px
  private readonly gridWinH = 277 * 1.12; // 310.24px
  private readonly reelCenterX = 270;
  private readonly reelCenterY = 460 + 15.5 * 1.12; // 477.36px
  private readonly colWidth = (239 * 1.24) / 3;
  private readonly rowHeight = (277 * 1.12) / 3;

  private readonly hudCenterX = 270;
  private readonly hudCenterY = 796;
  private readonly hudScale = 1.03;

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
        backgroundColor: 0x140204,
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

      // Load all 12 static image textures into GPU
      const entries = Object.entries(ASSET_URLS) as [string, string][];
      const loaded = await Promise.all(
        entries.map(async ([key, url]) => {
          const tex = await Assets.load<Texture>(url);
          return [key, tex] as const;
        })
      );

      if (this.destroyed) {
        app.destroy({ removeView: true }, { children: true });
        this.app = null;
        return;
      }

      for (const [key, tex] of loaded) {
        this.textures[key] = tex;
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

    this.sound.destroy();
    this.layers?.destroy();
    this.embers = [];
    this.viewportEmbers = [];
    this.sparks = [];
    this.coins = [];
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

    // Fill the host cleanly while preserving full visibility of mascot, pagoda & bottom HUD
    const scale = Math.min(w / DESIGN_WIDTH, h / DESIGN_HEIGHT);
    this.sceneContainer.scale.set(scale);
    this.baseSceneX = (w - DESIGN_WIDTH * scale) * 0.5;
    this.baseSceneY = (h - DESIGN_HEIGHT * scale) * 0.5;
    this.sceneContainer.position.set(this.baseSceneX, this.baseSceneY);
  }

  private hudPos(rawX: number, rawY: number): { x: number; y: number } {
    return {
      x: this.hudCenterX + (rawX - 306) * this.hudScale,
      y: this.hudCenterY + (rawY - 204) * this.hudScale,
    };
  }

  private buildViewportBackdrop(): void {
    for (let i = 0; i < 16; i++) {
      const ember = new Graphics();
      const radius = 1.6 + (i % 3) * 1.1;
      ember
        .circle(0, 0, radius)
        .fill({ color: i % 2 === 0 ? 0xffd55a : 0xf97316, alpha: 0.45 });
      ember.position.set(((i * 97) % 1200) + 20, (i * 73) % 800);
      this.viewportBgContainer.addChild(ember);
      this.viewportEmbers.push({
        gfx: ember,
        speedY: 0.016 + (i % 4) * 0.007,
        driftX: ((i % 3) - 1) * 0.01 + 0.005,
        phase: i * 0.85,
      });
    }
  }

  private drawViewportBackdrop(w: number, h: number): void {
    const g = this.viewportBgGfx;
    g.clear();
    g.rect(0, 0, w, h).fill(0x120204);

    const cx = w * 0.5;
    const cy = h * 0.48;
    const maxR = Math.max(w, h) * 0.65;

    // Warm crimson imperial temple aura extending seamlessly across desktop & mobile screens
    g.circle(cx, cy, maxR).fill({ color: 0x3b040b, alpha: 0.46 });
    g.circle(cx, h * 0.36, Math.min(w, h) * 0.55).fill({ color: 0x7f0b17, alpha: 0.32 });
    g.circle(cx, h * 0.18, Math.min(w, h) * 0.36).fill({ color: 0xb91c1c, alpha: 0.22 });

    // Subtle warm golden side columns on wide viewports so the stage feels anchored in a temple hall
    if (w > h * 0.72) {
      const pillarOffset = Math.min(w * 0.34, 340);
      g.circle(cx - pillarOffset, cy, h * 0.42).fill({ color: 0x5c0712, alpha: 0.28 });
      g.circle(cx + pillarOffset, cy, h * 0.42).fill({ color: 0x5c0712, alpha: 0.28 });
    }

    for (let i = 0; i < this.viewportEmbers.length; i++) {
      const ember = this.viewportEmbers[i];
      if (ember.gfx.x > w || ember.gfx.y > h) {
        ember.gfx.position.set(((i * 97) % Math.max(1, w)), ((i * 73) % Math.max(1, h)));
      }
    }
  }

  private buildBackgroundLayer(): void {
    const bgLayer = this.layers.getLayer(LayerZ.BACKGROUND);
    const bg = new Graphics();
    bg.circle(270, 340, 310).fill({ color: 0x5c0712, alpha: 0.46 });
    bg.circle(270, 145, 210).fill({ color: 0xb91c1c, alpha: 0.34 });
    bg.circle(270, 740, 260).fill({ color: 0x45040b, alpha: 0.44 });
    bgLayer.addChild(bg);

    // 20 continuous floating golden embers with smooth sinusoidal drift
    for (let i = 0; i < 20; i++) {
      const ember = new Graphics();
      const radius = 1.5 + (i % 3) * 0.95;
      ember
        .circle(0, 0, radius)
        .fill({ color: i % 2 === 0 ? 0xffd55a : 0xfb923c, alpha: 0.65 });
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
    const pagodaLayer = this.layers.getLayer(LayerZ.PAGODA_FRAME);

    // Positioned cleanly above the pagoda green roof eaves so crown, face, paws & Ruyi are 100% unclipped
    this.tigerRig = new TigerSkeletonRig(this.textures.tigerMascot, 270, 120, 0.54);
    mascotLayer.addChild(this.tigerRig);

    // Pagoda Temple (artwork center is 302.5, 198.5 inside 612x408; +6px X centers pillars symmetrically)
    const pagoda = new Sprite(this.textures.pagodaStage);
    pagoda.anchor.set(0.5);
    pagoda.position.set(276, 424);
    pagoda.scale.set(1.74, 1.28);
    pagodaLayer.addChild(pagoda);
  }

  private buildReelsAndGridLayers(): void {
    const reelsLayer = this.layers.getLayer(LayerZ.REELS);
    const maskLayer = this.layers.getLayer(LayerZ.REEL_MASK);
    const gridLayer = this.layers.getLayer(LayerZ.GRID_FRAME);
    const paylinesLayer = this.layers.getLayer(LayerZ.PAYLINES);

    const startX = this.reelCenterX - this.gridWinW / 2;
    const startY = this.reelCenterY - this.gridWinH / 2;

    // Deep crimson reel well strictly inside the 3x3 inner window so pagoda pillars & roof remain 100% visible
    const wellBg = new Graphics();
    wellBg
      .roundRect(startX - 4, startY - 4, this.gridWinW + 8, this.gridWinH + 8, 10)
      .fill(0x280408);
    reelsLayer.addChild(wellBg);

    // Mask placed cleanly in LayerZ.REEL_MASK
    const reelMask = new Graphics();
    reelMask
      .roundRect(startX, startY, this.gridWinW, this.gridWinH, 6)
      .fill(0xffffff);
    maskLayer.addChild(reelMask);

    const maskedReelsContainer = new Container();
    maskedReelsContainer.mask = reelMask;
    reelsLayer.addChild(maskedReelsContainer);

    const initialMatrix: Matrix3x3 = [
      ['POUCH', 'INGOT', 'ORANGE'],
      ['ENVELOPE', 'WILD', 'RUYI'],
      ['FIRECRACKER', 'INGOT', 'POUCH'],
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

    // Golden 3x3 grid overlay frame centered inside the pagoda pillars
    const gridFrame = new Sprite(this.textures.gridFrame);
    gridFrame.anchor.set(0.5);
    gridFrame.position.set(this.gridCenterX, this.gridCenterY);
    gridFrame.scale.set(this.gridScaleX, this.gridScaleY);
    gridLayer.addChild(gridFrame);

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
  }

  private buildFeatureEmblem(parentLayer: Container): void {
    this.featureEmblemContainer.visible = false;
    this.featureEmblemContainer.position.set(270, 266);

    const badge = new Graphics();
    badge
      .roundRect(-138, -24, 276, 48, 24)
      .fill({ color: 0x3b050c, alpha: 0.96 })
      .stroke({ width: 2.5, color: 0xffd55a, alpha: 0.95 });
    this.featureEmblemContainer.addChild(badge);

    this.featureSymbolIconContainer.position.set(-106, 0);
    this.featureEmblemContainer.addChild(this.featureSymbolIconContainer);

    this.featureTitleText = new Text({
      text: 'TIGRE DA SORTE',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 15,
        fontWeight: '800',
        fill: 0xffd55a,
        letterSpacing: 0.8,
      },
    });
    this.featureTitleText.anchor.set(0, 0.5);
    this.featureTitleText.position.set(-76, 0);
    this.featureEmblemContainer.addChild(this.featureTitleText);

    parentLayer.addChild(this.featureEmblemContainer);
  }

  private showFeatureEmblem(
    targetSymbol: Exclude<SymbolId, 'WILD' | 'MYSTERY_CARD' | 'BLANK'>
  ): void {
    this.featureSymbolIconContainer.removeChildren().forEach((c) => c.destroy());
    const icon = createSymbolNode(targetSymbol, this.textures, 44, 44);
    icon.scale.set(0.85);
    this.featureSymbolIconContainer.addChild(icon);
    const symName = SYMBOL_DEFS[targetSymbol].name.split(' ')[0].toUpperCase();
    this.featureTitleText.text = `TIGRE DA SORTE · ${symName}`;
    this.featureEmblemContainer.visible = true;
  }

  private buildHudLayer(): void {
    const hudLayer = this.layers.getLayer(LayerZ.HUD);

    const hudSprite = new Sprite(this.textures.hudPanel);
    hudSprite.anchor.set(0.5);
    hudSprite.position.set(this.hudCenterX, this.hudCenterY);
    hudSprite.scale.set(this.hudScale);
    hudLayer.addChild(hudSprite);

    // Marquee bar covering sample baked text ("Full screen win!") cleanly
    const marqueeLeft = this.hudPos(88, 76);
    const marqueeRight = this.hudPos(526, 118);
    const marqueeBg = new Graphics();
    marqueeBg
      .roundRect(
        marqueeLeft.x,
        marqueeLeft.y,
        marqueeRight.x - marqueeLeft.x,
        marqueeRight.y - marqueeLeft.y,
        10
      )
      .fill({ color: 0xa10c19, alpha: 0.98 });
    hudLayer.addChild(marqueeBg);

    const marqueeCenter = this.hudPos(307, 97);
    this.marqueeText = new Text({
      text: 'MULTIPLICADOR ATIVO ATÉ 10X',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 13.5,
        fontWeight: '800',
        fill: 0xffd55a,
        letterSpacing: 0.6,
      },
    });
    this.marqueeText.anchor.set(0.5);
    this.marqueeText.position.set(marqueeCenter.x, marqueeCenter.y);
    hudLayer.addChild(this.marqueeText);

    // Balance / Bet / Win Value Covers aligned to exact PNG pill interiors (preserving left golden icons)
    const pillSpecs = [
      { x1: 104, x2: 212, defaultText: formatBrlCurrency(this.balanceCents), color: 0xffffff, key: 'bal' },
      {
        x1: 254,
        x2: 390,
        defaultText: formatBrlCurrency(BET_LEVELS_CENTS[this.betIndex]),
        color: 0xffffff,
        key: 'bet',
      },
      { x1: 434, x2: 534, defaultText: formatBrlCurrency(0), color: 0xffd55a, key: 'win' },
    ] as const;

    const pillTop = this.hudPos(0, 156).y;
    const pillBot = this.hudPos(0, 188).y;

    for (const spec of pillSpecs) {
      const lx = this.hudPos(spec.x1, 0).x;
      const rx = this.hudPos(spec.x2, 0).x;
      const pillCover = new Graphics();
      pillCover.roundRect(lx, pillTop, rx - lx, pillBot - pillTop, 8).fill(0x5b060d);
      hudLayer.addChild(pillCover);

      const txt = new Text({
        text: spec.defaultText,
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 12.5,
          fontWeight: '700',
          fill: spec.color,
        },
      });
      txt.anchor.set(0.5);
      txt.position.set((lx + rx) * 0.5, (pillTop + pillBot) * 0.5);
      hudLayer.addChild(txt);

      if (spec.key === 'bal') this.balanceText = txt;
      else if (spec.key === 'bet') this.betText = txt;
      else this.winText = txt;
    }

    // Emerald center spin button rotating swirl ring (exact center 310.5, 248 in HUD PNG)
    const spinPos = this.hudPos(310.5, 248);
    this.spinSwirlGfx.position.set(spinPos.x, spinPos.y);
    const spinR = 41 * this.hudScale;
    this.spinSwirlGfx
      .arc(0, 0, spinR, 0, Math.PI * 0.65)
      .stroke({ width: 3.5, color: 0x34d399, alpha: 0.92, cap: 'round' })
      .arc(0, 0, spinR, Math.PI, Math.PI * 1.65)
      .stroke({ width: 3.5, color: 0xfef08a, alpha: 0.85, cap: 'round' });
    hudLayer.addChild(this.spinSwirlGfx);

    // Green active indicator rings around TURBO (133, 245) and AUTO (487, 245)
    const turboPos = this.hudPos(133, 245);
    this.turboRingGfx.position.set(turboPos.x, turboPos.y);
    hudLayer.addChild(this.turboRingGfx);

    const autoPos = this.hudPos(487, 245);
    this.autoRingGfx.position.set(autoPos.x, autoPos.y);
    hudLayer.addChild(this.autoRingGfx);
    this.redrawModeRings();

    // Responsive tactile hit-areas aligned pixel-accurately to all 6 HUD controls
    const minusPos = this.hudPos(212, 248);
    const plusPos = this.hudPos(417, 248);
    const menuPos = this.hudPos(534, 240);

    this.createHudHitButton(hudLayer, turboPos.x, turboPos.y, 34, () => this.toggleTurbo());
    this.createHudHitButton(hudLayer, minusPos.x, minusPos.y, 32, () => this.changeBet(-1));
    this.createHudHitButton(hudLayer, spinPos.x, spinPos.y, 50, () => this.handleSpinPress());
    this.createHudHitButton(hudLayer, plusPos.x, plusPos.y, 32, () => this.changeBet(1));
    this.createHudHitButton(hudLayer, autoPos.x, autoPos.y, 34, () => this.toggleAuto());
    this.createHudHitButton(hudLayer, menuPos.x, menuPos.y, 32, () => this.togglePaytable(true));

    // Top-right 44x44px SOM / MUDO button
    this.buildTopRightSoundButton(hudLayer);
  }

  private buildTopRightSoundButton(hudLayer: Container): void {
    // 44x44px touch target at top-right corner of the 540x960 HUD
    this.soundHudContainer.position.set(504, 34);
    this.soundHudContainer.eventMode = 'static';
    this.soundHudContainer.cursor = 'pointer';

    const bg = new Graphics();
    bg.roundRect(-22, -22, 44, 44, 12)
      .fill({ color: 0x3b050c, alpha: 0.92 })
      .stroke({ width: 1.5, color: 0xfbbf24, alpha: 0.72 });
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

    // Speaker cone
    g.moveTo(-10, -4)
      .lineTo(-4, -4)
      .lineTo(2, -9)
      .lineTo(2, 9)
      .lineTo(-4, 4)
      .lineTo(-10, 4)
      .closePath()
      .fill(color);

    if (!muted) {
      g.arc(3, 0, 5.5, -Math.PI * 0.35, Math.PI * 0.35).stroke({
        width: 2,
        color: 0x34d399,
        cap: 'round',
      });
      g.arc(3, 0, 9.5, -Math.PI * 0.35, Math.PI * 0.35).stroke({
        width: 2,
        color: 0xffd55a,
        cap: 'round',
      });
    } else {
      g.moveTo(5, -5)
        .lineTo(12, 5)
        .moveTo(12, -5)
        .lineTo(5, 5)
        .stroke({ width: 2.2, color: 0xfb7185, cap: 'round' });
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

  private createHudHitButton(
    layer: Container,
    x: number,
    y: number,
    radius: number,
    onTap: () => void
  ): void {
    const hit = new Graphics();
    hit.circle(0, 0, radius).fill({ color: 0xffffff, alpha: 0.001 });
    hit.position.set(x, y);
    hit.hitArea = new Circle(0, 0, radius);
    hit.eventMode = 'static';
    hit.cursor = 'pointer';

    const feedbackRing = new Graphics();
    feedbackRing
      .circle(0, 0, radius - 3)
      .fill({ color: 0xffd55a, alpha: 0.16 })
      .stroke({ width: 2, color: 0xffd55a, alpha: 0.8 });
    feedbackRing.alpha = 0;
    hit.addChild(feedbackRing);

    hit.on('pointerover', () => {
      feedbackRing.alpha = 0.45;
    });
    hit.on('pointerdown', () => {
      feedbackRing.alpha = 1;
    });
    hit.on('pointerup', () => {
      feedbackRing.alpha = 0.35;
    });
    hit.on('pointerupoutside', () => {
      feedbackRing.alpha = 0;
    });
    hit.on('pointerout', () => {
      feedbackRing.alpha = 0;
    });
    hit.on('pointertap', onTap);
    layer.addChild(hit);
  }

  private buildWinOverlayLayer(): void {
    const winLayer = this.layers.getLayer(LayerZ.WIN_OVERLAY);
    this.winOverlayContainer.visible = false;
    this.winOverlayContainer.eventMode = 'static';
    this.winOverlayContainer.cursor = 'pointer';
    this.winOverlayContainer.on('pointertap', () => this.skipRollup());

    const backdrop = new Graphics();
    backdrop.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x160204, alpha: 0.72 });
    this.winOverlayContainer.addChild(backdrop);

    // Official WILD Banner above celebration card
    const wildBanner = new Sprite(this.textures.wildBanner);
    wildBanner.anchor.set(0.5);
    wildBanner.position.set(270, 315);
    wildBanner.scale.set(0.54);
    this.wildBannerSprite = wildBanner;
    this.winOverlayContainer.addChild(wildBanner);

    const card = new Graphics();
    card
      .roundRect(48, 372, 444, 210, 26)
      .fill({ color: 0x3b050c, alpha: 0.96 })
      .stroke({ width: 3.5, color: 0xffd55a, alpha: 0.95 });
    this.winOverlayContainer.addChild(card);

    this.winTierText = new Text({
      text: 'BIG WIN',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 30,
        fontWeight: '800',
        fill: 0xffd55a,
        letterSpacing: 1.2,
      },
    });
    this.winTierText.anchor.set(0.5);
    this.winTierText.position.set(270, 426);
    this.winOverlayContainer.addChild(this.winTierText);

    this.winAmountText = new Text({
      text: 'R$ 0,00',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 38,
        fontWeight: '800',
        fill: 0xffffff,
      },
    });
    this.winAmountText.anchor.set(0.5);
    this.winAmountText.position.set(270, 492);
    this.winOverlayContainer.addChild(this.winAmountText);

    this.winSubHintText = new Text({
      text: 'Toque ou pressione Espaço para pular',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 12,
        fontWeight: '600',
        fill: 0xfde68a,
      },
    });
    this.winSubHintText.anchor.set(0.5);
    this.winSubHintText.position.set(270, 548);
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

    // Synchronized Sound toggle button inside PaytableModal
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

    // 8 symbols (including Carta Misteriosa) arranged cleanly in 2 neat columns x 4 rows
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

      const iconNode = createSymbolNode(def.id, this.textures, 76, 76);
      iconNode.scale.set(0.72);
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

    // Tigre da Sorte explanation box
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

    // Real-mode actions (Depositar PIX + Voltar ao Jogo — NO reload demo credits button)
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
      this.turboRingGfx.circle(0, 0, 22 * this.hudScale).stroke({
        width: 3,
        color: 0x34d399,
        alpha: 0.96,
      });
    }

    this.autoRingGfx.clear();
    if (this.autoMode) {
      this.autoRingGfx.circle(0, 0, 22 * this.hudScale).stroke({
        width: 3,
        color: 0x34d399,
        alpha: 0.96,
      });
    }
  }

  private toggleTurbo(): void {
    this.turboMode = !this.turboMode;
    this.sound.playToggle(this.turboMode);
    this.redrawModeRings();
    this.setMarquee(this.turboMode ? 'MODO TURBO ATIVADO' : 'MODO TURBO DESATIVADO');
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
    this.sound.playClick();
    const nextIdx = Math.max(0, Math.min(BET_LEVELS_CENTS.length - 1, this.betIndex + delta));
    if (nextIdx === this.betIndex) return;
    this.betIndex = nextIdx;
    const betCents = BET_LEVELS_CENTS[this.betIndex];
    this.betText.text = formatBrlCurrency(betCents);
    this.setMarquee(`APOSTA DEFINIDA: ${formatBrlCurrency(betCents)}`);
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
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        this.reelColumns[c]?.getVisibleCellNode(r)?.scale.set(1, 1);
      }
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
      this.setMarquee('SALDO INSUFICIENTE · DEPOSITE VIA PIX');
      this.options.onInsufficientBalance?.();
      return;
    }

    this.engineState = 'SPINNING';
    this.isSpinning = true;
    this.clearWinningHighlights();
    this.clearStickyVisuals();
    this.clearCoins();
    this.featureEmblemContainer.visible = false;
    this.winOverlayContainer.visible = false;
    this.winText.text = formatBrlCurrency(0);
    this.tigerRig?.setMode('spin');

    this.sound.playSpinStart();
    this.setMarquee(this.turboMode ? 'TURBO ATIVO · GIRANDO...' : 'GIRANDO OS ROLOS...');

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
      this.setMarquee('QUASE LÁ! TENSÃO NO 3º ROLO!');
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

      this.tigerRig?.setMode(responseData.isFullScreenWin ? 'bonus10x' : 'win');
      this.sound.playWinFanfare(tier);

      if (responseData.isFullScreenWin) {
        this.shakeIntensity = 9.5;
        this.setMarquee(`10× TELA CHEIA!! +${formatBrlCurrency(winCents)}`);
      } else if (tier === 'BIG_WIN' || tier === 'MEGA_WIN') {
        this.shakeIntensity = 5.5;
        this.setMarquee(`${getWinTierLabel(tier)}! +${formatBrlCurrency(winCents)}`);
      } else if (tier === 'LDW') {
        this.setMarquee(`PRÊMIO NA LINHA +${formatBrlCurrency(winCents)}`);
      } else {
        this.setMarquee(`GANHO DE ${formatBrlCurrency(winCents)}!`);
      }

      if (tier === 'BIG_WIN' || tier === 'MEGA_WIN' || tier === 'FULL_SCREEN') {
        await this.runProgressiveWinOverlay(winCents, betCents, responseData.isFullScreenWin);
      } else {
        await this.runHudOnlyRollup(winCents);
      }

      if (this.destroyed) return;
      this.options.onWinCredited?.(winCents, responseData.newBalanceCents);
    } else {
      this.winText.text = formatBrlCurrency(0);
      this.tigerRig?.setMode('idle');
      this.setMarquee('TENTE NOVAMENTE · BOA SORTE!');
    }

    this.options.onSpinCompleted?.(responseData);

    this.engineState = 'IDLE';
    this.isSpinning = false;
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
        ? 'CARTA MISTERIOSA · MULTIPLICADOR 10X!'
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

      // Chained fast respin with BLANK / WILD / targetSymbol and NO launch anticipation
      this.setMarquee(`TIGRE DA SORTE · RESPIN ${stepIdx}`);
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

    // Clear column row hides at the end while sticky overlay shows locked tiles cleanly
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
          .fill({ color: 0xfbbf24, alpha: 0.1 });
      }
    }

    // 9 sparks burst for every newly locked cell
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
      const durationMs = this.turboMode ? 320 : 620;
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

    // 1. Pulse winning symbols scale (±8.5%)
    const pulseScale = 1 + Math.sin(t * 7.2) * 0.085;
    for (const coord of this.winningCellCoords) {
      const [cStr, rStr] = coord.split('_');
      const c = Number(cStr);
      const r = Number(rStr);
      this.reelColumns[c]?.getVisibleCellNode(r)?.scale.set(pulseScale);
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

      // Outer energy glow + crisp inner beam
      this.paylinesGfx
        .moveTo(pts[0].x, pts[0].y)
        .lineTo(pts[1].x, pts[1].y)
        .lineTo(pts[2].x, pts[2].y)
        .stroke({ width: 9, color, alpha: 0.34, cap: 'round', join: 'round' })
        .moveTo(pts[0].x, pts[0].y)
        .lineTo(pts[1].x, pts[1].y)
        .lineTo(pts[2].x, pts[2].y)
        .stroke({ width: 3.5, color: 0xfef08a, alpha: 0.96, cap: 'round', join: 'round' });

      // Sweeping luminous energy orb from left -> right along the 2 line segments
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

      // Pulsing golden borders around winning cells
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

    // 1. 20 floating golden embers + full-viewport embers
    for (const ember of this.embers) {
      ember.gfx.y -= ember.speedY * deltaMS;
      ember.gfx.x += Math.sin(this.elapsedTime * 1.6 + ember.phase) * ember.driftX * deltaMS;
      if (ember.gfx.y < -12) {
        ember.gfx.y = DESIGN_HEIGHT + 12;
      }
      if (ember.gfx.x < -12) ember.gfx.x = DESIGN_WIDTH + 12;
      else if (ember.gfx.x > DESIGN_WIDTH + 12) ember.gfx.x = -12;
    }

    for (const ember of this.viewportEmbers) {
      ember.gfx.y -= ember.speedY * deltaMS;
      ember.gfx.x += Math.sin(this.elapsedTime * 1.4 + ember.phase) * ember.driftX * deltaMS;
      if (ember.gfx.y < -16) {
        ember.gfx.y = this.viewportH + 16;
      }
      if (ember.gfx.x < -16) ember.gfx.x = this.viewportW + 16;
      else if (ember.gfx.x > this.viewportW + 16) ember.gfx.x = -16;
    }

    // 2. Mascot MeshPlane skeletal rig
    this.tigerRig?.update(deltaMS);

    // 3. Spin emerald swirl ring: slow 0.022 in IDLE -> fast 0.17 during spins
    const swirlStep = this.isSpinning ? 0.17 : 0.022;
    this.spinSwirlAngle += swirlStep * frameFactor;
    this.spinSwirlGfx.rotation = this.spinSwirlAngle;

    // 4. Reel columns physics (anticipation / motionStretch / overshoot)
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

    // 6. Animated payline beams, sweeping energy orb & winning cell pulses
    if (this.activeWinningLines.length > 0) {
      this.paylineAnimTime += deltaMS * 0.001;
      this.drawAnimatedPaylines(this.paylineAnimTime);
    }

    // 7. Progressive rollup counter + 65ms ticks + live Tier Up + Coin Rain
    if (this.rollup.active) {
      this.rollup.elapsedMs += deltaMS;
      const rawProgress = Math.min(1, this.rollup.elapsedMs / Math.max(1, this.rollup.durationMs));
      const eased = 1 - Math.pow(1 - rawProgress, 2.1);
      const nextCents = Math.round(this.rollup.targetCents * eased);
      this.rollup.currentCents = nextCents;
      this.winText.text = formatBrlCurrency(nextCents);

      // 65ms tick cues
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

        // Continuous golden coin fountain with gravity
        this.rollup.coinSpawnAccumMs += deltaMS;
        while (this.rollup.coinSpawnAccumMs >= 55) {
          this.rollup.coinSpawnAccumMs -= 55;
          this.spawnFallingCoin();
        }
      }

      if (rawProgress >= 1) {
        this.winText.text = formatBrlCurrency(this.rollup.targetCents);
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

    // 9. Coin rain update with gravity
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.gfx.x += c.vx * frameFactor;
      c.gfx.y += c.vy * frameFactor;
      c.vy += 0.28 * frameFactor; // Gravity acceleration
      c.phase += c.rotSpeed * frameFactor;
      c.gfx.scale.x = Math.cos(c.phase);
      if (c.gfx.y > DESIGN_HEIGHT + 30) {
        c.gfx.destroy();
        this.coins.splice(i, 1);
      }
    }

    // 10. Damped camera screen shake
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
