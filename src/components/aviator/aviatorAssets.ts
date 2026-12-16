export interface AeroAssets {
  sky: HTMLImageElement;
  biplane: HTMLImageElement;
  pilot: HTMLImageElement;
  propFrames: HTMLCanvasElement[];
  cliffRunway: HTMLImageElement;
  moon: HTMLImageElement | null;
  windMain: HTMLCanvasElement | null;
  windWisps: HTMLCanvasElement[];
  snowParticles: HTMLCanvasElement[];
  sparkles: HTMLCanvasElement[];
  mountainsFar: HTMLCanvasElement | null;
  mountainsMid: HTMLCanvasElement | null;
  forest: HTMLCanvasElement | null;
  lightsFence: HTMLImageElement | null;
}

const ASSET_PATHS = {
  biplane: '/assets/aviator-opt/biplane.webp',
  pilot: '/assets/aviator-opt/pilot.webp',
  propSheet: '/assets/aviator-opt/prop_sheet.webp',
  windSheet: '/assets/aviator-opt/wind_sheet.webp',
  sky: '/assets/aviator-opt/sky.webp',
  moon: '/assets/aviator-opt/moon.webp',
  snowSheet: '/assets/aviator-opt/snow_sheet.webp',
  mountainsFar: '/assets/aviator-opt/mountains_far.webp',
  mountainsMid: '/assets/aviator-opt/mountains_mid.webp',
  forest: '/assets/aviator-opt/forest.webp',
  cliffRunway: '/assets/aviator-opt/cliff_runway.webp',
  lightsFence: '/assets/aviator-opt/lights_fence.webp',
} as const;

let cachedPromise: Promise<AeroAssets> | null = null;
let cachedAssets: AeroAssets | null = null;
const partialListeners = new Set<(assets: AeroAssets) => void>();

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function loadImage(src: string, highPriority = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    if (highPriority) {
      (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
    }
    img.onload = async () => {
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Image is already loaded even if decode rejects
        }
      }
      resolve(img);
    };
    img.onerror = (err) => reject(new Error(`Failed to load ${src}: ${String(err)}`));
    img.src = src;
  });
}

function notifyPartial(assets: AeroAssets) {
  cachedAssets = assets;
  partialListeners.forEach((cb) => cb(assets));
}

/**
 * Flood-fills pure black sky from the top border down (for mountain/forest images)
 * and feathers 1px ridgeline edges so dark-blue mountain shadows & trees stay intact.
 */
