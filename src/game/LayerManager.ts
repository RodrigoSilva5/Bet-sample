import { Container } from 'pixi.js';

export const LayerZ = {
  BACKGROUND: 0,
  MASCOT: 20,
  PAGODA_FRAME: 30,
  REELS: 40,
  REEL_MASK: 45,
  GRID_FRAME: 50,
  MASCOT_FOREGROUND: 55,
  PAYLINES: 60,
  HUD: 70,
  VFX_PARTICLES: 80,
  WIN_OVERLAY: 90,
  MODAL: 100,
} as const;

export type LayerZValue = (typeof LayerZ)[keyof typeof LayerZ];

export class LayerManager {
  public readonly root: Container;
  private readonly layers = new Map<LayerZValue, Container>();

  constructor(parentContainer: Container) {
    this.root = parentContainer;
    this.root.sortableChildren = true;

    const orderedEntries = Object.entries(LayerZ) as [keyof typeof LayerZ, LayerZValue][];
    for (const [name, zIndex] of orderedEntries) {
      const layer = new Container();
      layer.label = `LAYER_${name}`;
      layer.zIndex = zIndex;
      this.layers.set(zIndex, layer);
      this.root.addChild(layer);
    }
    this.root.sortChildren();
  }

  public getLayer(zIndex: LayerZValue): Container {
    const layer = this.layers.get(zIndex);
    if (!layer) {
      throw new Error(`Layer zIndex ${zIndex} is not registered in LayerManager.`);
    }
    return layer;
  }

  public destroy(): void {
    this.layers.clear();
  }
}
