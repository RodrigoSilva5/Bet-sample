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
import {
  EnvelopeSpriteSequenceResult,
  extractSpriteAtlasComponents,
  processCombinedTigerSheets2x3,
  processEnvelopeSpriteSheet3x3,
  processGameAssetTexture,
  processSymbolSpriteSheet2x4,
  TigerSpriteSequenceResult,
} from './AssetProcessor';
import {
  ASSET_URLS,
  BET_LEVELS_CENTS,
  DESIGN_HEIGHT,
  DESIGN_WIDTH,
  ENVELOPE_SPRITESHEET_URL,
  formatBrlCurrency,
  PAYLINES,
  REEL_PHYSICS,
  SYMBOL_DEFS,
  SYMBOLS_SPRITESHEET_URL,
  TIGER_IDLE_SHEET_URL,
  TIGER_TEASE_WIN_SHEET_URL,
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
import { TigerFrameSet, TigerSkeletonRig } from './TigerSkeletonRig';
import {
  FortuneTigerEngineOptions,
  Matrix3x3,
  MysteryRevealInfo,
  SlotEngineState,
  SpinApiResponse,
  SpinHistoryEntry,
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

interface SakuraPetalParticle {
  sprite: Sprite;
  vx: number;
  vy: number;
  rotSpeed: number;
  swayPhase: number;
  swayAmp: number;
  baseScaleX: number;
  tumbleSpeed: number;
  maxDropY: number;
}

interface BezierEnergyOrb {
  p0: { x: number; y: number };
  p1: { x: number; y: number };
  p2: { x: number; y: number };
  elapsedMs: number;
  durationMs: number;
  delayMs: number;
  impactFired: boolean;
  head: Sprite;
  trail: Sprite[];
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
  private sakuraPetals: SakuraPetalParticle[] = [];
  private sparks: SparkParticle[] = [];
  private coins: CoinParticle[] = [];
  private coinBursts: CoinBurstFx[] = [];
  private bezierOrbs: BezierEnergyOrb[] = [];

  // Mascot & Temple Arch Frame
  private tigerRig: TigerSkeletonRig | null = null;
  private tigerSequence: TigerSpriteSequenceResult | null = null;
  private envelopeSequence: EnvelopeSpriteSequenceResult | null = null;
  private tigerFrameSet: TigerFrameSet | null = null;
  private templeFrameInnerRect = { x: 0.062, y: 0.067, w: 0.87, h: 0.786 };
  private frameBannerCenterYRatio = 0.9276;
  private frameBounds = { x: -2, y: 254, w: DESIGN_WIDTH + 4, h: 442 };
  private footerTopY = 694;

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

  // Floating 3D gold win rollup directly over winning reels (no dark box!)
  private gridWinCalloutContainer = new Container();
  private gridWinGlowSprite: Sprite | null = null;
  private gridWinCalloutLabel!: Text;
  private gridWinCalloutValue!: Text;

  // HUD controls & readouts
  private marqueeText!: Text;
  private marqueeIdleEnabled = true;
  private marqueeIdleIndex = 0;
  private marqueeIdlePhaseMs = 0;
  private marqueeScrollMode = false;
  private marqueeRibbonCy = 708;
  private readonly marqueeIdleMessages: ReadonlyArray<{ text: string; color: number }> = [
    { text: 'Ganhe até 2.500x!', color: 0x5ce6b8 },
    { text: 'Multiplicador 10x na tela cheia!', color: 0x5ce6b8 },
    { text: 'Rodadas no Recurso Tigre!', color: 0xffe066 },
    { text: 'Carta Misteriosa revela símbolos iguais!', color: 0x5ce6b8 },
  ];
  private balanceText!: Text;
  private betText!: Text;
  private winText!: Text;
  private winLabelText!: Text;
  private winShieldIcon!: Container;
  private radialGlowTexture: Texture | null = null;
  private spinSwirlTexture: Texture | null = null;
  private sakuraPetalTexture: Texture | null = null;
  private sakuraPetalTextures: Texture[] = [];
  private energyOrbTexture: Texture | null = null;
  private spinBtnContainer = new Container();
  private spinSwirlSprite: Sprite | null = null;
  private spinArrowsSprite: Sprite | null = null;
  private spinCorePulseGfx = new Graphics();
  private minusBtnContainer!: Container;
  private plusBtnContainer!: Container;
  private turboBtnContainer!: Container;
  private turboRingGfx = new Graphics();
  private autoBtnContainer!: Container;
  private autoRingGfx = new Graphics();
  private menuSoundBtnBg = new Graphics();
  private menuSoundBtnLabel!: Text;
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

  // Modals: Paytable, Quick Menu (≡), Round History (Troféu)
  private paytableModalContainer = new Container();
  private menuModalContainer = new Container();
  private historyModalContainer = new Container();
  private historyRowsContainer = new Container();
  private historyEmptyText!: Text;
  private spinHistory: SpinHistoryEntry[] = [];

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
  private menuOpen = false;
  private historyOpen = false;
  private elapsedTime = 0;
  private shakeIntensity = 0;
  private baseSceneX = 0;
  private baseSceneY = 0;

  // Edge-to-edge 9:16 Stage Grid Geometry (Side columns: 22px each, Reels: 496x408)
  private gridCenterX = 270;
  private gridCenterY = 482;
  private gridWinW = 496;
  private gridWinH = 408;
  private reelCenterX = 270;
  private reelCenterY = 482;
  private colWidth = 496 / 3;
  private rowHeight = 408 / 3;

  constructor(host: HTMLElement, options: FortuneTigerEngineOptions = {}) {
    this.host = host;
    this.options = options;
    this.balanceCents = Math.max(0, Math.round(options.initialBalanceCents ?? 0));
    this.sound = new SoundEngine(options.soundEnabled);

    const requestedBet = options.initialBetCents ?? 1000;
    const foundIdx = BET_LEVELS_CENTS.indexOf(requestedBet);
    this.betIndex = foundIdx >= 0 ? foundIdx : 2;
    this.spinHistory = [...(options.initialHistory ?? [])].slice(0, 20);
  }

  private async initPixiAppWithFallback(app: Application, initW: number, initH: number): Promise<void> {
    const attempts: Array<Parameters<Application['init']>[0]> = [
      {
        width: initW,
        height: initH,
        backgroundColor: 0x160205,
        antialias: true,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        preference: 'webgl',
      },
      {
        width: initW,
        height: initH,
        backgroundColor: 0x160205,
        antialias: false,
        autoDensity: true,
        resolution: 1,
        preference: 'webgl',
      },
      {
        width: initW,
        height: initH,
        backgroundColor: 0x160205,
        antialias: false,
        autoDensity: true,
        resolution: 1,
      },
    ];

    let lastErr: unknown = null;
    for (const cfg of attempts) {
      try {
        await Promise.race([
          app.init(cfg),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('RENDERER_INIT: Renderer init timed out')), 6000)
          ),
        ]);
        return;
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(
      `RENDERER_INIT: ${lastErr instanceof Error ? lastErr.message : 'Unable to initialize PixiJS renderer'}`
    );
  }

  public async init(): Promise<void> {
    if (this.destroyed || this.initialized || this.initializing) return;
    this.initializing = true;

    const app = new Application();
    try {
      const rect = this.host.getBoundingClientRect();
      const initW = Math.max(300, Math.round(rect.width) || DESIGN_WIDTH);
      const initH = Math.max(420, Math.round(rect.height) || DESIGN_HEIGHT);

      this.options.onLoadProgress?.(5);
      await this.initPixiAppWithFallback(app, initW, initH);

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
      this.options.onLoadProgress?.(12);

      // Load and cleanly process all game assets into GPU textures
      const assetTasks: Array<{
        key: keyof typeof ASSET_URLS;
        mode: Parameters<typeof processGameAssetTexture>[1];
        optional?: boolean;
      }> = [
        { key: 'mysteryCard', mode: 'symbolStrictOuter' },
        { key: 'skyBackdrop', mode: 'skyBackdrop', optional: true },
        { key: 'sakuraCorners', mode: 'sakuraBranches', optional: true },
        { key: 'templeRoof', mode: 'templeRoof' },
        { key: 'gradesColunasFrame', mode: 'gradesColunasFrame' },
        { key: 'crimsonFooterUi', mode: 'crimsonFooterPanelOnly', optional: true },
        { key: 'tigerSpinSphere', mode: 'symbolStrictOuter' },
        { key: 'spinArrows', mode: 'spinArrows', optional: true },
        { key: 'winHalo', mode: 'winHalo', optional: true },
        { key: 'coinBurst', mode: 'coinBurst', optional: true },
      ];

      const totalTasks = assetTasks.length + 4;
      let completedTasks = 0;
      const trackTask = <T>(promise: Promise<T>): Promise<T> =>
        promise.finally(() => {
          completedTasks++;
          if (!this.destroyed) {
            const pct = 12 + Math.round((completedTasks / totalTasks) * 82);
            this.options.onLoadProgress?.(Math.min(94, pct));
          }
        });

      const [loaded, symbolTextures, tigerSeq, envSeq, petalTextures] = await Promise.all([
        Promise.all(
          assetTasks.map(({ key, mode, optional }) =>
            trackTask(
              processGameAssetTexture(ASSET_URLS[key], mode)
                .then((res) => ({ key, res }))
                .catch((err) => {
                  if (optional) {
                    return { key, res: null };
                  }
                  throw new Error(
                    `ASSET_LOAD: ${err instanceof Error ? err.message : `Failed loading ${key}`}`
                  );
                })
            )
          )
        ),
        trackTask(
          processSymbolSpriteSheet2x4(SYMBOLS_SPRITESHEET_URL).catch((err) => {
            throw new Error(
              `ASSET_LOAD: ${err instanceof Error ? err.message : 'Failed loading symbol sheet'}`
            );
          })
        ),
        trackTask(
          processCombinedTigerSheets2x3(TIGER_IDLE_SHEET_URL, TIGER_TEASE_WIN_SHEET_URL).catch(
            (err) => {
              throw new Error(
                `ASSET_LOAD: ${err instanceof Error ? err.message : 'Failed loading Tiger sheets'}`
              );
            }
          )
        ),
        trackTask(
          processEnvelopeSpriteSheet3x3(ENVELOPE_SPRITESHEET_URL).catch(() => ({
            textures: [],
            width: 120,
            height: 150,
          }))
        ),
        trackTask(extractSpriteAtlasComponents(ASSET_URLS.sakuraPetals, 160)),
      ]);

      if (this.destroyed) {
        for (const item of loaded) item.res?.texture.destroy(true);
        for (const tex of Object.values(symbolTextures)) tex.destroy(true);
        for (const tex of tigerSeq.textures) tex.destroy(true);
        for (const tex of envSeq.textures) tex.destroy(true);
        for (const tex of petalTextures) tex.destroy(true);
        app.destroy({ removeView: true }, { children: true });
        this.app = null;
        return;
      }

      this.sakuraPetalTextures = petalTextures;

      for (const { key, res } of loaded) {
        if (!res) continue;
        this.textures[key] = res.texture;
        if (key === 'gradesColunasFrame') {
          if (res.innerRect) this.templeFrameInnerRect = res.innerRect;
          if (typeof res.bannerCenterYRatio === 'number') {
            this.frameBannerCenterYRatio = res.bannerCenterYRatio;
          }
        }
      }
      Object.assign(this.textures, symbolTextures);

      this.tigerSequence = tigerSeq;
      this.envelopeSequence = envSeq;
      const baseFrame = tigerSeq.textures[0];
      this.tigerFrameSet = {
        idle: tigerSeq.textures.slice(0, 6),
        tease: tigerSeq.textures.slice(6, 9),
        win: tigerSeq.textures.slice(9, 12),
        envelopeFrames: envSeq.textures,
        width: tigerSeq.width,
        height: tigerSeq.height,
        waistYRatio: tigerSeq.waistYRatio,
        envelopeNorm: tigerSeq.envelopeNorm,
        envelopeWidth: envSeq.width,
        envelopeHeight: envSeq.height,
      };
      this.textures.tigerMascot = baseFrame;

      this.options.onLoadProgress?.(96);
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
      this.buildMenuModalLayer();
      this.buildHistoryModalLayer();

      this.resizeStage();
      this.resizeObserver = new ResizeObserver(() => this.resizeStage());
      this.resizeObserver.observe(this.host);

      window.addEventListener('keydown', this.handleKeyDown);

      app.ticker.add((ticker) => {
        this.onTick(ticker.deltaMS);
      });

      this.initialized = true;
      this.options.onLoadProgress?.(100);
      this.syncSoundVisuals();
      this.syncBetButtonsState();
      this.refitHudTexts();
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        void document.fonts.ready.then(() => {
          if (!this.destroyed) {
            this.refitHudTexts();
          }
        });
      }
    } catch (err) {
      try {
        app.destroy({ removeView: true }, { children: true });
      } catch {
        // Ignore cleanup errors if renderer never initialized
      }
      this.app = null;
      throw err;
    } finally {
      this.initializing = false;
    }
  }

  private refitHudTexts(): void {
    this.setFittedText(this.balanceText, formatBrlCurrency(this.balanceCents), 120);
    this.setFittedText(this.betText, formatBrlCurrency(BET_LEVELS_CENTS[this.betIndex]), 104);
    this.updateWinPillDisplay(this.rollup.active ? this.rollup.currentCents : 0);
    if (this.marqueeText && !this.marqueeScrollMode) {
      this.setFittedText(this.marqueeText, this.marqueeText.text, 412);
    }
  }

  public setBalanceCents(nextBalanceCents: number): void {
    this.balanceCents = Math.max(0, Math.round(nextBalanceCents));
    if (this.balanceText && !this.destroyed) {
      this.setFittedText(this.balanceText, formatBrlCurrency(this.balanceCents), 120);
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
    this.clearBezierOrbs();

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

    for (const tex of [
      this.radialGlowTexture,
      this.spinSwirlTexture,
      this.sakuraPetalTexture,
      this.energyOrbTexture,
    ]) {
      if (tex) {
        try {
          tex.destroy(true);
        } catch {
          // Ignore
        }
      }
    }
    this.radialGlowTexture = null;
    this.spinSwirlTexture = null;
    this.sakuraPetalTexture = null;
    this.energyOrbTexture = null;

    for (const tex of this.sakuraPetalTextures) {
      try {
        tex.destroy(true);
      } catch {
        // Ignore
      }
    }
    this.sakuraPetalTextures = [];

    if (this.tigerSequence) {
      for (const tex of this.tigerSequence.textures) {
        try {
          tex.destroy(true);
        } catch {
          // Ignore
        }
      }
      this.tigerSequence = null;
    }

    if (this.envelopeSequence) {
      for (const tex of this.envelopeSequence.textures) {
        try {
          tex.destroy(true);
        } catch {
          // Ignore
        }
      }
      this.envelopeSequence = null;
    }
    this.tigerFrameSet = null;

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
    this.sakuraPetals = [];
    this.viewportEmbers = [];
    this.sparks = [];
    this.coins = [];
    this.coinBursts = [];
    this.bezierOrbs = [];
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

    if (e.code === 'Escape') {
      if (this.paytableOpen) {
        e.preventDefault();
        this.togglePaytable(false);
        return;
      }
      if (this.menuOpen) {
        e.preventDefault();
        this.toggleMenu(false);
        return;
      }
      if (this.historyOpen) {
        e.preventDefault();
        this.toggleHistory(false);
        return;
      }
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (this.rollup.active) {
        this.skipRollup();
      } else if (!this.paytableOpen && !this.menuOpen && !this.historyOpen && !this.isSpinning) {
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
    for (let i = 0; i < 14; i++) {
      const ember = new Graphics();
      const radius = 1.4 + (i % 3) * 0.9;
      ember
        .circle(0, 0, radius)
        .fill({ color: i % 2 === 0 ? 0xffd55a : 0xfb923c, alpha: 0.36 });
      ember.position.set(((i * 97) % 1200) + 20, 480 + ((i * 73) % 420));
      this.viewportBgContainer.addChild(ember);
      this.viewportEmbers.push({
        gfx: ember,
        speedY: 0.014 + (i % 4) * 0.006,
        driftX: ((i % 3) - 1) * 0.01 + 0.004,
        phase: i * 0.85,
      });
    }
  }

  private drawViewportBackdrop(w: number, h: number): void {
    const g = this.viewportBgGfx;
    g.clear();

    // Seamless full-bleed 20:9 mobile backdrop: sky-blue top half & deep ruby-crimson bottom half
    const skySplitY = Math.round(h * 0.44);
    const topSkyGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x5caaf5 },
        { offset: 0.55, color: 0x7dc2fa },
        { offset: 1, color: 0xaad9fd },
      ],
    });
    g.rect(0, 0, w, skySplitY).fill(topSkyGrad);

    const botRubyGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x6b0608 },
        { offset: 0.55, color: 0x4b0406 },
        { offset: 1, color: 0x2a0204 },
      ],
    });
    g.rect(0, skySplitY, w, h - skySplitY).fill(botRubyGrad);

    for (let i = 0; i < this.viewportEmbers.length; i++) {
      const ember = this.viewportEmbers[i];
      if (ember.gfx.x > w || ember.gfx.y > h || ember.gfx.y < skySplitY) {
        ember.gfx.position.set(
          (i * 97) % Math.max(1, w),
          skySplitY + ((i * 73) % Math.max(1, h - skySplitY))
        );
      }
    }
  }

  private getSmoothRadialGlowTexture(): Texture {
    if (this.radialGlowTexture) return this.radialGlowTexture;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
      grad.addColorStop(0, 'rgba(255, 251, 204, 0.96)');
      grad.addColorStop(0.32, 'rgba(255, 222, 89, 0.72)');
      grad.addColorStop(0.68, 'rgba(245, 158, 11, 0.28)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    this.radialGlowTexture = Texture.from(canvas);
    return this.radialGlowTexture;
  }

  private getSpinSwirlTexture(): Texture {
    if (this.spinSwirlTexture) return this.spinSwirlTexture;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const cx = size * 0.5;
      const cy = size * 0.5;
      // Soft rotating jade-gold double-crescent shimmer inside emerald Spin sphere
      for (let i = 0; i < 2; i++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(i * Math.PI);
        const grad = ctx.createRadialGradient(14, -14, 2, 10, -10, 44);
        grad.addColorStop(0, 'rgba(255, 248, 185, 0.78)');
        grad.addColorStop(0.45, 'rgba(110, 231, 183, 0.42)');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(10, -10, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    this.spinSwirlTexture = Texture.from(canvas);
    return this.spinSwirlTexture;
  }

  private getSakuraPetalTexture(): Texture {
    if (this.sakuraPetalTexture) return this.sakuraPetalTexture;
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.translate(size * 0.5, size * 0.5);
      ctx.rotate(-0.35);
      const grad = ctx.createLinearGradient(-10, -10, 10, 10);
      grad.addColorStop(0, 'rgba(255, 224, 236, 0.96)');
      grad.addColorStop(0.6, 'rgba(249, 168, 212, 0.9)');
      grad.addColorStop(1, 'rgba(244, 114, 182, 0.8)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.bezierCurveTo(10, -7, 9, 7, 0, 11);
      ctx.bezierCurveTo(-9, 7, -10, -7, 0, -11);
      ctx.fill();
    }
    this.sakuraPetalTexture = Texture.from(canvas);
    return this.sakuraPetalTexture;
  }

  private getEnergyOrbTexture(): Texture {
    if (this.energyOrbTexture) return this.energyOrbTexture;
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const half = size * 0.5;
      const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
      grad.addColorStop(0, 'rgba(255, 255, 240, 1)');
      grad.addColorStop(0.24, 'rgba(255, 232, 125, 0.95)');
      grad.addColorStop(0.55, 'rgba(245, 158, 11, 0.62)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    this.energyOrbTexture = Texture.from(canvas);
    return this.energyOrbTexture;
  }

  private buildBackgroundLayer(): void {
    const bgLayer = this.layers.getLayer(LayerZ.BACKGROUND);

    // Compact 3x3 reel + integrated red banner frame (~15-18% tighter vertical reel height)
    const frameTex = this.textures.gradesColunasFrame ?? this.textures.templeArchFrame;
    if (frameTex) {
      const targetW = DESIGN_WIDTH + 4;
      const frameH = 442;
      const frameBottomY = 696;
      this.frameBounds = {
        x: (DESIGN_WIDTH - targetW) * 0.5,
        y: frameBottomY - frameH,
        w: targetW,
        h: frameH,
      };
      this.footerTopY = frameBottomY - 2;
    }

    // 1. Base ruby-crimson stage underneath reels/HUD (with downward bleed for 20:9 screens)
    const baseRect = new Graphics();
    baseRect.rect(0, 230, DESIGN_WIDTH, DESIGN_HEIGHT + 120).fill(0x5a0606);
    bgLayer.addChild(baseRect);

    // 2. Top Header: Sky Blue + Painted Clouds extended upward above y=0 for seamless 20:9 mobile bleed
    const corniceY = this.frameBounds.y + this.frameBounds.h * this.templeFrameInnerRect.y;
    const skyClipH = Math.max(276, corniceY + 18);
    const skyClipMask = new Graphics();
    skyClipMask.rect(0, -320, DESIGN_WIDTH, skyClipH + 320).fill(0xffffff);
    bgLayer.addChild(skyClipMask);

    const skyContainer = new Container();
    skyContainer.mask = skyClipMask;
    bgLayer.addChild(skyContainer);

    const skyGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0x5caaf5 },
        { offset: 0.68, color: 0x8bc9fa },
        { offset: 1, color: 0xbbe1fe },
      ],
    });
    const skyBase = new Graphics();
    skyBase.rect(0, -320, DESIGN_WIDTH, skyClipH + 330).fill(skyGrad);
    skyContainer.addChild(skyBase);

    const skyTex = this.textures.skyBackdrop;
    if (skyTex) {
      const skySprite = new Sprite(skyTex);
      skySprite.anchor.set(0.5, 0);
      const scale = Math.max(
        DESIGN_WIDTH / Math.max(1, skyTex.width),
        (skyClipH + 28) / Math.max(1, skyTex.height)
      );
      skySprite.scale.set(scale);
      skySprite.position.set(DESIGN_WIDTH * 0.5, -18);
      skySprite.alpha = 0.98;
      skyContainer.addChild(skySprite);
    }

    // Warm golden ambient embers floating over lower temple/footer area (never dark specks in sky)
    for (let i = 0; i < 10; i++) {
      const ember = new Graphics();
      const radius = 1.3 + (i % 3) * 0.75;
      ember
        .circle(0, 0, radius)
        .fill({ color: i % 2 === 0 ? 0xffd55a : 0xfef08a, alpha: 0.42 });
      ember.position.set((i * 53) % DESIGN_WIDTH, 280 + ((i * 87) % (DESIGN_HEIGHT - 280)));
      bgLayer.addChild(ember);
      this.embers.push({
        gfx: ember,
        speedY: 0.016 + (i % 5) * 0.007,
        driftX: ((i % 3) - 1) * 0.01 + 0.004,
        phase: i * 0.68,
      });
    }
  }

  private buildMascotAndPagodaLayers(): void {
    const mascotBgLayer = this.layers.getLayer(LayerZ.MASCOT);
    const mascotFgLayer = this.layers.getLayer(LayerZ.MASCOT_FOREGROUND);
    const reelTopY = this.frameBounds.y + this.frameBounds.h * this.templeFrameInnerRect.y;
    const corniceTopY = Math.max(this.frameBounds.y + 6, reelTopY - 12);

    // 1. Compacted emerald temple roof & red archway resting cleanly above the gold cornice bar
    const roofTex = this.textures.templeRoof;
    if (roofTex) {
      const roofSprite = new Sprite(roofTex);
      roofSprite.anchor.set(0.5, 1);
      const targetRoofW = DESIGN_WIDTH + 22;
      const naturalRoofH = roofTex.height * (targetRoofW / Math.max(1, roofTex.width));
      const compactRoofH = Math.min(208, Math.round(naturalRoofH * 0.72));
      roofSprite.width = targetRoofW;
      roofSprite.height = compactRoofH;
      roofSprite.position.set(DESIGN_WIDTH * 0.5, corniceTopY + 11);
      mascotBgLayer.addChild(roofSprite);
    }

    // 2. Top corner cherry blossom trees framing the upper sky & roof eaves
    const sakuraTex = this.textures.sakuraCorners;
    if (sakuraTex) {
      const sakuraSprite = new Sprite(sakuraTex);
      sakuraSprite.anchor.set(0.5, 0);
      const sScale = (DESIGN_WIDTH + 8) / Math.max(1, sakuraTex.width);
      sakuraSprite.scale.set(sScale);
      sakuraSprite.position.set(DESIGN_WIDTH * 0.5, 0);
      mascotBgLayer.addChild(sakuraSprite);
    }

    // 3. Enlarged 12-frame Tiger Mascot + animated striped tail filling the archway interior cleanly,
    // with sunglasses rising near the inner gold arch and front paw resting atop the gold cornice bar.
    const seq = this.tigerSequence;
    const frameSource = this.tigerFrameSet ?? this.textures.tigerMascot;
    const desiredAboveWaistH = Math.min(170, Math.max(162, corniceTopY * 0.61));
    const rawWaistH = seq ? seq.height * seq.waistYRatio : 300;
    const tigerScale = desiredAboveWaistH / Math.max(1, rawWaistH);

    this.tigerRig = new TigerSkeletonRig(frameSource, 262, reelTopY - 4, tigerScale);

    // Clip cleanly along the top edge of the gold cornice bar so the front paw never covers Row 0 symbols
    const tigerClip = new Graphics();
    tigerClip.rect(0, -140, DESIGN_WIDTH, reelTopY + 135).fill(0xffffff);
    mascotFgLayer.addChild(tigerClip);
    this.tigerRig.mask = tigerClip;
    mascotFgLayer.addChild(this.tigerRig);

    // 4. Falling cherry blossom petals from the real painted petal sprite atlas
    const petalPool =
      this.sakuraPetalTextures.length > 0
        ? this.sakuraPetalTextures
        : [this.getSakuraPetalTexture()];
    const petalClip = new Graphics();
    petalClip.rect(0, -40, DESIGN_WIDTH, reelTopY + 42).fill(0xffffff);
    mascotFgLayer.addChild(petalClip);

    const petalLayer = new Container();
    petalLayer.mask = petalClip;
    mascotFgLayer.addChild(petalLayer);

    const petalDropMaxY = Math.max(240, reelTopY + 6);
    for (let i = 0; i < 18; i++) {
      const tex = petalPool[i % petalPool.length];
      const p = new Sprite(tex);
      p.anchor.set(0.5);
      const targetPx = 11 + (i % 5) * 3.2;
      const baseScale = targetPx / Math.max(1, Math.max(tex.width, tex.height));
      p.scale.set(baseScale);
      p.alpha = 0.72 + (i % 3) * 0.09;
      p.rotation = ((i * 57) % 360) * (Math.PI / 180);
      p.position.set(
        ((i * 73 + 25) % (DESIGN_WIDTH - 24)) + 12,
        -24 + ((i * 41) % Math.max(90, petalDropMaxY))
      );
      petalLayer.addChild(p);
      this.sakuraPetals.push({
        sprite: p,
        vx: -0.011 - (i % 3) * 0.007,
        vy: 0.02 + (i % 4) * 0.0085,
        rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.0014 + (i % 3) * 0.0007),
        swayPhase: i * 1.15,
        swayAmp: 0.014 + (i % 3) * 0.007,
        baseScaleX: baseScale,
        tumbleSpeed: 1.6 + (i % 4) * 0.45,
        maxDropY: petalDropMaxY,
      });
    }
  }

  private buildReelsAndGridLayers(): void {
    const reelsLayer = this.layers.getLayer(LayerZ.REELS);
    const maskLayer = this.layers.getLayer(LayerZ.REEL_MASK);
    const gridLayer = this.layers.getLayer(LayerZ.GRID_FRAME);
    const paylinesLayer = this.layers.getLayer(LayerZ.PAYLINES);

    // Align 3x3 reels precisely to the transparent center window of the 3D templeArchFrame
    const ir = this.templeFrameInnerRect;
    const startX = this.frameBounds.x + ir.x * this.frameBounds.w;
    const startY = this.frameBounds.y + ir.y * this.frameBounds.h;
    this.gridWinW = ir.w * this.frameBounds.w;
    this.gridWinH = ir.h * this.frameBounds.h;
    this.gridCenterX = startX + this.gridWinW * 0.5;
    this.gridCenterY = startY + this.gridWinH * 0.5;
    this.reelCenterX = this.gridCenterX;
    this.reelCenterY = this.gridCenterY;
    this.colWidth = this.gridWinW / 3;
    this.rowHeight = this.gridWinH / 3;

    // 1. Official warm sandy-beige reel background (#DEC1A2 -> #D7B694 -> #C79E77)
    const sandyBgGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xdec1a2 },
        { offset: 0.5, color: 0xd7b694 },
        { offset: 1, color: 0xc79e77 },
      ],
    });
    const wellBg = new Graphics();
    wellBg.rect(startX, startY, this.gridWinW, this.gridWinH).fill(sandyBgGrad);
    reelsLayer.addChild(wellBg);

    // 2. Mask placed cleanly in maskLayer so only 3x3 reel window renders (0px leak above cornice)
    const reelMask = new Graphics();
    reelMask.rect(startX, startY, this.gridWinW, this.gridWinH).fill(0xffffff);
    maskLayer.addChild(reelMask);

    const maskedReelsContainer = new Container();
    maskedReelsContainer.mask = reelMask;
    reelsLayer.addChild(maskedReelsContainer);

    // Fallback thin vertical dividers only if isolated frame with built-in 3D dividers is unavailable
    if (!this.textures.gradesColunasFrame) {
      const dividersGfx = new Graphics();
      for (let divIdx = 1; divIdx <= 2; divIdx++) {
        const dx = startX + divIdx * this.colWidth;
        dividersGfx
          .beginPath()
          .moveTo(dx, startY)
          .lineTo(dx, startY + this.gridWinH)
          .stroke({ width: 5, color: 0xb8860b, alpha: 0.85 })
          .beginPath()
          .moveTo(dx - 0.8, startY)
          .lineTo(dx - 0.8, startY + this.gridWinH)
          .stroke({ width: 1.4, color: 0xfef3c7, alpha: 0.72 });
      }
      maskedReelsContainer.addChild(dividersGfx);
    }

    // Soft circular win halos BEHIND winning symbols inside clipped reel window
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

    // 3. Cylindrical depth inner top & bottom shading inside beige reel columns (opacity ~0.20 - 0.24)
    const innerShadowGfx = new Graphics();
    const topShadow = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(66, 24, 4, 0.25)' },
        { offset: 0.55, color: 'rgba(66, 24, 4, 0.10)' },
        { offset: 1, color: 'rgba(66, 24, 4, 0)' },
      ],
    });
    const botShadow = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 'rgba(66, 24, 4, 0)' },
        { offset: 0.45, color: 'rgba(66, 24, 4, 0.10)' },
        { offset: 1, color: 'rgba(66, 24, 4, 0.24)' },
      ],
    });
    innerShadowGfx.rect(startX, startY, this.gridWinW, 28).fill(topShadow);
    innerShadowGfx.rect(startX, startY + this.gridWinH - 26, this.gridWinW, 26).fill(botShadow);
    reelsLayer.addChild(innerShadowGfx);

    // 4. Isolated 3x3 frame with thick 3D gold vertical dividers, warm numbered side pillars & bottom banner
    const frameTex = this.textures.gradesColunasFrame ?? this.textures.templeArchFrame;
    if (frameTex) {
      const frameSprite = new Sprite(frameTex);
      frameSprite.position.set(this.frameBounds.x, this.frameBounds.y);
      frameSprite.width = this.frameBounds.w;
      frameSprite.height = this.frameBounds.h;
      gridLayer.addChild(frameSprite);
    } else {
      this.buildSideColumnsAndFrame(gridLayer, 22, startY, this.gridWinH);
      this.buildPaylineNumberMarkers(gridLayer, 22, startY);
    }

    // 5. Compact Gold Trophy history button tucked neatly at bottom-right corner of grid
    this.buildGridTrophyButton(gridLayer, startY + this.gridWinH - 14);

    // Sticky locked cells layer & golden sticky frames
    gridLayer.addChild(this.stickySpritesLayer);
    gridLayer.addChild(this.stickyFramesGfx);

    // Pulsing amber/gold suspense frame around Column 3
    this.suspenseFrameGfx.visible = false;
    gridLayer.addChild(this.suspenseFrameGfx);

    // Keep featureEmblemContainer invisible (status communicated cleanly via crimson ticker)
    this.buildFeatureEmblem(gridLayer);

    // Winning payline subtle glow & cell highlights (strictly inside reel box)
    const paylineMask = new Graphics();
    paylineMask.rect(startX, startY, this.gridWinW, this.gridWinH).fill(0xffffff);
    paylinesLayer.addChild(paylineMask);
    this.paylinesGfx.mask = paylineMask;
    paylinesLayer.addChild(this.paylinesGfx);

    // Floating 3D golden win callout directly over the winning symbols (no dark box)
    this.buildGridWinCallout(paylinesLayer);
  }

  private buildSideColumnsAndFrame(
    gridLayer: Container,
    sideColW: number,
    startY: number,
    gridH: number
  ): void {
    const colGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 1, y: 0 },
      colorStops: [
        { offset: 0, color: 0x540404 },
        { offset: 0.35, color: 0xb91c1c },
        { offset: 0.6, color: 0xdc2626 },
        { offset: 1, color: 0x5c0505 },
      ],
    });
    const goldRingGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 1, y: 0 },
      colorStops: [
        { offset: 0, color: 0x92400e },
        { offset: 0.45, color: 0xffe082 },
        { offset: 0.72, color: 0xf59e0b },
        { offset: 1, color: 0x78350f },
      ],
    });
    const trimGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xfff59d },
        { offset: 0.48, color: 0xffb300 },
        { offset: 1, color: 0xa16207 },
      ],
    });

    const g = new Graphics();

    g.rect(0, startY - 6, DESIGN_WIDTH, 6.5)
      .fill(trimGrad)
      .stroke({ width: 1, color: 0x451a03, alpha: 0.8 });
    g.rect(0, startY + gridH - 0.5, DESIGN_WIDTH, 6)
      .fill(trimGrad)
      .stroke({ width: 1, color: 0x451a03, alpha: 0.8 });

    for (const x of [0, DESIGN_WIDTH - sideColW]) {
      g.rect(x, startY - 4, sideColW, gridH + 8)
        .fill(colGrad)
        .stroke({ width: 1, color: 0x3e1204, alpha: 0.85 });

      const innerEdgeX = x === 0 ? sideColW - 1.2 : x + 1.2;
      g.beginPath()
        .moveTo(innerEdgeX, startY)
        .lineTo(innerEdgeX, startY + gridH)
        .stroke({ width: 2, color: 0xffd54f, alpha: 0.92 });

      for (const ringY of [startY - 3, startY + gridH * 0.5 - 4, startY + gridH - 7]) {
        g.beginPath()
          .roundRect(x - 1, ringY, sideColW + 2, 9, 4)
          .fill(goldRingGrad)
          .stroke({ width: 1, color: 0x451a03, alpha: 0.82 });
      }
    }

    gridLayer.addChild(g);
  }

  private buildPaylineNumberMarkers(
    gridLayer: Container,
    sideColW: number,
    startY: number
  ): void {
    // Exact PG Soft Fortune Tiger layout: Left (top->bottom): 4, 2, 1, 3, 5 | Right (top->bottom): 5, 2, 1, 3, 4
    const leftNums: Array<{ num: string; y: number }> = [
      { num: '4', y: startY + this.rowHeight * 0.22 },
      { num: '2', y: startY + this.rowHeight * 0.58 },
      { num: '1', y: startY + this.rowHeight * 1.5 },
      { num: '3', y: startY + this.rowHeight * 2.42 },
      { num: '5', y: startY + this.rowHeight * 2.78 },
    ];
    const rightNums: Array<{ num: string; y: number }> = [
      { num: '5', y: startY + this.rowHeight * 0.22 },
      { num: '2', y: startY + this.rowHeight * 0.58 },
      { num: '1', y: startY + this.rowHeight * 1.5 },
      { num: '3', y: startY + this.rowHeight * 2.42 },
      { num: '4', y: startY + this.rowHeight * 2.78 },
    ];

    const renderNum = (num: string, x: number, y: number) => {
      const label = new Text({
        text: num,
        style: {
          fontFamily: 'Cinzel, serif',
          fontSize: 13.5,
          fontWeight: '800',
          fill: 0xffe57f,
          stroke: { color: 0x3e1204, width: 3.5 },
          dropShadow: {
            color: 0x000000,
            alpha: 0.65,
            blur: 2,
            distance: 1.2,
            angle: Math.PI / 6,
          },
        },
      });
      label.anchor.set(0.5);
      label.position.set(x, y);
      gridLayer.addChild(label);
    };

    for (const item of leftNums) renderNum(item.num, sideColW * 0.5, item.y);
    for (const item of rightNums) renderNum(item.num, DESIGN_WIDTH - sideColW * 0.5, item.y);
  }

  private buildGridTrophyButton(gridLayer: Container, cy: number): void {
    const cx = DESIGN_WIDTH - 24;
    const btn = new Container();
    btn.position.set(cx, cy);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new Circle(0, 0, 22);

    const rimGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xfff59d },
        { offset: 0.5, color: 0xffb300 },
        { offset: 1, color: 0x8d4e03 },
      ],
    });

    const bg = new Graphics();
    bg.circle(0, 1.5, 14.5).fill({ color: 0x090102, alpha: 0.62 });
    bg.circle(0, 0, 13.5)
      .fill(0x4a0408)
      .stroke({ width: 1.8, color: 0xffd54f, alpha: 0.96 });
    btn.addChild(bg);

    // Crisp golden trophy icon
    const icon = new Graphics();
    icon
      .beginPath()
      .moveTo(-5.2, -5.8)
      .lineTo(5.2, -5.8)
      .lineTo(3.5, 0.8)
      .lineTo(-3.5, 0.8)
      .closePath()
      .fill(rimGrad);
    icon
      .beginPath()
      .moveTo(-5.2, -4.5)
      .lineTo(-7.5, -4.5)
      .lineTo(-7.5, -1.3)
      .lineTo(-4.3, 0)
      .stroke({ width: 1.3, color: 0xffd54f });
    icon
      .beginPath()
      .moveTo(5.2, -4.5)
      .lineTo(7.5, -4.5)
      .lineTo(7.5, -1.3)
      .lineTo(4.3, 0)
      .stroke({ width: 1.3, color: 0xffd54f });
    icon.beginPath().rect(-1.4, 0.8, 2.8, 4).fill(0xffb300);
    icon.beginPath().roundRect(-4, 4.4, 8, 2.2, 1).fill(0xffe082);
    btn.addChild(icon);

    btn.on('pointerdown', () => btn.scale.set(0.9));
    btn.on('pointerup', () => btn.scale.set(1));
    btn.on('pointerupoutside', () => btn.scale.set(1));
    btn.on('pointertap', () => this.toggleHistory(true));

    gridLayer.addChild(btn);
  }

  private buildGridWinCallout(paylinesLayer: Container): void {
    this.gridWinCalloutContainer.visible = false;
    this.gridWinCalloutContainer.position.set(this.reelCenterX, this.reelCenterY);

    // Smooth circular radial glow (NO directional ray lines) behind floating 3D number
    const glow = new Sprite(this.getSmoothRadialGlowTexture());
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    const scale = 210 / Math.max(1, glow.texture.width);
    glow.scale.set(scale);
    glow.alpha = 0.55;
    this.gridWinGlowSprite = glow;
    this.gridWinCalloutContainer.addChild(glow);

    const goldGrad = new FillGradient({
      type: 'linear',
      start: { x: 0, y: 0 },
      end: { x: 0, y: 1 },
      colorStops: [
        { offset: 0, color: 0xfff9c4 },
        { offset: 0.42, color: 0xffd54f },
        { offset: 0.75, color: 0xffb300 },
        { offset: 1, color: 0xe65100 },
      ],
    });

    this.gridWinCalloutLabel = new Text({
      text: 'GANHO',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 20,
        fontWeight: '800',
        fill: 0xfff59d,
        stroke: { color: 0x3e1204, width: 5 },
        letterSpacing: 2.4,
        dropShadow: {
          color: 0x000000,
          alpha: 0.85,
          blur: 5,
          distance: 2.5,
        },
      },
    });
    this.gridWinCalloutLabel.anchor.set(0.5);
    this.gridWinCalloutLabel.position.set(0, -34);
    this.gridWinCalloutContainer.addChild(this.gridWinCalloutLabel);

    this.gridWinCalloutValue = new Text({
      text: 'R$ 0,00',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 52,
        fontWeight: '800',
        fill: goldGrad,
        stroke: { color: 0x3e1204, width: 8.5 },
        dropShadow: {
          color: 0x000000,
          alpha: 0.9,
          blur: 8,
          distance: 4,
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
    this.featureEmblemContainer.position.set(270, 286);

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
    // Official layout communicates active feature via the crimson ticker rather than floating pill
    this.featureEmblemContainer.visible = false;
    const symName = SYMBOL_DEFS[targetSymbol].name.toUpperCase();
    this.setMarquee(`TIGRE DA SORTE · ${symName}`);
  }

  private buildHudLayer(): void {
    const hudLayer = this.layers.getLayer(LayerZ.HUD);

    const footerY = this.footerTopY;

    // 1. Clean ruby-crimson footer deck + cropped bottom flourishes directly below grades_colunas banner
    const hudBase = new Graphics();
    hudBase.rect(0, footerY, DESIGN_WIDTH, DESIGN_HEIGHT - footerY + 320).fill(0x5a0606);
    hudLayer.addChild(hudBase);

    const footerTex = this.textures.crimsonFooterUi;
    const footerH = DESIGN_HEIGHT - footerY;
    if (footerTex) {
      const footerSprite = new Sprite(footerTex);
      footerSprite.position.set(0, footerY);
      footerSprite.width = DESIGN_WIDTH;
      footerSprite.height = footerH;
      hudLayer.addChild(footerSprite);
    }

    // 2. Centered marquee text inside the integrated red banner bar of grades_colunas
    const ribbonCy = this.textures.gradesColunasFrame
      ? Math.round(this.frameBounds.y + this.frameBounds.h * this.frameBannerCenterYRatio)
      : footerY + 26;
    this.marqueeRibbonCy = ribbonCy;
    const marqueeMask = new Graphics();
    marqueeMask.rect(58, ribbonCy - 20, 424, 40).fill(0xffffff);
    hudLayer.addChild(marqueeMask);

    this.marqueeText = new Text({
      text: 'Ganhe até 2.500x!',
      style: {
        fontFamily: 'Fredoka, Baloo 2, Plus Jakarta Sans, sans-serif',
        fontSize: 21,
        fontWeight: '700',
        fill: 0x5ce6b8,
        stroke: { color: 0x1b0204, width: 4 },
        letterSpacing: 0.3,
        dropShadow: {
          color: 0x100102,
          alpha: 0.88,
          blur: 3,
          distance: 1.8,
          angle: Math.PI / 6,
        },
      },
    });
    this.marqueeText.anchor.set(0.5);
    this.marqueeText.position.set(DESIGN_WIDTH * 0.5, ribbonCy);
    this.marqueeText.mask = marqueeMask;
    hudLayer.addChild(this.marqueeText);

    // 3. Three Separate Dark-Burgundy Rounded Capsules (Balance | PG Shield/GANHO | Bet)
    const pillY = Math.round(footerY + 18);
    const pillH = 33;

    // Left Pill: Balance (clickable for deposit)
    const balPillX = 14;
    const balPillW = 186;
    const balGroup = new Container();
    balGroup.position.set(balPillX, pillY);
    balGroup.eventMode = 'static';
    balGroup.cursor = 'pointer';

    const balBg = new Graphics();
    balBg
      .roundRect(0, 0, balPillW, pillH, 17)
      .fill({ color: 0x4b0609, alpha: 0.94 })
      .stroke({ width: 1, color: 0x2a0204, alpha: 0.85 });
    balGroup.addChild(balBg);

    const balIcon = new Graphics();
    this.drawVisorIcon(balIcon, 'bal', 20, pillH * 0.5);
    balGroup.addChild(balIcon);

    this.balanceText = new Text({
      text: formatBrlCurrency(this.balanceCents),
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 14.5,
        fontWeight: '800',
        fill: 0xffe066,
      },
    });
    this.balanceText.anchor.set(0.5);
    this.balanceText.position.set(112, pillH * 0.5);
    this.setFittedText(this.balanceText, formatBrlCurrency(this.balanceCents), 120);
    balGroup.addChild(this.balanceText);

    balGroup.on('pointertap', () => {
      this.sound.playClick();
      this.options.onOpenDeposit?.();
    });
    hudLayer.addChild(balGroup);

    // Center Pill: PG Shield emblem when idle | "GANHO" + amount when winning
    const midPillX = 208;
    const midPillW = 124;
    const midGroup = new Container();
    midGroup.position.set(midPillX, pillY);

    const midBg = new Graphics();
    midBg
      .roundRect(0, 0, midPillW, pillH, 17)
      .fill({ color: 0x4b0609, alpha: 0.94 })
      .stroke({ width: 1, color: 0x2a0204, alpha: 0.85 });
    midGroup.addChild(midBg);

    this.winShieldIcon = new Container();
    const shieldGfx = new Graphics();
    this.drawVisorIcon(shieldGfx, 'win', midPillW * 0.5, pillH * 0.5);
    this.winShieldIcon.addChild(shieldGfx);

    const pgLabel = new Text({
      text: 'PG',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 9.5,
        fontWeight: '800',
        fill: 0xe2b1b1,
        letterSpacing: 0.4,
      },
    });
    pgLabel.anchor.set(0.5);
    pgLabel.position.set(midPillW * 0.5, pillH * 0.5 - 0.5);
    this.winShieldIcon.addChild(pgLabel);
    midGroup.addChild(this.winShieldIcon);

    this.winLabelText = new Text({
      text: 'GANHO',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 9,
        fontWeight: '800',
        fill: 0xffe066,
        stroke: { color: 0x3b0404, width: 2.6 },
        letterSpacing: 0.9,
      },
    });
    this.winLabelText.anchor.set(0.5);
    this.winLabelText.position.set(midPillW * 0.5, -4);
    this.winLabelText.visible = false;
    midGroup.addChild(this.winLabelText);

    this.winText = new Text({
      text: formatBrlCurrency(0),
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 14.5,
        fontWeight: '800',
        fill: 0xffe066,
      },
    });
    this.winText.anchor.set(0.5);
    this.winText.position.set(midPillW * 0.5, pillH * 0.5 + 1);
    this.winText.visible = false;
    midGroup.addChild(this.winText);
    hudLayer.addChild(midGroup);

    // Right Pill: Bet with explicit right inner padding so values never clip against target icon
    const betPillX = 340;
    const betPillW = 186;
    const betGroup = new Container();
    betGroup.position.set(betPillX, pillY);

    const betBg = new Graphics();
    betBg
      .roundRect(0, 0, betPillW, pillH, 17)
      .fill({ color: 0x4b0609, alpha: 0.94 })
      .stroke({ width: 1, color: 0x2a0204, alpha: 0.85 });
    betGroup.addChild(betBg);

    this.betText = new Text({
      text: formatBrlCurrency(BET_LEVELS_CENTS[this.betIndex]),
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 14.5,
        fontWeight: '800',
        fill: 0xffe066,
      },
    });
    this.betText.anchor.set(0.5);
    this.betText.position.set(68, pillH * 0.5);
    this.setFittedText(this.betText, formatBrlCurrency(BET_LEVELS_CENTS[this.betIndex]), 104);
    betGroup.addChild(this.betText);

    const betIcon = new Graphics();
    this.drawVisorIcon(betIcon, 'bet', betPillW - 20, pillH * 0.5);
    betGroup.addChild(betIcon);
    hudLayer.addChild(betGroup);

    // 4. Symmetric Bottom Action Controls Row: (Turbo) (-) [3D Tiger-Ear Emerald Spin + Arrows] (+) (Auto)
    const controlsY = 852;

    this.turboBtnContainer = this.buildSecondaryControlButton(
      hudLayer,
      64,
      controlsY,
      23,
      '',
      this.turboRingGfx,
      (g) => {
        g.moveTo(2, -9.5)
          .lineTo(-6.5, 1.8)
          .lineTo(-0.5, 1.8)
          .lineTo(-2, 9.5)
          .lineTo(6.5, -1.8)
          .lineTo(0.5, -1.8)
          .closePath()
          .fill(0xfef3c7);
      },
      () => this.toggleTurbo()
    );

    this.minusBtnContainer = this.buildSecondaryControlButton(
      hudLayer,
      158,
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
      382,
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
      23,
      '',
      this.autoRingGfx,
      (g) => {
        const ar = 9.8;
        const aStart = -Math.PI * 0.72;
        g.beginPath()
          .moveTo(Math.cos(aStart) * ar, Math.sin(aStart) * ar)
          .arc(0, 0, ar, aStart, Math.PI * 0.85)
          .stroke({
            width: 2.3,
            color: 0xfef3c7,
            cap: 'round',
          });
        g.beginPath()
          .moveTo(-2, -4.2)
          .lineTo(5.4, 0)
          .lineTo(-2, 4.2)
          .closePath()
          .fill(0xfef3c7);
      },
      () => this.toggleAuto()
    );

    // Top-right corner clean green X icon (no circular background) matching reference
    this.buildTopRightMenuButton(hudLayer, DESIGN_WIDTH - 28, 32);

    this.redrawModeRings();
  }

  private updateWinPillDisplay(winCents: number): void {
    if (!this.winText || !this.winLabelText || !this.winShieldIcon || this.destroyed) return;
    const showWin = winCents > 0;
    this.winShieldIcon.visible = !showWin;
    this.winLabelText.visible = showWin;
    this.winText.visible = showWin;
    if (showWin) {
      this.setFittedText(this.winText, formatBrlCurrency(winCents), 104);
    }
  }

  private buildTopRightMenuButton(hudLayer: Container, x: number, y: number): void {
    const btn = new Container();
    btn.position.set(x, y);
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new Circle(0, 0, 22);

    // Subtle dark drop-shadow behind clean green X icon (zero circular background fill)
    const shadowX = new Graphics();
    shadowX
      .beginPath()
      .moveTo(-9, -8)
      .lineTo(9, 10)
      .moveTo(9, -8)
      .lineTo(-9, 10)
      .stroke({ width: 5.2, color: 0x052e16, alpha: 0.42, cap: 'round' });
    btn.addChild(shadowX);

    const greenX = new Graphics();
    greenX
      .beginPath()
      .moveTo(-9, -9)
      .lineTo(9, 9)
      .moveTo(9, -9)
      .lineTo(-9, 9)
      .stroke({ width: 3.8, color: 0x22c55e, alpha: 0.98, cap: 'round' });
    btn.addChild(greenX);

    btn.on('pointerdown', () => btn.scale.set(0.9));
    btn.on('pointerup', () => btn.scale.set(1));
    btn.on('pointerupoutside', () => btn.scale.set(1));
    btn.on('pointertap', () => this.toggleMenu(true));

    hudLayer.addChild(btn);
  }

  private drawVisorIcon(
    g: Graphics,
    key: 'bal' | 'bet' | 'win',
    cx: number,
    cy: number
  ): void {
    const lineCol = 0xf5d0c5;
    if (key === 'bal') {
      // Clean circular profile/wallet badge icon matching official left pill
      g.beginPath().circle(cx, cy, 11.5).stroke({ width: 1.3, color: lineCol, alpha: 0.85 });
      g.beginPath().circle(cx, cy - 2.2, 3.2).stroke({ width: 1.3, color: lineCol, alpha: 0.9 });
      g.beginPath()
        .arc(cx, cy + 7, 5.2, Math.PI * 1.15, Math.PI * 1.85)
        .stroke({ width: 1.3, color: lineCol, alpha: 0.9 });
    } else if (key === 'bet') {
      // Clean circular coin-target icon matching official right pill
      g.beginPath().circle(cx, cy, 11.5).stroke({ width: 1.3, color: lineCol, alpha: 0.85 });
      g.beginPath().circle(cx, cy, 5.8).stroke({ width: 1.1, color: lineCol, alpha: 0.8 });
      g.beginPath().moveTo(cx - 11.5, cy).lineTo(cx - 7.5, cy).stroke({ width: 1.2, color: lineCol });
      g.beginPath().moveTo(cx + 7.5, cy).lineTo(cx + 11.5, cy).stroke({ width: 1.2, color: lineCol });
      g.beginPath().moveTo(cx, cy - 11.5).lineTo(cx, cy - 7.5).stroke({ width: 1.2, color: lineCol });
      g.beginPath().moveTo(cx, cy + 7.5).lineTo(cx, cy + 11.5).stroke({ width: 1.2, color: lineCol });
    } else {
      // Official PG shield outline in center pill when idle
      g.beginPath()
        .moveTo(cx - 10, cy - 9.5)
        .lineTo(cx + 10, cy - 9.5)
        .lineTo(cx + 9.2, cy + 2)
        .lineTo(cx, cy + 11)
        .lineTo(cx - 9.2, cy + 2)
        .closePath()
        .fill({ color: 0x3b050a, alpha: 0.45 })
        .stroke({ width: 1.5, color: 0xdca5a5, alpha: 0.78 });
    }
  }

  private buildCenterSpinButton(layer: Container, x: number, y: number): void {
    this.spinBtnContainer.position.set(x, y);
    this.spinBtnContainer.eventMode = 'static';
    this.spinBtnContainer.cursor = 'pointer';
    this.spinBtnContainer.hitArea = new Circle(0, 0, 62);

    // Drop shadow behind sculpted 3D tiger-head spin sphere
    const shadow = new Graphics();
    shadow.circle(0, 7, 60).fill({ color: 0x240203, alpha: 0.62 });
    this.spinBtnContainer.addChild(shadow);

    const spinTex = this.textures.tigerSpinSphere;
    if (spinTex) {
      const spinSprite = new Sprite(spinTex);
      spinSprite.anchor.set(0.5);
      const scale = 128 / Math.max(1, spinTex.width);
      spinSprite.scale.set(scale);
      this.spinBtnContainer.addChild(spinSprite);
    }

    // Subtle emerald shimmer inside the glass sphere beneath the rotating golden swirl arrows
    const swirlMask = new Graphics();
    swirlMask.circle(0, 0, 36).fill(0xffffff);
    this.spinBtnContainer.addChild(swirlMask);

    const swirl = new Sprite(this.getSpinSwirlTexture());
    swirl.anchor.set(0.5);
    swirl.blendMode = 'add';
    swirl.scale.set(78 / 128);
    swirl.alpha = 0.24;
    swirl.mask = swirlMask;
    this.spinSwirlSprite = swirl;
    this.spinBtnContainer.addChild(swirl);

    // Extracted 3D golden twin curved arrows rotating independently inside the stationary emerald orb
    const arrowsTex = this.textures.spinArrows;
    if (arrowsTex) {
      const arrows = new Sprite(arrowsTex);
      arrows.anchor.set(0.5);
      const arrowScale = 64 / Math.max(1, arrowsTex.width);
      arrows.scale.set(arrowScale);
      arrows.position.set(0, 0);
      this.spinArrowsSprite = arrows;
      this.spinBtnContainer.addChild(arrows);
    }

    // Subtle emerald shimmer overlay pulsed while spinning
    this.spinCorePulseGfx.circle(0, 0, 40).fill({ color: 0x6ee7b7, alpha: 0.2 });
    this.spinCorePulseGfx.alpha = 0;
    this.spinBtnContainer.addChild(this.spinCorePulseGfx);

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
    _label: string,
    activeRingGfx: Graphics | null,
    drawIcon: (g: Graphics) => void,
    onTap: () => void
  ): Container {
    const group = new Container();
    group.position.set(x, y);
    group.eventMode = 'static';
    group.cursor = 'pointer';
    group.hitArea = new Circle(0, 0, radius + 8);

    // Clean translucent burgundy circle directly over ruby panel (no thick gold rings)
    const bg = new Graphics();
    bg.circle(0, 0, radius)
      .fill({ color: 0x450508, alpha: 0.72 })
      .stroke({ width: 1, color: 0xfef3c7, alpha: 0.14 });
    group.addChild(bg);

    const hoverHighlight = new Graphics();
    hoverHighlight.circle(0, 0, radius - 1).fill({ color: 0xfef3c7, alpha: 0.14 });
    hoverHighlight.alpha = 0;
    group.addChild(hoverHighlight);

    const iconGfx = new Graphics();
    drawIcon(iconGfx);
    group.addChild(iconGfx);

    if (activeRingGfx) {
      group.addChild(activeRingGfx);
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

  private syncSoundVisuals(): void {
    const muted = this.sound.isMuted();
    if (this.modalSoundBtnLabel && this.modalSoundBtnBg) {
      this.modalSoundBtnBg.clear();
      this.modalSoundBtnBg
        .roundRect(0, 0, 152, 34, 10)
        .fill(muted ? 0x451218 : 0x064e3b)
        .stroke({ width: 1.2, color: muted ? 0xfb7185 : 0x34d399, alpha: 0.85 });
      this.modalSoundBtnLabel.text = muted ? 'SOM: MUDO' : 'SOM: ATIVO';
      this.modalSoundBtnLabel.style.fill = muted ? 0xfecdd3 : 0xa7f3d0;
    }
    if (this.menuSoundBtnLabel && this.menuSoundBtnBg) {
      this.menuSoundBtnBg.clear();
      this.menuSoundBtnBg
        .roundRect(0, 0, 320, 48, 12)
        .fill(muted ? 0x3d090f : 0x064e3b)
        .stroke({ width: 1.4, color: muted ? 0xfb7185 : 0x34d399, alpha: 0.88 });
      this.menuSoundBtnLabel.text = muted ? 'Som do Jogo: Desativado' : 'Som do Jogo: Ativo';
      this.menuSoundBtnLabel.style.fill = muted ? 0xfecdd3 : 0xa7f3d0;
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

  private buildMenuModalLayer(): void {
    const modalLayer = this.layers.getLayer(LayerZ.MODAL);
    this.menuModalContainer.visible = false;
    this.menuModalContainer.eventMode = 'static';

    const backdrop = new Graphics();
    backdrop.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x0b0103, alpha: 0.84 });
    backdrop.eventMode = 'static';
    backdrop.on('pointertap', () => this.toggleMenu(false));
    this.menuModalContainer.addChild(backdrop);

    const cardW = 368;
    const cardH = 382;
    const cardX = (DESIGN_WIDTH - cardW) / 2;
    const cardY = (DESIGN_HEIGHT - cardH) / 2;

    const panel = new Graphics();
    panel
      .roundRect(cardX, cardY, cardW, cardH, 22)
      .fill(0x280408)
      .stroke({ width: 2.2, color: 0xd4af37, alpha: 0.92 });
    panel.eventMode = 'static';
    this.menuModalContainer.addChild(panel);

    const title = new Text({
      text: 'MENU DO JOGO',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 20,
        fontWeight: '800',
        fill: 0xffd54f,
        letterSpacing: 1,
      },
    });
    title.anchor.set(0.5);
    title.position.set(DESIGN_WIDTH / 2, cardY + 36);
    this.menuModalContainer.addChild(title);

    const btnX = cardX + 24;
    const btnW = cardW - 48;

    const addMenuRow = (
      y: number,
      label: string,
      fillColor: number,
      textColor: number,
      onTap: () => void
    ) => {
      const row = new Container();
      row.position.set(btnX, y);
      row.eventMode = 'static';
      row.cursor = 'pointer';

      const bg = new Graphics();
      bg.roundRect(0, 0, btnW, 48, 12)
        .fill(fillColor)
        .stroke({ width: 1.3, color: 0xd4af37, alpha: 0.72 });
      row.addChild(bg);

      const txt = new Text({
        text: label,
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 14,
          fontWeight: '800',
          fill: textColor,
        },
      });
      txt.anchor.set(0.5);
      txt.position.set(btnW / 2, 24);
      row.addChild(txt);
      row.on('pointertap', onTap);
      this.menuModalContainer.addChild(row);
    };

    // 1. Toggle Sound row
    const soundRow = new Container();
    soundRow.position.set(btnX, cardY + 72);
    soundRow.eventMode = 'static';
    soundRow.cursor = 'pointer';
    soundRow.addChild(this.menuSoundBtnBg);
    this.menuSoundBtnLabel = new Text({
      text: 'Som do Jogo: Ativo',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 14,
        fontWeight: '800',
        fill: 0xa7f3d0,
      },
    });
    this.menuSoundBtnLabel.anchor.set(0.5);
    this.menuSoundBtnLabel.position.set(btnW / 2, 24);
    soundRow.addChild(this.menuSoundBtnLabel);
    soundRow.on('pointertap', () => {
      const nextMuted = this.sound.toggleMute();
      if (nextMuted) this.sound.playToggle(false);
      this.syncSoundVisuals();
      this.options.onToggleSound?.(!nextMuted);
    });
    this.menuModalContainer.addChild(soundRow);

    // 2. Paytable & Rules
    addMenuRow(cardY + 132, 'Tabela de Pagamentos e Regras', 0x3b070e, 0xfef3c7, () => {
      this.toggleMenu(false);
      this.togglePaytable(true);
    });

    // 3. Round History
    addMenuRow(cardY + 192, 'Histórico de Rodadas', 0x3b070e, 0xfef3c7, () => {
      this.toggleMenu(false);
      this.toggleHistory(true);
    });

    // 4. Back to Lobby
    addMenuRow(cardY + 252, 'Voltar ao Lobby 89R', 0x7f1d1d, 0xffe082, () => {
      this.sound.playClick();
      this.toggleMenu(false);
      this.options.onExit?.();
    });

    // 5. Close menu
    addMenuRow(cardY + 314, 'Continuar Jogando', 0xf59e0b, 0x1e0204, () => {
      this.toggleMenu(false);
    });

    modalLayer.addChild(this.menuModalContainer);
  }

  private buildHistoryModalLayer(): void {
    const modalLayer = this.layers.getLayer(LayerZ.MODAL);
    this.historyModalContainer.visible = false;
    this.historyModalContainer.eventMode = 'static';

    const backdrop = new Graphics();
    backdrop.rect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT).fill({ color: 0x0b0103, alpha: 0.88 });
    backdrop.eventMode = 'static';
    backdrop.on('pointertap', () => this.toggleHistory(false));
    this.historyModalContainer.addChild(backdrop);

    const cardW = 468;
    const cardH = 620;
    const cardX = (DESIGN_WIDTH - cardW) / 2;
    const cardY = (DESIGN_HEIGHT - cardH) / 2;

    const panel = new Graphics();
    panel
      .roundRect(cardX, cardY, cardW, cardH, 22)
      .fill(0x210408)
      .stroke({ width: 2, color: 0xfbbf24, alpha: 0.88 });
    panel.eventMode = 'static';
    this.historyModalContainer.addChild(panel);

    const title = new Text({
      text: 'HISTÓRICO DE RODADAS',
      style: {
        fontFamily: 'Cinzel, serif',
        fontSize: 20,
        fontWeight: '800',
        fill: 0xffd55a,
      },
    });
    title.anchor.set(0.5);
    title.position.set(DESIGN_WIDTH / 2, cardY + 34);
    this.historyModalContainer.addChild(title);

    // Table header
    const headerBg = new Graphics();
    headerBg.roundRect(cardX + 20, cardY + 62, cardW - 40, 32, 8).fill(0x3a070e);
    this.historyModalContainer.addChild(headerBg);

    const headers = [
      { text: 'HORA', x: cardX + 34 },
      { text: 'APOSTA', x: cardX + 140 },
      { text: 'MULT', x: cardX + 260 },
      { text: 'GANHO', x: cardX + 348 },
    ];
    for (const h of headers) {
      const ht = new Text({
        text: h.text,
        style: {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: 10.5,
          fontWeight: '800',
          fill: 0xfcd34d,
          letterSpacing: 0.6,
        },
      });
      ht.position.set(h.x, cardY + 71);
      this.historyModalContainer.addChild(ht);
    }

    this.historyRowsContainer.position.set(cardX + 20, cardY + 102);
    this.historyModalContainer.addChild(this.historyRowsContainer);

    this.historyEmptyText = new Text({
      text: 'Nenhuma rodada registrada nesta sessão ainda.',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 13.5,
        fontWeight: '600',
        fill: 0xfde68a,
      },
    });
    this.historyEmptyText.anchor.set(0.5);
    this.historyEmptyText.position.set(DESIGN_WIDTH / 2, cardY + 290);
    this.historyModalContainer.addChild(this.historyEmptyText);

    const closeBtn = new Graphics();
    closeBtn
      .roundRect(cardX + 20, cardY + cardH - 66, cardW - 40, 44, 12)
      .fill(0xf59e0b)
      .stroke({ width: 1, color: 0xfef08a, alpha: 0.85 });
    closeBtn.eventMode = 'static';
    closeBtn.cursor = 'pointer';
    closeBtn.on('pointertap', () => this.toggleHistory(false));
    this.historyModalContainer.addChild(closeBtn);

    const closeLbl = new Text({
      text: 'Voltar ao Jogo',
      style: {
        fontFamily: 'Plus Jakarta Sans, sans-serif',
        fontSize: 14,
        fontWeight: '800',
        fill: 0x1a0305,
      },
    });
    closeLbl.anchor.set(0.5);
    closeLbl.position.set(DESIGN_WIDTH / 2, cardY + cardH - 44);
    this.historyModalContainer.addChild(closeLbl);

    modalLayer.addChild(this.historyModalContainer);
  }

  private refreshHistoryModalRows(): void {
    this.historyRowsContainer.removeChildren().forEach((c) => c.destroy());
    const list = this.spinHistory.slice(0, 10);
    this.historyEmptyText.visible = list.length === 0;

    list.forEach((entry, idx) => {
      const rowY = idx * 42;
      const rowBg = new Graphics();
      rowBg
        .roundRect(0, rowY, 428, 36, 8)
        .fill(idx % 2 === 0 ? 0x2e050b : 0x260409)
        .stroke({ width: 0.8, color: 0xd4af37, alpha: entry.winCents > 0 ? 0.45 : 0.16 });
      this.historyRowsContainer.addChild(rowBg);

      const d = new Date(entry.timestamp);
      const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      const multStr = entry.winCents > 0 ? `${entry.multiplier.toFixed(1)}x` : '—';
      const winStr = entry.winCents > 0 ? formatBrlCurrency(entry.winCents) : 'R$ 0,00';

      const cols = [
        { text: timeStr, x: 14, color: 0xe5e7eb },
        { text: formatBrlCurrency(entry.betCents), x: 120, color: 0xffffff },
        {
          text: entry.isFullScreenWin ? '10x!' : multStr,
          x: 240,
          color: entry.winCents > 0 ? 0x34d399 : 0x9ca3af,
        },
        {
          text: winStr,
          x: 328,
          color: entry.winCents > 0 ? 0xffd54f : 0x9ca3af,
        },
      ];

      for (const c of cols) {
        const t = new Text({
          text: c.text,
          style: {
            fontFamily: 'Plus Jakarta Sans, sans-serif',
            fontSize: 12.5,
            fontWeight: c.color === 0xffd54f ? '800' : '600',
            fill: c.color,
          },
        });
        t.position.set(c.x, rowY + 10);
        this.historyRowsContainer.addChild(t);
      }
    });
  }

  private redrawModeRings(): void {
    this.turboRingGfx.clear();
    if (this.turboMode) {
      this.turboRingGfx
        .beginPath()
        .circle(0, 0, 24)
        .stroke({ width: 3, color: 0x10b981, alpha: 0.96 })
        .beginPath()
        .circle(0, 0, 27)
        .stroke({ width: 1.5, color: 0xfde047, alpha: 0.65 });
    }

    this.autoRingGfx.clear();
    if (this.autoMode) {
      this.autoRingGfx
        .beginPath()
        .circle(0, 0, 24)
        .stroke({ width: 3, color: 0x10b981, alpha: 0.96 })
        .beginPath()
        .circle(0, 0, 27)
        .stroke({ width: 1.5, color: 0xfde047, alpha: 0.65 });
    }
  }

  private toggleTurbo(): void {
    this.turboMode = !this.turboMode;
    this.sound.playToggle(this.turboMode);
    this.redrawModeRings();
    this.setMarquee(this.turboMode ? 'Modo Turbo Ativo!' : 'Ganhe até 2.500x!', false, !this.isSpinning);
  }

  private toggleAuto(): void {
    this.autoMode = !this.autoMode;
    this.sound.playToggle(this.autoMode);
    this.redrawModeRings();
    if (this.autoMode && !this.isSpinning && !this.rollup.active) {
      this.handleSpinPress();
    } else if (!this.autoMode) {
      this.setMarquee('Giro Automático Pausado', false, !this.isSpinning);
    }
  }

  private changeBet(delta: -1 | 1): void {
    if (this.isSpinning || this.rollup.active) return;
    const nextIdx = Math.max(0, Math.min(BET_LEVELS_CENTS.length - 1, this.betIndex + delta));
    if (nextIdx === this.betIndex) return;
    this.sound.playClick();
    this.betIndex = nextIdx;
    const betCents = BET_LEVELS_CENTS[this.betIndex];
    this.setFittedText(this.betText, formatBrlCurrency(betCents), 104);
    this.syncBetButtonsState();
    this.setMarquee(`Aposta: ${formatBrlCurrency(betCents)}`, false, true);
  }

  private togglePaytable(open: boolean): void {
    this.sound.playClick();
    if (open) {
      this.menuOpen = false;
      this.menuModalContainer.visible = false;
      this.historyOpen = false;
      this.historyModalContainer.visible = false;
    }
    this.paytableOpen = open;
    this.paytableModalContainer.visible = open;
    this.syncSoundVisuals();
  }

  private toggleMenu(open: boolean): void {
    this.sound.playClick();
    if (open) {
      this.paytableOpen = false;
      this.paytableModalContainer.visible = false;
      this.historyOpen = false;
      this.historyModalContainer.visible = false;
    }
    this.menuOpen = open;
    this.menuModalContainer.visible = open;
    this.syncSoundVisuals();
  }

  private toggleHistory(open: boolean): void {
    this.sound.playClick();
    if (open) {
      this.paytableOpen = false;
      this.paytableModalContainer.visible = false;
      this.menuOpen = false;
      this.menuModalContainer.visible = false;
      this.refreshHistoryModalRows();
    }
    this.historyOpen = open;
    this.historyModalContainer.visible = open;
  }

  private setFittedText(textNode: Text | undefined, value: string, maxWidth: number): void {
    if (!textNode || this.destroyed) return;
    textNode.text = value;
    textNode.scale.set(1);
    if (textNode.width > maxWidth && textNode.width > 0) {
      textNode.scale.set(maxWidth / textNode.width);
    }
  }

  private applyMarqueeMessage(msg: string, color: number, allowIdleScroll = false): void {
    if (!this.marqueeText || this.destroyed) return;
    this.marqueeText.style.fontFamily = 'Fredoka, Baloo 2, Plus Jakarta Sans, sans-serif';
    this.marqueeText.style.fill = color;
    this.marqueeText.style.fontStyle = 'normal';
    this.marqueeText.style.fontWeight = '700';
    this.marqueeText.style.stroke = { color: 0x1b0204, width: 4 };
    this.marqueeText.style.dropShadow = {
      color: 0x100102,
      alpha: 0.88,
      blur: 3,
      distance: 1.8,
      angle: Math.PI / 6,
    };

    this.marqueeText.text = msg;
    this.marqueeText.scale.set(1);

    const ribbonWidth = 408;
    if (allowIdleScroll && this.marqueeText.width > 240) {
      this.marqueeScrollMode = true;
      this.marqueeText.position.set(478 + this.marqueeText.width * 0.5, this.marqueeRibbonCy);
      this.marqueeText.alpha = 1;
    } else {
      this.marqueeScrollMode = false;
      if (this.marqueeText.width > ribbonWidth && this.marqueeText.width > 0) {
        this.marqueeText.scale.set(ribbonWidth / this.marqueeText.width);
      }
      this.marqueeText.position.set(DESIGN_WIDTH * 0.5, this.marqueeRibbonCy);
      this.marqueeText.alpha = 1;
    }
  }

  private setMarquee(msg: string, isWinStyle = false, resumeIdle = false): void {
    if (!this.marqueeText || this.destroyed) return;
    this.marqueeIdleEnabled = resumeIdle;
    if (resumeIdle) {
      this.marqueeIdlePhaseMs = 0;
    }
    const color = isWinStyle ? 0xffe066 : 0x5ce6b8;
    this.applyMarqueeMessage(msg, color, false);
  }

  private launchWildEnergyOrbs(matrix: Matrix3x3): void {
    if (!this.tigerRig) return;
    const vfxLayer = this.layers.getLayer(LayerZ.VFX_PARTICLES);
    const orbTex = this.getEnergyOrbTexture();
    const startX = this.reelCenterX - this.gridWinW / 2;
    const startY = this.reelCenterY - this.gridWinH / 2;
    const target = this.tigerRig.getEnvelopeWorldPosition();

    let orbCount = 0;
    for (let c = 0; c < 3; c++) {
      for (let r = 0; r < 3; r++) {
        if (matrix[c]?.[r] !== 'WILD') continue;
        const p0 = {
          x: startX + (c + 0.5) * this.colWidth,
          y: startY + (r + 0.5) * this.rowHeight,
        };
        const p1 = {
          x: (p0.x + target.x) * 0.5 - 46 - c * 14,
          y: Math.min(p0.y, target.y) - 68,
        };

        const head = new Sprite(orbTex);
        head.anchor.set(0.5);
        head.blendMode = 'add';
        head.scale.set(0.68);
        head.position.set(p0.x, p0.y);
        head.visible = false;
        vfxLayer.addChild(head);

        const trail: Sprite[] = [];
        for (let t = 0; t < 7; t++) {
          const clone = new Sprite(orbTex);
          clone.anchor.set(0.5);
          clone.blendMode = 'add';
          clone.scale.set(0.58 * (1 - t * 0.1));
          clone.alpha = 0;
          clone.visible = false;
          vfxLayer.addChild(clone);
          trail.push(clone);
        }

        this.bezierOrbs.push({
          p0,
          p1,
          p2: target,
          elapsedMs: 0,
          durationMs: this.turboMode ? 240 : 390,
          delayMs: orbCount * 75,
          impactFired: false,
          head,
          trail,
        });
        orbCount++;
      }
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

  private clearBezierOrbs(): void {
    for (const orb of this.bezierOrbs) {
      try {
        orb.head.destroy();
      } catch {
        // Ignore
      }
      for (const clone of orb.trail) {
        try {
          clone.destroy();
        } catch {
          // Ignore
        }
      }
    }
    this.bezierOrbs = [];
  }

  private clearCoins(): void {
    for (const c of this.coins) {
      c.gfx.destroy();
    }
    this.coins = [];
  }

  private clearCoinBursts(): void {
    for (const cb of this.coinBursts) {
      cb.sprite.destroy();
    }
    this.coinBursts = [];
  }

  private handleColumnLanded(colIndex: number): void {
    this.sound.playReelStop(colIndex);
    this.spawnColumnLandingSparks(colIndex);
  }

  private startSuspenseEffects(): void {
    this.suspenseActive = true;
    this.suspenseFrameGfx.visible = true;
    this.suspensePulseStep = 0;
    this.tigerRig?.setMode('tease');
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
      this.reelColumns[c]?.clearDimming();
      for (let r = 0; r < 3; r++) {
        this.reelColumns[c]?.getVisibleCellNode(r)?.scale.set(1, 1);
      }
    }
  }

  private spawnWinningCellHalos(): void {
    const haloTex = this.getSmoothRadialGlowTexture();
    const startX = this.reelCenterX - this.gridWinW / 2;
    const startY = this.reelCenterY - this.gridWinH / 2;
    const baseHaloScale = (Math.min(this.colWidth, this.rowHeight) * 1.15) / Math.max(1, haloTex.width);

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
      halo.alpha = 0.85;
      this.winCellHalosLayer.addChild(halo);
      this.winCellHaloSprites.push(halo);
    }
  }

  private async handleSpinPress(): Promise<void> {
    if (
      this.paytableOpen ||
      this.menuOpen ||
      this.historyOpen ||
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
      this.setMarquee('Saldo Insuficiente · Deposite PIX');
      this.options.onInsufficientBalance?.();
      return;
    }

    this.engineState = 'SPINNING';
    this.isSpinning = true;
    this.syncBetButtonsState();
    this.clearWinningHighlights();
    this.clearStickyVisuals();
    this.clearBezierOrbs();
    this.clearCoins();
    this.clearCoinBursts();
    this.featureEmblemContainer.visible = false;
    this.winOverlayContainer.visible = false;
    this.updateWinPillDisplay(0);
    this.tigerRig?.setMode('spin');

    this.sound.playSpinStart();
    this.setMarquee(this.turboMode ? 'Modo Turbo Ativo!' : 'Rodadas no Recurso Tigre!');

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
        responseData.tigreDaSorte.steps,
        responseData.finalMatrix
      );
      if (this.destroyed) return;
    }

    // Emit procedural golden Bezier energy orbs from every visible WILD cell straight into Tiger's ? envelope
    this.launchWildEnergyOrbs(responseData.finalMatrix);

    const winCents = responseData.totalWinCents;
    this.setBalanceCents(responseData.newBalanceCents);

    this.spinHistory.unshift({
      id: responseData.spinId || responseData.round_id || `${Date.now()}`,
      timestamp: Date.now(),
      betCents,
      winCents,
      multiplier: betCents > 0 ? winCents / betCents : 0,
      isFullScreenWin: responseData.isFullScreenWin,
    });
    if (this.spinHistory.length > 20) {
      this.spinHistory.length = 20;
    }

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

      // Dim non-winning symbols so winning symbols & floating 3D number stand out clearly
      for (let c = 0; c < 3; c++) {
        for (let r = 0; r < 3; r++) {
          const isWinner = this.winningCellCoords.has(`${c}_${r}`);
          this.reelColumns[c]?.setCellDimmed(r, !isWinner);
        }
      }

      this.paylineAnimTime = 0;
      this.spawnWinningCellHalos();
      this.spawnCoinBurstVfx(this.reelCenterX, this.reelCenterY, 240);

      this.tigerRig?.setMode(responseData.isFullScreenWin ? 'bonus10x' : 'win');
      this.sound.playWinFanfare(tier);

      if (responseData.isFullScreenWin) {
        this.shakeIntensity = 9.5;
        this.setMarquee(`10× Tela Cheia! +${formatBrlCurrency(winCents)}`, true);
      } else if (tier === 'BIG_WIN' || tier === 'MEGA_WIN') {
        this.shakeIntensity = 5.5;
        this.setMarquee(`${getWinTierLabel(tier)}! +${formatBrlCurrency(winCents)}`, true);
      } else {
        this.setMarquee(`Ganho ${formatBrlCurrency(winCents)}`, true);
      }

      if (tier === 'BIG_WIN' || tier === 'MEGA_WIN' || tier === 'FULL_SCREEN') {
        await this.runProgressiveWinOverlay(winCents, betCents, responseData.isFullScreenWin);
      } else {
        // Position floating 3D number over the first winning line center matching official game
        const firstLine = responseData.winningLines[0];
        if (firstLine) {
          const midRow = PAYLINES[firstLine.lineIndex][1];
          const startY = this.reelCenterY - this.gridWinH / 2;
          this.gridWinCalloutContainer.position.set(
            this.reelCenterX,
            startY + (midRow + 0.5) * this.rowHeight + 34
          );
        } else {
          this.gridWinCalloutContainer.position.set(this.reelCenterX, this.reelCenterY);
        }
        this.gridWinCalloutLabel.visible = false;
        this.setFittedText(this.gridWinCalloutValue, formatBrlCurrency(0), 360);
        this.gridWinCalloutContainer.visible = true;
        await this.runHudOnlyRollup(winCents);
      }

      if (this.destroyed) return;
      this.options.onWinCredited?.(winCents, responseData.newBalanceCents);
      if (!this.autoMode) {
        this.scheduleTimer(() => {
          if (!this.destroyed && this.engineState === 'IDLE' && !this.isSpinning && !this.rollup.active) {
            this.tigerRig?.setMode('idle');
          }
        }, this.turboMode ? 320 : 750);
      }
    } else {
      this.updateWinPillDisplay(0);
      this.tigerRig?.setMode('idle');
      this.setMarquee('Ganhe até 2.500x!', false, true);
    }

    this.options.onSpinCompleted?.(responseData);

    this.engineState = 'IDLE';
    this.isSpinning = false;
    this.syncBetButtonsState();
    if (!this.autoMode && winCents === 0) {
      this.tigerRig?.setMode('idle');
    }
    if (!this.autoMode && winCents > 0) {
      this.scheduleTimer(() => {
        if (!this.destroyed && this.engineState === 'IDLE' && !this.isSpinning && !this.rollup.active) {
          this.marqueeIdleEnabled = true;
          this.marqueeIdlePhaseMs = 0;
        }
      }, 2800);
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
    steps: SpinApiResponse['tigreDaSorte']['steps'],
    finalMatrix: Matrix3x3
  ): Promise<void> {
    this.sound.playFeatureTrigger();
    this.tigerRig?.setMode('tease');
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

    this.stickySpritesLayer.removeChildren().forEach((c) => c.destroy());
    for (let col = 0; col < 3; col++) {
      this.reelColumns[col].clearLockedRows();
      this.reelColumns[col].haltImmediate(finalMatrix[col]);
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
    this.updateWinPillDisplay(this.rollup.targetCents);
    if (this.gridWinCalloutContainer.visible) {
      this.setFittedText(this.gridWinCalloutValue, formatBrlCurrency(this.rollup.targetCents), 360);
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

    // 1. Smoothly pulse winning symbols inside the grid
    const pulseScale = 1.11 + Math.sin(t * 7.2) * 0.035;
    for (const coord of this.winningCellCoords) {
      const [cStr, rStr] = coord.split('_');
      const c = Number(cStr);
      const r = Number(rStr);
      this.reelColumns[c]?.getVisibleCellNode(r)?.scale.set(pulseScale);
    }

    // 2. Soft circular radial golden aura behind winning cells (zero ray artifacts)
    for (let i = 0; i < this.winCellHaloSprites.length; i++) {
      const halo = this.winCellHaloSprites[i];
      halo.alpha = 0.72 + Math.sin(t * 6.0 + i) * 0.16;
    }

    // 3. Subtle thin golden-white connection line strictly across the winning row/diagonal inside reels
    const shimmerAlpha = 0.42 + 0.22 * Math.sin(t * 6.5);
    for (const line of this.activeWinningLines) {
      const pts = PAYLINES[line.lineIndex].map((row, col) => ({
        x: startX + (col + 0.5) * this.colWidth,
        y: startY + (row + 0.5) * this.rowHeight,
      }));

      this.paylinesGfx
        .beginPath()
        .moveTo(pts[0].x, pts[0].y)
        .lineTo(pts[1].x, pts[1].y)
        .lineTo(pts[2].x, pts[2].y)
        .stroke({ width: 4, color: 0xfde047, alpha: shimmerAlpha, cap: 'round', join: 'round' })
        .beginPath()
        .moveTo(pts[0].x, pts[0].y)
        .lineTo(pts[1].x, pts[1].y)
        .lineTo(pts[2].x, pts[2].y)
        .stroke({ width: 1.5, color: 0xffffff, alpha: shimmerAlpha + 0.2, cap: 'round', join: 'round' });
    }
  }

  private onTick(deltaMS: number): void {
    if (this.destroyed) return;
    const frameFactor = Math.min(2.5, deltaMS / 16.6667);
    this.elapsedTime += deltaMS * 0.001;

    // 1. Floating golden embers & drifting pink sakura petals
    for (const ember of this.embers) {
      ember.gfx.y -= ember.speedY * deltaMS;
      ember.gfx.x += Math.sin(this.elapsedTime * 1.6 + ember.phase) * ember.driftX * deltaMS;
      if (ember.gfx.y < -12) ember.gfx.y = DESIGN_HEIGHT + 12;
      if (ember.gfx.x < -12) ember.gfx.x = DESIGN_WIDTH + 12;
      else if (ember.gfx.x > DESIGN_WIDTH + 12) ember.gfx.x = -12;
    }

    for (const petal of this.sakuraPetals) {
      petal.sprite.y += petal.vy * deltaMS;
      petal.sprite.x +=
        (petal.vx + Math.sin(this.elapsedTime * 1.8 + petal.swayPhase) * petal.swayAmp) * deltaMS;
      petal.sprite.rotation += petal.rotSpeed * deltaMS;
      petal.sprite.scale.x =
        petal.baseScaleX * (0.68 + 0.32 * Math.cos(this.elapsedTime * petal.tumbleSpeed + petal.swayPhase));
      if (petal.sprite.y > petal.maxDropY) {
        petal.sprite.y = -20;
        petal.sprite.x = (petal.sprite.x + 170) % DESIGN_WIDTH;
      }
      if (petal.sprite.x < -20) petal.sprite.x = DESIGN_WIDTH + 16;
      else if (petal.sprite.x > DESIGN_WIDTH + 20) petal.sprite.x = -16;
    }

    for (const ember of this.viewportEmbers) {
      ember.gfx.y -= ember.speedY * deltaMS;
      ember.gfx.x += Math.sin(this.elapsedTime * 1.4 + ember.phase) * ember.driftX * deltaMS;
      if (ember.gfx.y < -16) ember.gfx.y = this.viewportH + 16;
      if (ember.gfx.x < -16) ember.gfx.x = this.viewportW + 16;
      else if (ember.gfx.x > this.viewportW + 16) ember.gfx.x = -16;
    }

    // 2. Mascot sequential sprite animation rig
    this.tigerRig?.update(deltaMS);

    // 3. Rotating golden twin arrows + subtle emerald shimmer inside center Spin sphere
    if (this.spinArrowsSprite) {
      const arrowVel = this.isSpinning ? 0.0095 : 0.00075;
      this.spinArrowsSprite.rotation += arrowVel * deltaMS;
    }
    if (this.spinSwirlSprite) {
      const spinVel = this.isSpinning ? 0.0045 : 0.00075;
      this.spinSwirlSprite.rotation += spinVel * deltaMS;
      this.spinSwirlSprite.alpha = this.isSpinning
        ? 0.36 + 0.14 * Math.sin(this.elapsedTime * 8)
        : 0.2 + 0.06 * Math.sin(this.elapsedTime * 2.2);
    }
    this.spinCorePulseGfx.alpha = this.isSpinning
      ? 0.2 + 0.16 * Math.sin(this.elapsedTime * 12)
      : 0;

    // 3b. Idle dual-color scrolling marquee ribbon (Gold / Aqua-Emerald)
    if (this.marqueeIdleEnabled && this.engineState === 'IDLE' && !this.isSpinning && !this.rollup.active) {
      this.marqueeIdlePhaseMs += deltaMS;
      if (this.marqueeScrollMode) {
        this.marqueeText.x -= 0.082 * deltaMS;
        const exitEdge = 60 - this.marqueeText.width * 0.5;
        if (this.marqueeText.x <= exitEdge) {
          this.marqueeIdleIndex = (this.marqueeIdleIndex + 1) % this.marqueeIdleMessages.length;
          this.marqueeIdlePhaseMs = 0;
          const next = this.marqueeIdleMessages[this.marqueeIdleIndex];
          this.applyMarqueeMessage(next.text, next.color, true);
        }
      } else if (this.marqueeIdlePhaseMs >= 3600) {
        this.marqueeIdleIndex = (this.marqueeIdleIndex + 1) % this.marqueeIdleMessages.length;
        this.marqueeIdlePhaseMs = 0;
        const next = this.marqueeIdleMessages[this.marqueeIdleIndex];
        this.applyMarqueeMessage(next.text, next.color, true);
      }
    }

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

    // 6. Animated payline shimmer, circular radial halos & winning cell pulses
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
      this.updateWinPillDisplay(nextCents);

      if (this.gridWinCalloutContainer.visible) {
        this.setFittedText(this.gridWinCalloutValue, formatBrlCurrency(nextCents), 360);
        const popScale = 1 + Math.sin(rawProgress * Math.PI) * 0.08;
        this.gridWinCalloutContainer.scale.set(popScale);
        if (this.gridWinGlowSprite) {
          this.gridWinGlowSprite.alpha = 0.48 + Math.sin(this.elapsedTime * 6) * 0.12;
        }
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
        this.updateWinPillDisplay(this.rollup.targetCents);
        if (this.gridWinCalloutContainer.visible) {
          this.setFittedText(
            this.gridWinCalloutValue,
            formatBrlCurrency(this.rollup.targetCents),
            360
          );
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

    // 8. Sparks & Bezier Wild-to-Envelope Energy Orbs update
    for (let i = this.bezierOrbs.length - 1; i >= 0; i--) {
      const orb = this.bezierOrbs[i];
      if (orb.delayMs > 0) {
        orb.delayMs -= deltaMS;
        continue;
      }
      orb.elapsedMs += deltaMS;
      const t = Math.min(1, orb.elapsedMs / Math.max(1, orb.durationMs));
      const evalBezier = (u: number) => {
        const inv = 1 - u;
        return {
          x: inv * inv * orb.p0.x + 2 * inv * u * orb.p1.x + u * u * orb.p2.x,
          y: inv * inv * orb.p0.y + 2 * inv * u * orb.p1.y + u * u * orb.p2.y,
        };
      };

      const pos = evalBezier(t);
      orb.head.visible = true;
      orb.head.position.set(pos.x, pos.y);
      orb.head.alpha = t < 0.15 ? t / 0.15 : 1 - Math.max(0, (t - 0.85) / 0.15) * 0.4;

      for (let k = 0; k < orb.trail.length; k++) {
        const ut = Math.max(0, t - (k + 1) * 0.045);
        const tp = evalBezier(ut);
        const clone = orb.trail[k];
        clone.visible = ut > 0;
        clone.position.set(tp.x, tp.y);
        clone.alpha = (1 - (k + 1) / (orb.trail.length + 1)) * 0.72 * orb.head.alpha;
      }

      if (t >= 1 && !orb.impactFired) {
        orb.impactFired = true;
        this.spawnSparks(orb.p2.x, orb.p2.y, 12, 5.2);
        this.tigerRig?.triggerWildImpact();
        orb.head.destroy();
        for (const clone of orb.trail) clone.destroy();
        this.bezierOrbs.splice(i, 1);
      }
    }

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