function keyTopBlackSky(img: HTMLImageElement, blackThreshold: number): HTMLCanvasElement {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const total = w * h;
  const visited = new Uint8Array(total);
  const stack = new Int32Array(total);
  let sp = 0;

  const isSkyBlack = (idx: number): boolean => {
    const p = idx * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const mx = Math.max(r, g, b);
    return mx <= blackThreshold && r + g + b <= blackThreshold * 2.3;
  };

  for (let x = 0; x < w; x++) {
    if (isSkyBlack(x)) {
      visited[x] = 1;
      stack[sp++] = x;
    }
  }
  for (let y = 1; y < Math.floor(h * 0.72); y++) {
    const left = y * w;
    if (!visited[left] && isSkyBlack(left)) {
      visited[left] = 1;
      stack[sp++] = left;
    }
    const right = y * w + (w - 1);
    if (!visited[right] && isSkyBlack(right)) {
      visited[right] = 1;
      stack[sp++] = right;
    }
  }

  while (sp > 0) {
    const idx = stack[--sp];
    data[idx * 4 + 3] = 0;
    const x = idx % w;
    const y = (idx / w) | 0;

    if (x > 0) {
      const n = idx - 1;
      if (!visited[n] && isSkyBlack(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (x + 1 < w) {
      const n = idx + 1;
      if (!visited[n] && isSkyBlack(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (y > 0) {
      const n = idx - w;
      if (!visited[n] && isSkyBlack(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
    if (y + 1 < h) {
      const n = idx + w;
      if (!visited[n] && isSkyBlack(n)) {
        visited[n] = 1;
        stack[sp++] = n;
      }
    }
  }

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      if (visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w]) {
        const p = idx * 4;
        const lum = Math.max(data[p], data[p + 1], data[p + 2]);
        if (lum < blackThreshold + 24) {
          const factor = Math.min(1, Math.max(0.18, (lum - blackThreshold * 0.6) / 24));
          data[p + 3] = Math.round(255 * factor);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

function sliceHorizontalStrip(img: HTMLImageElement, count: number): HTMLCanvasElement[] {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const fw = Math.floor(w / count);
  const frames: HTMLCanvasElement[] = [];

  for (let i = 0; i < count; i++) {
    const c = document.createElement('canvas');
    c.width = fw;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, i * fw, 0, fw, h, 0, 0, fw, h);
    }
    frames.push(c);
  }
  return frames;
}

function sliceRegion(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  return c;
}

function sliceBlackGridToAlpha(img: HTMLImageElement, cols: number, rows: number) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const cellW = Math.floor(w / cols);
  const cellH = Math.floor(h / rows);

  const snowParticles: HTMLCanvasElement[] = [];
  const sparkles: HTMLCanvasElement[] = [];

  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const offCtx = off.getContext('2d');
  if (!offCtx) return { snowParticles, sparkles };

  offCtx.drawImage(img, 0, 0);
  const imgData = offCtx.getImageData(0, 0, w, h);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]);
    if (mx <= 10) {
      d[i + 3] = 0;
    } else {
      const alpha = Math.min(255, Math.round(((mx - 10) / 245) * 285));
      d[i + 3] = alpha;
      const boost = 255 / Math.max(1, mx);
      d[i] = Math.min(255, Math.round(d[i] * boost));
      d[i + 1] = Math.min(255, Math.round(d[i + 1] * boost));
      d[i + 2] = Math.min(255, Math.round(d[i + 2] * boost));
    }
  }
  offCtx.putImageData(imgData, 0, 0);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = document.createElement('canvas');
      cell.width = cellW;
      cell.height = cellH;
      const cCtx = cell.getContext('2d');
      if (cCtx) {
        cCtx.drawImage(off, c * cellW, r * cellH, cellW, cellH, 0, 0, cellW, cellH);
      }
      if (r < 2 || (r === 2 && c < 4)) {
        snowParticles.push(cell);
      } else {
        sparkles.push(cell);
      }
    }
  }

  return { snowParticles, sparkles };
}

export function getCachedAeroAssets(): AeroAssets | null {
  return cachedAssets;
}

export function loadAeroAssets(onProgress?: (assets: AeroAssets) => void): Promise<AeroAssets> {
  if (onProgress) {
    partialListeners.add(onProgress);
    if (cachedAssets) {
      onProgress(cachedAssets);
    }
  }
  if (cachedAssets && cachedAssets.lightsFence && cachedAssets.forest && cachedAssets.windMain) {
    return Promise.resolve(cachedAssets);
  }
  if (cachedPromise) return cachedPromise;

  // Tier 1 (sky + biplane + pilot + propeller + runway) loads first (~207KB total)
  // so the biplane renders immediately without waiting for scenic layers or CPU keying.
  const corePromise = Promise.all([
    loadImage(ASSET_PATHS.sky, true),
    loadImage(ASSET_PATHS.biplane, true),
    loadImage(ASSET_PATHS.pilot, true),
    loadImage(ASSET_PATHS.propSheet, true),
    loadImage(ASSET_PATHS.cliffRunway, true),
  ]).then(([sky, biplane, pilot, propSheet, cliffRunway]) => {
    const propFrames = sliceHorizontalStrip(propSheet, 4);
    const coreAssets: AeroAssets = {
      sky,
      biplane,
      pilot,
      propFrames,
      cliffRunway,
      moon: null,
      windMain: null,
      windWisps: [],
      snowParticles: [],
      sparkles: [],
      mountainsFar: null,
      mountainsMid: null,
      forest: null,
      lightsFence: null,
    };
    notifyPartial(coreAssets);
    return coreAssets;
  });

  // Tier 2 scenic parallax, wind, moon, lights, and snow particles load in parallel
  // and merge progressively into the active canvas.
  const windP = loadImage(ASSET_PATHS.windSheet);
  const moonP = loadImage(ASSET_PATHS.moon);
  const lightsP = loadImage(ASSET_PATHS.lightsFence);
  const snowP = loadImage(ASSET_PATHS.snowSheet);
  const farP = loadImage(ASSET_PATHS.mountainsFar);
  const midP = loadImage(ASSET_PATHS.mountainsMid);
  const forestP = loadImage(ASSET_PATHS.forest);

  cachedPromise = corePromise.then(async (base) => {
    let current = base;
    const patch = (next: Partial<AeroAssets>) => {
      current = { ...current, ...next };
      notifyPartial(current);
    };

    const [windSheet, moon, lightsFence] = await Promise.all([windP, moonP, lightsP]);
    const windW = windSheet.naturalWidth || 1024;
    const windH = windSheet.naturalHeight || 512;
    const windMain = sliceRegion(windSheet, 0, 0, Math.round(windW * 0.47), windH);
    const windWisps = [
      sliceRegion(windSheet, Math.round(windW * 0.47), 0, Math.round(windW * 0.25), windH),
      sliceRegion(windSheet, Math.round(windW * 0.72), 0, Math.round(windW * 0.28), windH),
    ];
    patch({ windMain, windWisps, moon, lightsFence });

    const [snowSheet, mountainsFarImg, mountainsMidImg, forestImg] = await Promise.all([
      snowP,
      farP,
      midP,
      forestP,
    ]);

    await yieldFrame();
    const { snowParticles, sparkles } = sliceBlackGridToAlpha(snowSheet, 5, 5);
    patch({ snowParticles, sparkles });

    await yieldFrame();
    const mountainsFar = keyTopBlackSky(mountainsFarImg, 24);
    patch({ mountainsFar });

    await yieldFrame();
    const mountainsMid = keyTopBlackSky(mountainsMidImg, 24);
    patch({ mountainsMid });

    await yieldFrame();
    const forest = keyTopBlackSky(forestImg, 18);
    patch({ forest });

    partialListeners.clear();
    return current;
  });

  return cachedPromise;
}

export function preloadAeroAssets(): void {
  loadAeroAssets().catch(() => {
    // Non-blocking background warm-up
  });
}
