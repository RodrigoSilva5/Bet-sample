export interface AeroAssets {
  sky: HTMLImageElement;
  moon: HTMLImageElement;
  biplane: HTMLImageElement;
  pilot: HTMLImageElement;
  propFrames: HTMLCanvasElement[];
  windMain: HTMLCanvasElement;
  windWisps: HTMLCanvasElement[];
  snowParticles: HTMLCanvasElement[];
  sparkles: HTMLCanvasElement[];
  mountainsFar: HTMLCanvasElement;
  mountainsMid: HTMLCanvasElement;
  forest: HTMLCanvasElement;
  cliffRunway: HTMLImageElement;
  lightsFence: HTMLImageElement;
}

const ASSET_PATHS = {
  biplane: '/assets/aistudio/001_62c506b8.png',
  pilot: '/assets/aistudio/002_9d61318b.png',
  propSheet: '/assets/aistudio/003_7f423e94.png',
  windSheet: '/assets/aistudio/004_0e218a5c.png',
  sky: '/assets/aistudio/005_29aef6cc.jpeg',
  moon: '/assets/aistudio/006_df3a3659.png',
  snowSheet: '/assets/aistudio/007_42cebfe6.jpeg',
  mountainsFar: '/assets/aistudio/008_90226614.jpeg',
  mountainsMid: '/assets/aistudio/009_0494bc1c.jpeg',
  forest: '/assets/aistudio/010_9c52eff4.jpeg',
  cliffRunway: '/assets/aistudio/011_33529fb7.png',
  lightsFence: '/assets/aistudio/012_854fa81d.png',
} as const;

let cachedPromise: Promise<AeroAssets> | null = null;
let cachedAssets: AeroAssets | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(new Error(`Failed to load ${src}: ${String(err)}`));
    img.src = src;
  });
}

/**
 * Flood-fills pure black sky from the top border down (for mountain/forest JPEGs)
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

  // Seed along top border and upper sides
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

  // Smooth 1px silhouette anti-aliasing along ridgeline boundary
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

/**
 * Slices a horizontal strip into N frame canvases.
 */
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

/**
 * Slices a sub-rectangle from an already transparent PNG sprite sheet.
 */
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

/**
 * Converts 5x5 black-background snow/sparkle JPEG into crisp alpha-keyed cells.
 */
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
      // Rows 0..2 (up to col 3) are soft snow orbs; row 2 col 4 and rows 3..4 are star sparkles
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

export function loadAeroAssets(): Promise<AeroAssets> {
  if (cachedAssets) return Promise.resolve(cachedAssets);
  if (cachedPromise) return cachedPromise;

  cachedPromise = Promise.all([
    loadImage(ASSET_PATHS.sky),
    loadImage(ASSET_PATHS.moon),
    loadImage(ASSET_PATHS.biplane),
    loadImage(ASSET_PATHS.pilot),
    loadImage(ASSET_PATHS.propSheet),
    loadImage(ASSET_PATHS.windSheet),
    loadImage(ASSET_PATHS.snowSheet),
    loadImage(ASSET_PATHS.mountainsFar),
    loadImage(ASSET_PATHS.mountainsMid),
    loadImage(ASSET_PATHS.forest),
    loadImage(ASSET_PATHS.cliffRunway),
    loadImage(ASSET_PATHS.lightsFence),
  ]).then(
    ([
      sky,
      moon,
      biplane,
      pilot,
      propSheet,
      windSheet,
      snowSheet,
      mountainsFarImg,
      mountainsMidImg,
      forestImg,
      cliffRunway,
      lightsFence,
    ]) => {
      const propFrames = sliceHorizontalStrip(propSheet, 4);

      // Wind sheet (1408x704): main wide wind/snow contrail left, two small wisps center & right
      const windW = windSheet.naturalWidth || 1408;
      const windH = windSheet.naturalHeight || 704;
      const windMain = sliceRegion(windSheet, 0, 0, Math.round(windW * 0.47), windH);
      const windWisps = [
        sliceRegion(windSheet, Math.round(windW * 0.47), 0, Math.round(windW * 0.25), windH),
        sliceRegion(windSheet, Math.round(windW * 0.72), 0, Math.round(windW * 0.28), windH),
      ];

      const { snowParticles, sparkles } = sliceBlackGridToAlpha(snowSheet, 5, 5);

      const mountainsFar = keyTopBlackSky(mountainsFarImg, 22);
      const mountainsMid = keyTopBlackSky(mountainsMidImg, 22);
      const forest = keyTopBlackSky(forestImg, 16);

      const assets: AeroAssets = {
        sky,
        moon,
        biplane,
        pilot,
        propFrames,
        windMain,
        windWisps,
        snowParticles,
        sparkles,
        mountainsFar,
        mountainsMid,
        forest,
        cliffRunway,
        lightsFence,
      };
      cachedAssets = assets;
      return assets;
    }
  );

  return cachedPromise;
}
