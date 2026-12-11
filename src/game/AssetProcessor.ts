import { CanvasSource, Texture } from 'pixi.js';
import { ASSET_FALLBACK_URLS } from './config';

export type AssetProcessMode =
  | 'symbol'
  | 'symbolStrictOuter'
  | 'transparentCrop'
  | 'tigerMascot'
  | 'skyBackdrop'
  | 'sakuraBranches'
  | 'templeRoof'
  | 'archCornice'
  | 'reelFrameOnly'
  | 'templeArchFrame'
  | 'pagodaArch'
  | 'gridFrame'
  | 'gradesColunasFrame'
  | 'spinArrows'
  | 'crimsonFooterPanelOnly'
  | 'raw'
  | 'winHalo'
  | 'coinBurst';

export interface ProcessedAssetResult {
  texture: Texture;
  /** Normalized (0..1) transparent inner window bounds for gridFrame */
  innerRect?: { x: number; y: number; w: number; h: number };
  /** Normalized (0..1) vertical center of the integrated bottom red banner bar */
  bannerCenterYRatio?: number;
}

export interface TigerSpriteSequenceResult {
  textures: Texture[];
  width: number;
  height: number;
  /** Normalized Y (0..1) where the Tiger's flat torso waist sits cleanly on the gold cornice bar */
  waistYRatio: number;
  /** Normalized (0..1) center of the ? red envelope or open raised palm */
  envelopeNorm: { x: number; y: number };
}

export interface EnvelopeSpriteSequenceResult {
  textures: Texture[];
  width: number;
  height: number;
}

export interface GoldFooterOrnamentsResult {
  leftTexture: Texture;
  centerTexture: Texture;
  rightTexture: Texture;
  leftSize: { width: number; height: number };
  centerSize: { width: number; height: number };
  rightSize: { width: number; height: number };
  centerHoleNorm: { x: number; y: number };
  centerHoleDiam: { x: number; y: number };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

const MAX_CONCURRENT_IMAGE_FETCHES = 6;
const IMAGE_FETCH_TIMEOUT_MS = 10000;
let activeImageFetches = 0;
const fetchWaiters: Array<() => void> = [];
let preloadedStarted = false;

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

async function withFetchSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeImageFetches >= MAX_CONCURRENT_IMAGE_FETCHES) {
    await new Promise<void>((resolve) => fetchWaiters.push(resolve));
  }
  activeImageFetches++;
  try {
    return await task();
  } finally {
    activeImageFetches--;
    const next = fetchWaiters.shift();
    if (next) next();
  }
}

interface CachedSingleCanvasResult {
  canvas: HTMLCanvasElement;
  innerRect?: { x: number; y: number; w: number; h: number };
  bannerCenterYRatio?: number;
}

interface CachedTigerSequence {
  canvases: HTMLCanvasElement[];
  width: number;
  height: number;
  waistYRatio: number;
  envelopeNorm: { x: number; y: number };
}

interface CachedEnvelopeSequence {
  canvases: HTMLCanvasElement[];
  width: number;
  height: number;
}

const singleAssetCache = new Map<string, CachedSingleCanvasResult>();
const symbolSheetCache = new Map<string, Record<SymbolSheetAssetKey, HTMLCanvasElement>>();
const tigerSequenceCache = new Map<string, CachedTigerSequence>();
const envelopeSequenceCache = new Map<string, CachedEnvelopeSequence>();
const atlasComponentsCache = new Map<string, HTMLCanvasElement[]>();

function textureFromCanvas(canvas: HTMLCanvasElement): Texture {
  return new Texture({
    source: new CanvasSource({ resource: canvas }),
  });
}

function isExternalUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) && typeof window !== 'undefined' && !url.startsWith(window.location.origin);
}

async function decodeImageToCanvas(url: string, timeoutMs = IMAGE_FETCH_TIMEOUT_MS): Promise<HTMLCanvasElement> {
  return withFetchSlot(async () => {
    const startedAt = Date.now();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = window.setTimeout(() => controller?.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        signal: controller?.signal,
        credentials: 'same-origin',
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} loading image: ${url}`);
      }
      const blob = await response.blob();

      if (typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(blob);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) {
            throw new Error('Could not initialize 2D canvas context for asset processing.');
          }
          ctx.drawImage(bitmap, 0, 0);
          return canvas;
        } finally {
          bitmap.close();
        }
      }

      const objectUrl = URL.createObjectURL(blob);
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error(`Failed to decode image: ${url}`));
          img.src = objectUrl;
        });
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          throw new Error('Could not initialize 2D canvas context for asset processing.');
        }
        ctx.drawImage(img, 0, 0, w, h);
        return canvas;
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (fetchErr) {
      const remainingMs = timeoutMs - (Date.now() - startedAt);
      if (remainingMs < 1200) {
        throw fetchErr instanceof Error ? fetchErr : new Error(`Timeout loading image: ${url}`);
      }

      const img = new Image();
      if (isExternalUrl(url)) {
        img.crossOrigin = 'anonymous';
      }
      await new Promise<void>((resolve, reject) => {
        const imgTimer = window.setTimeout(
          () => reject(fetchErr instanceof Error ? fetchErr : new Error(`Timeout loading image: ${url}`)),
          remainingMs
        );
        img.onload = () => {
          window.clearTimeout(imgTimer);
          resolve();
        };
        img.onerror = () => {
          window.clearTimeout(imgTimer);
          reject(new Error(`Failed to load image: ${url}`));
        };
        img.src = url;
      });
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Could not initialize 2D canvas context for asset processing.');
      }
      ctx.drawImage(img, 0, 0, w, h);
      return canvas;
    } finally {
      window.clearTimeout(timeoutId);
    }
  });
}

/**
 * Gently warms browser HTTP cache for compact Fortune Tiger assets while the player
 * is on the lobby, so opening the slot stage requires zero network wait.
 */
export function preloadFortuneTigerAssets(urls: readonly string[]): void {
  if (preloadedStarted || typeof window === 'undefined') return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  preloadedStarted = true;

  const uniqueUrls = Array.from(new Set(urls));
  void (async () => {
    for (const url of uniqueUrls) {
      try {
        await withFetchSlot(async () => {
          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timer = window.setTimeout(() => controller?.abort(), 8000);
          try {
            await fetch(url, { signal: controller?.signal, credentials: 'same-origin' });
          } finally {
            window.clearTimeout(timer);
          }
        });
      } catch {
        // Ignore background prefetch errors
      }
    }
  })();
}

/**
 * Loads an image URL with bounded concurrency, timeout + fallback URL retry,
 * and returns a 2D canvas + ImageData.
 */
async function loadImageData(url: string): Promise<{
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imageData: ImageData;
}> {
  const fallbackUrl = ASSET_FALLBACK_URLS[url];
  const candidates = fallbackUrl && fallbackUrl !== url ? [url, fallbackUrl] : [url, url];
  let lastError: unknown = null;

  for (let attempt = 0; attempt < candidates.length; attempt++) {
    try {
      const canvas = await decodeImageToCanvas(candidates[attempt], IMAGE_FETCH_TIMEOUT_MS);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Could not initialize 2D canvas context for asset processing.');
      }
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return { canvas, ctx, imageData };
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Failed to load image: ${url}`);
}

/**
 * Flood-fills connected background pixels starting from seed pixels,
 * then applies 2-ring anti-aliased edge feathering and RGB color decontamination
 * so JPEG white fringes vanish cleanly against cream/gold reels without eating
 * into internal white fur or highlights.
 */
function floodFillBackground(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  isBgPixel: (r: number, g: number, b: number) => boolean,
  seeds: Array<[number, number]>,
  featherThresholdMinRgb = 204,
  featherMaxChroma = 32
): Uint8Array {
  const total = w * h;
  const visited = new Uint8Array(total);
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const idx = y * w + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    const off = idx * 4;
    if (isBgPixel(data[off], data[off + 1], data[off + 2])) {
      bgMask[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (const [sx, sy] of seeds) {
    tryEnqueue(sx, sy);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    if (x > 0) tryEnqueue(x - 1, y);
    if (x + 1 < w) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y + 1 < h) tryEnqueue(x, y + 1);
  }

  // Zero out alpha on detected background pixels
  for (let i = 0; i < total; i++) {
    if (bgMask[i]) {
      data[i * 4 + 3] = 0;
    }
  }

  // Build 2-ring outer boundary around transparent background (8-connected)
  const ring = new Uint8Array(total); // 1 = immediate neighbor, 2 = second ring
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (bgMask[idx]) continue;
      if (
        bgMask[idx - 1] ||
        bgMask[idx + 1] ||
        bgMask[idx - w] ||
        bgMask[idx + w] ||
        bgMask[idx - w - 1] ||
        bgMask[idx - w + 1] ||
        bgMask[idx + w - 1] ||
        bgMask[idx + w + 1]
      ) {
        ring[idx] = 1;
      }
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (bgMask[idx] || ring[idx] === 1) continue;
      if (
        ring[idx - 1] === 1 ||
        ring[idx + 1] === 1 ||
        ring[idx - w] === 1 ||
        ring[idx + w] === 1
      ) {
        ring[idx] = 2;
      }
    }
  }

  // Fringe feathering + RGB white-spill decontamination
  for (let i = 0; i < total; i++) {
    const dist = ring[i];
    if (dist === 0) continue;
    const off = i * 4;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    const chroma = maxC - minC;

    const minThresh = dist === 1 ? featherThresholdMinRgb - 22 : featherThresholdMinRgb;
    const chromaThresh = dist === 1 ? featherMaxChroma + 12 : featherMaxChroma;

    if (minC >= minThresh && chroma <= chromaThresh) {
      const lightnessRatio = clamp01((minC - minThresh) / Math.max(1, 250 - minThresh));
      const neutralRatio = 1 - clamp01(chroma / Math.max(1, chromaThresh));
      const spill = clamp01(lightnessRatio * (0.45 + 0.55 * neutralRatio));
      const fadeWeight = dist === 1 ? 0.94 : 0.62;
      const nextAlpha = Math.round(data[off + 3] * (1 - spill * fadeWeight));

      if (nextAlpha <= 14) {
        data[off + 3] = 0;
        continue;
      }

      data[off + 3] = nextAlpha;
      // Un-premultiply white JPEG halo spill so edge hue stays warm & saturated
      const decontam = Math.min(0.68, spill * 0.72);
      const denom = Math.max(0.32, 1 - decontam);
      data[off] = Math.max(0, Math.min(255, Math.round((r - 255 * decontam) / denom)));
      data[off + 1] = Math.max(0, Math.min(255, Math.round((g - 255 * decontam) / denom)));
      data[off + 2] = Math.max(0, Math.min(255, Math.round((b - 255 * decontam) / denom)));
    }
  }

  // Remove isolated 1px stray fringe specks floating in transparent air
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const off = idx * 4;
      if (data[off + 3] === 0) continue;
      let opaqueNeighbors = 0;
      if (data[(idx - 1) * 4 + 3] > 24) opaqueNeighbors++;
      if (data[(idx + 1) * 4 + 3] > 24) opaqueNeighbors++;
      if (data[(idx - w) * 4 + 3] > 24) opaqueNeighbors++;
      if (data[(idx + w) * 4 + 3] > 24) opaqueNeighbors++;
      if (opaqueNeighbors === 0) {
        data[off + 3] = 0;
      }
    }
  }

  return bgMask;
}

function getBorderSeeds(w: number, h: number): Array<[number, number]> {
  const seeds: Array<[number, number]> = [];
  for (let x = 0; x < w; x++) {
    seeds.push([x, 0], [x, h - 1]);
  }
  for (let y = 1; y < h - 1; y++) {
    seeds.push([0, y], [w - 1, y]);
  }
  return seeds;
}

function cropCanvasToOpaqueBounds(
  sourceCanvas: HTMLCanvasElement,
  data: Uint8ClampedArray,
  w: number,
  h: number,
  alphaCutoff = 12,
  pad = 2
): { canvas: HTMLCanvasElement; bounds: { minX: number; minY: number; cw: number; ch: number } } {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      if (data[(rowOff + x) * 4 + 3] > alphaCutoff) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      canvas: sourceCanvas,
      bounds: { minX: 0, minY: 0, cw: w, ch: h },
    };
  }

  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(w - 1, maxX + pad);
  maxY = Math.min(h - 1, maxY + pad);

  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const outCtx = out.getContext('2d');
  if (outCtx) {
    outCtx.drawImage(sourceCanvas, minX, minY, cw, ch, 0, 0, cw, ch);
  }
  return { canvas: out, bounds: { minX, minY, cw, ch } };
}

/**
 * Removes tiny disconnected opaque islands (JPEG noise specks, corner artifacts,
 * stray bottom-margin compression pixels) that would otherwise spoil tight cropping.
 */
function removeSmallOpaqueIslands(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  minComponentPixels: number,
  alphaThreshold = 24
): void {
  const total = w * h;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const component = new Int32Array(total);

  for (let start = 0; start < total; start++) {
    if (visited[start] || data[start * 4 + 3] <= alphaThreshold) continue;
    let head = 0;
    let tail = 0;
    visited[start] = 1;
    queue[tail++] = start;

    while (head < tail) {
      const idx = queue[head++];
      component[head - 1] = idx;
      const x = idx % w;
      const y = (idx - x) / w;

      const neighbors = [
        x > 0 ? idx - 1 : -1,
        x + 1 < w ? idx + 1 : -1,
        y > 0 ? idx - w : -1,
        y + 1 < h ? idx + w : -1,
      ];
      for (const n of neighbors) {
        if (n >= 0 && !visited[n] && data[n * 4 + 3] > alphaThreshold) {
          visited[n] = 1;
          queue[tail++] = n;
        }
      }
    }

    if (tail < minComponentPixels) {
      for (let i = 0; i < tail; i++) {
        data[component[i] * 4 + 3] = 0;
      }
    }
  }
}

function medianNumber(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.5)] ?? 0;
}

function detectCenterTransparentRect(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  seedCenterY = 0.58
): { x: number; y: number; w: number; h: number } {
  const cx = Math.floor(w * 0.5);
  const cy = Math.floor(h * seedCenterY);

  const isOpaqueSpan = (px: number, py: number, dx: number, dy: number): boolean => {
    let solid = 0;
    for (let step = 0; step < 3; step++) {
      const sx = Math.max(0, Math.min(w - 1, px + dx * step));
      const sy = Math.max(0, Math.min(h - 1, py + dy * step));
      if (data[(sy * w + sx) * 4 + 3] >= 48) solid++;
    }
    return solid >= 2;
  };

  const leftHits: number[] = [];
  const rightHits: number[] = [];
  for (let offsetY = -36; offsetY <= 36; offsetY += 9) {
    const sy = Math.max(1, Math.min(h - 2, cy + offsetY));
    let l = cx;
    while (l > 0 && !isOpaqueSpan(l, sy, -1, 0)) l--;
    let r = cx;
    while (r < w - 1 && !isOpaqueSpan(r, sy, 1, 0)) r++;
    if (r - l > w * 0.3) {
      leftHits.push(l);
      rightHits.push(r);
    }
  }

  const topHits: number[] = [];
  const bottomHits: number[] = [];
  for (let offsetX = -48; offsetX <= 48; offsetX += 12) {
    const sx = Math.max(1, Math.min(w - 2, cx + offsetX));
    let t = cy;
    while (t > 0 && !isOpaqueSpan(sx, t, 0, -1)) t--;
    let b = cy;
    while (b < h - 1 && !isOpaqueSpan(sx, b, 0, 1)) b++;
    if (b - t > h * 0.35) {
      topHits.push(t);
      bottomHits.push(b);
    }
  }

  if (
    leftHits.length === 0 ||
    rightHits.length === 0 ||
    topHits.length === 0 ||
    bottomHits.length === 0
  ) {
    return { x: 0.08, y: 0.07, w: 0.84, h: 0.89 };
  }

  const left = medianNumber(leftHits);
  const right = medianNumber(rightHits);
  const top = medianNumber(topHits);
  const bottom = medianNumber(bottomHits);

  if (right - left < w * 0.35 || bottom - top < h * 0.35) {
    return { x: 0.08, y: 0.07, w: 0.84, h: 0.89 };
  }

  return {
    x: left / w,
    y: top / h,
    w: (right - left) / w,
    h: (bottom - top) / h,
  };
}

export async function processGameAssetTexture(
  url: string,
  mode: AssetProcessMode
): Promise<ProcessedAssetResult> {
  const cacheKey = `${url}::${mode}`;
  const cached = singleAssetCache.get(cacheKey);
  if (cached) {
    return {
      texture: textureFromCanvas(cached.canvas),
      innerRect: cached.innerRect,
      bannerCenterYRatio: cached.bannerCenterYRatio,
    };
  }

  const cacheAndReturn = (
    outCanvas: HTMLCanvasElement,
    innerRect?: { x: number; y: number; w: number; h: number },
    bannerCenterYRatio?: number
  ): ProcessedAssetResult => {
    singleAssetCache.set(cacheKey, {
      canvas: outCanvas,
      innerRect,
      bannerCenterYRatio,
    });
    return {
      texture: textureFromCanvas(outCanvas),
      innerRect,
      bannerCenterYRatio,
    };
  };

  const { canvas, ctx, imageData } = await loadImageData(url);
  await yieldToMainThread();
  try {
    const { data, width: w, height: h } = imageData;
    const total = w * h;

    if (mode === 'raw') {
      return cacheAndReturn(canvas);
    }

    if (mode === 'crimsonFooterPanelOnly') {
      const hasNativeAlpha = data[3] < 20 && data[(w - 1) * 4 + 3] < 20;
      if (hasNativeAlpha) {
        const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 16, 0);
        return cacheAndReturn(cropped.canvas);
      }
      // Legacy fallback: slice off the top 23.5% redundant red banner bar
      const startY = Math.floor(h * 0.235);
      const outH = Math.max(1, h - startY);
      const out = document.createElement('canvas');
      out.width = w;
      out.height = outH;
      const outCtx = out.getContext('2d');
      if (outCtx) {
        outCtx.drawImage(canvas, 0, startY, w, outH, 0, 0, w, outH);
      }
      return cacheAndReturn(out);
    }

    if (mode === 'spinArrows') {
      const hasNativeAlpha = data[3] < 20 && data[(w - 1) * 4 + 3] < 20;
      if (!hasNativeAlpha) {
        const seeds = getBorderSeeds(w, h);
        seeds.push(
          [Math.floor(w * 0.5), Math.floor(h * 0.5)],
          [Math.floor(w * 0.5), Math.floor(h * 0.25)],
          [Math.floor(w * 0.5), Math.floor(h * 0.75)]
        );
        floodFillBackground(
          data,
          w,
          h,
          (r, g, b) => {
            const minC = Math.min(r, g, b);
            const chroma = Math.max(r, g, b) - minC;
            return minC >= 228 && chroma <= 24;
          },
          seeds,
          208,
          28
        );
      }

      // Discard the outer thin reference circle (r > 0.325 * minDim) leaving only the twin curved 3D swirl arrows centered at (w/2, h/2)
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxArrowR = Math.min(w, h) * 0.325;
      let maxHalf = 16;
      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          const off = (rowOff + x) * 4;
          if (data[off + 3] <= 12) continue;
          const dx = x - cx;
          const dy = y - cy;
          if (Math.hypot(dx, dy) > maxArrowR) {
            data[off + 3] = 0;
          } else if (data[off + 3] > 20) {
            maxHalf = Math.max(maxHalf, Math.ceil(Math.abs(dx)), Math.ceil(Math.abs(dy)));
          }
        }
      }
      ctx.putImageData(imageData, 0, 0);

      const halfBox = Math.min(Math.floor(Math.min(w, h) * 0.5), maxHalf + 4);
      const sx = Math.max(0, Math.round(cx - halfBox));
      const sy = Math.max(0, Math.round(cy - halfBox));
      const side = Math.max(1, Math.min(w - sx, h - sy, halfBox * 2));
      const out = document.createElement('canvas');
      out.width = side;
      out.height = side;
      const outCtx = out.getContext('2d');
      if (outCtx) {
        outCtx.drawImage(canvas, sx, sy, side, side, 0, 0, side, side);
      }
      return cacheAndReturn(out);
    }

    if (mode === 'gradesColunasFrame') {
      const hasNativeAlpha =
        data[3] < 20 &&
        data[(w - 1) * 4 + 3] < 20 &&
        data[(Math.floor(h * 0.45) * w + Math.floor(w * 0.5)) * 4 + 3] < 20;

      if (!hasNativeAlpha) {
        const seeds = getBorderSeeds(w, h);
        for (const colFrac of [0.24, 0.5, 0.76]) {
          for (const rowFrac of [0.38, 0.46, 0.54]) {
            seeds.push([Math.floor(w * colFrac), Math.floor(h * rowFrac)]);
          }
        }
        floodFillBackground(
          data,
          w,
          h,
          (r, g, b) => {
            const minC = Math.min(r, g, b);
            const chroma = Math.max(r, g, b) - minC;
            return minC >= 224 && chroma <= 26;
          },
          seeds,
          196,
          32
        );
        removeSmallOpaqueIslands(data, w, h, 100);
        ctx.putImageData(imageData, 0, 0);
      }

      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 18, 0);
      const cw = cropped.canvas.width;
      const ch = cropped.canvas.height;
      const croppedCtx = cropped.canvas.getContext('2d');
      const cData = croppedCtx
        ? croppedCtx.getImageData(0, 0, cw, ch).data
        : data;

      const isOpaqueAt = (px: number, py: number) =>
        cData[(Math.max(0, Math.min(ch - 1, py)) * cw + Math.max(0, Math.min(cw - 1, px))) * 4 + 3] >= 40;

      // Scan col 0 (x=0.22*cw) & col 2 (x=0.78*cw) so the thick middle gold dividers do not interrupt innerRect span
      const seedY = Math.floor(ch * 0.45);
      const col0X = Math.floor(cw * 0.22);
      const col2X = Math.floor(cw * 0.78);

      let topY = seedY;
      while (topY > 0 && !isOpaqueAt(col0X, topY)) topY--;
      let botY = seedY;
      while (botY < ch - 1 && !isOpaqueAt(col0X, botY)) botY++;
      let leftX = col0X;
      while (leftX > 0 && !isOpaqueAt(leftX, seedY)) leftX--;
      let rightX = col2X;
      while (rightX < cw - 1 && !isOpaqueAt(rightX, seedY)) rightX++;

      // Locate vertical center of the integrated crimson message banner bar below botY
      const midX = Math.floor(cw * 0.5);
      let rMin = ch;
      let rMax = -1;
      for (let y = botY + 1; y < ch; y++) {
        const off = (y * cw + midX) * 4;
        if (cData[off + 3] > 80 && cData[off] > 130 && cData[off + 1] < 70 && cData[off + 2] < 70) {
          if (y < rMin) rMin = y;
          if (y > rMax) rMax = y;
        }
      }
      const bannerCenterYRatio = rMax > rMin ? ((rMin + rMax) * 0.5) / ch : 0.9276;

      return cacheAndReturn(
        cropped.canvas,
        {
          x: (leftX + 1) / cw,
          y: (topY + 1) / ch,
          w: Math.max(0.5, (rightX - leftX - 1) / cw),
          h: Math.max(0.5, (botY - topY - 1) / ch),
        },
        bannerCenterYRatio
      );
    }

    if (mode === 'transparentCrop') {
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 14, 2);
      return cacheAndReturn(cropped.canvas);
    }

    if (mode === 'skyBackdrop') {
      const lowerUrl = url.toLowerCase();
      if (lowerUrl.endsWith('.png') || lowerUrl.endsWith('.webp')) {
        return cacheAndReturn(canvas);
      }
      // Crop bottom 3% strip so any edge margin from legacy sky JPG is cleanly removed
      const cropH = Math.max(1, Math.floor(h * 0.97));
      const out = document.createElement('canvas');
      out.width = w;
      out.height = cropH;
      const outCtx = out.getContext('2d');
      if (outCtx) {
        outCtx.drawImage(canvas, 0, 0, w, cropH, 0, 0, w, cropH);
      }
      return cacheAndReturn(out);
    }

    if (mode === 'sakuraBranches') {
      // Preserve native RGBA alpha directly when corner pixels are already transparent
      const cornerAlpha = Math.min(
        data[(Math.floor(h * 0.5) * w + Math.floor(w * 0.5)) * 4 + 3],
        data[((h - 1) * w + Math.floor(w * 0.5)) * 4 + 3]
      );
      if (cornerAlpha < 20) {
        return cacheAndReturn(canvas);
      }
      const seeds = getBorderSeeds(w, h);
      seeds.push([Math.floor(w * 0.5), Math.floor(h * 0.5)]);
      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 238 && chroma <= 14;
        },
        seeds,
        215,
        22
      );
      ctx.putImageData(imageData, 0, 0);
      return cacheAndReturn(canvas);
    }

    if (mode === 'templeRoof') {
      // Preserve native RGBA transparency & full dragon-plaque pillars on transparent PNG roofs
      const hasNativeAlpha =
        data[3] < 20 &&
        data[(w - 1) * 4 + 3] < 20 &&
        data[(Math.floor(h * 0.85) * w + Math.floor(w * 0.5)) * 4 + 3] < 20;
      if (hasNativeAlpha) {
        const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 16, 2);
        return cacheAndReturn(cropped.canvas);
      }

      // Legacy JPEG fallback: slice vertical lower pillars and flood-fill white background
      const cropX = Math.floor(w * 0.04);
      const cropW = Math.max(1, Math.floor(w * 0.92));
      const sliceH = Math.max(1, Math.floor(h * 0.61));
      const slicedCanvas = document.createElement('canvas');
      slicedCanvas.width = cropW;
      slicedCanvas.height = sliceH;
      const slicedCtx = slicedCanvas.getContext('2d', { willReadFrequently: true });
      if (!slicedCtx) {
        return cacheAndReturn(canvas);
      }
      slicedCtx.drawImage(canvas, cropX, 0, cropW, sliceH, 0, 0, cropW, sliceH);
      const slicedImg = slicedCtx.getImageData(0, 0, cropW, sliceH);
      const sData = slicedImg.data;

      const seeds = getBorderSeeds(cropW, sliceH);
      const cx = Math.floor(cropW * 0.5);
      for (let dx = -80; dx <= 80; dx += 16) {
        seeds.push([cx + dx, sliceH - 2]);
        seeds.push([cx + dx, Math.max(1, sliceH - 18)]);
      }
      floodFillBackground(
        sData,
        cropW,
        sliceH,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 230 && chroma <= 20;
        },
        seeds,
        204,
        28
      );
      removeSmallOpaqueIslands(sData, cropW, sliceH, 80);
      slicedCtx.putImageData(slicedImg, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(slicedCanvas, sData, cropW, sliceH, 20, 2);
      return cacheAndReturn(cropped.canvas);
    }

    if (mode === 'archCornice') {
      // Strip white exterior + bright cream/beige interior of the arched niche so blue sky stays visible behind Tiger
      const seeds = getBorderSeeds(w, h);
      const cx = Math.floor(w * 0.5);
      for (let dy = -30; dy <= 30; dy += 10) {
        for (let dx = -25; dx <= 25; dx += 10) {
          seeds.push([cx + dx, Math.floor(h * 0.56) + dy]);
        }
      }
      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 224 && chroma <= 28;
        },
        seeds,
        198,
        36
      );
      removeSmallOpaqueIslands(data, w, h, 80);
      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 18, 2);
      return cacheAndReturn(cropped.canvas);
    }

    if (mode === 'reelFrameOnly') {
      // Slice off the top shallow arch above the gold cornice dragon scrolls (y < 0.282*h),
      // leaving ONLY the crisp gold cornice bar + slim crimson pillars (4,2,1,3,5 & 5,2,1,3,4) + bottom gold bar.
      const sliceY = Math.floor(h * 0.282);
      const sliceH = Math.max(1, h - sliceY);
      const slicedCanvas = document.createElement('canvas');
      slicedCanvas.width = w;
      slicedCanvas.height = sliceH;
      const slicedCtx = slicedCanvas.getContext('2d', { willReadFrequently: true });
      if (!slicedCtx) {
        return cacheAndReturn(canvas);
      }
      slicedCtx.drawImage(canvas, 0, sliceY, w, sliceH, 0, 0, w, sliceH);
      const slicedImg = slicedCtx.getImageData(0, 0, w, sliceH);
      const sData = slicedImg.data;

      const seeds = getBorderSeeds(w, sliceH);
      const cx = Math.floor(w * 0.5);
      const reelCy = Math.floor(sliceH * 0.54);
      for (let dy = -45; dy <= 45; dy += 9) {
        for (let dx = -45; dx <= 45; dx += 9) {
          seeds.push([cx + dx, reelCy + dy]);
        }
      }

      floodFillBackground(
        sData,
        w,
        sliceH,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 198 && chroma <= 24;
        },
        seeds,
        176,
        34
      );
      removeSmallOpaqueIslands(sData, w, sliceH, 120);
      slicedCtx.putImageData(slicedImg, 0, 0);

      const cropped = cropCanvasToOpaqueBounds(slicedCanvas, sData, w, sliceH, 20, 2);
      const croppedCtx = cropped.canvas.getContext('2d');
      const croppedData = croppedCtx
        ? croppedCtx.getImageData(0, 0, cropped.canvas.width, cropped.canvas.height).data
        : sData;
      const innerRect = detectCenterTransparentRect(
        croppedData,
        cropped.canvas.width,
        cropped.canvas.height,
        0.54
      );
      return cacheAndReturn(cropped.canvas, innerRect);
    }

    if (mode === 'templeArchFrame') {
      // Seed outer border, upper wooden archway opening (for Tiger + sky), and center 3x3 reel window
      const seeds = getBorderSeeds(w, h);
      const cx = Math.floor(w * 0.5);
      for (let dy = -14; dy <= 14; dy += 7) {
        for (let dx = -24; dx <= 24; dx += 8) {
          seeds.push([cx + dx, Math.floor(h * 0.25) + dy]);
        }
      }
      const reelCy = Math.floor(h * 0.62);
      for (let dy = -40; dy <= 40; dy += 10) {
        for (let dx = -40; dx <= 40; dx += 10) {
          seeds.push([cx + dx, reelCy + dy]);
        }
      }

      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 198 && chroma <= 24;
        },
        seeds,
        176,
        34
      );
      removeSmallOpaqueIslands(data, w, h, 120);
      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 18, 2);
      const croppedCtx = cropped.canvas.getContext('2d');
      const croppedData = croppedCtx
        ? croppedCtx.getImageData(0, 0, cropped.canvas.width, cropped.canvas.height).data
        : data;
      const innerRect = detectCenterTransparentRect(
        croppedData,
        cropped.canvas.width,
        cropped.canvas.height,
        0.64
      );
      return cacheAndReturn(cropped.canvas, innerRect);
    }

    if (mode === 'winHalo') {
      // Convert square golden starburst on white background into smooth additive golden radial halo
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.min(w, h) * 0.48;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = y * w + x;
          const off = idx * 4;
          const r = data[off];
          const g = data[off + 1];
          const b = data[off + 2];

          const dx = (x - cx) / maxR;
          const dy = (y - cy) / maxR;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const radialFade = 1 - smoothstep(0.38, 0.94, dist);

          // Pure white margins have low gold chroma and sit near outer edge
          const goldRichness = clamp01((r - b) / 68 + (g - b) / 96);
          const brightness = (r * 0.35 + g * 0.45 + b * 0.2) / 255;
          const centerCore = 1 - smoothstep(0.04, 0.32, dist);
          const alpha = clamp01(radialFade * Math.max(goldRichness * 0.95, centerCore * brightness));

          data[off] = 255;
          data[off + 1] = Math.min(255, Math.round(205 + brightness * 42));
          data[off + 2] = Math.min(255, Math.round(70 + centerCore * 130));
          data[off + 3] = Math.round(alpha * 245);
        }
      }
      ctx.putImageData(imageData, 0, 0);
      return cacheAndReturn(canvas);
    }

    if (mode === 'coinBurst') {
      // Key out pure white between flying gold coins
      for (let i = 0; i < total; i++) {
        const off = i * 4;
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        const minC = Math.min(r, g, b);
        const chroma = Math.max(r, g, b) - minC;
        if (minC >= 242 && chroma <= 16) {
          data[off + 3] = 0;
        } else if (minC >= 216 && chroma <= 26) {
          const a = clamp01((248 - minC) / 32);
          data[off + 3] = Math.round(255 * a);
        }
      }
      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 14, 4);
      return cacheAndReturn(cropped.canvas);
    }

    if (mode === 'symbol') {
      // Outer flood-fill + safe interior pure-white pocket removal (for loops like Jade ring / Firecracker cord)
      const seeds = getBorderSeeds(w, h);
      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 242 && chroma <= 14;
        },
        seeds
      );

      // Remove enclosed pure neutral white loops (safe: symbols have colored interiors)
      for (let i = 0; i < total; i++) {
        const off = i * 4;
        if (data[off + 3] === 0) continue;
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        const minC = Math.min(r, g, b);
        const chroma = Math.max(r, g, b) - minC;
        if (minC >= 247 && chroma <= 8) {
          data[off + 3] = 0;
        }
      }

      removeSmallOpaqueIslands(data, w, h, 48);
      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 18, 2);
      return cacheAndReturn(cropped.canvas);
    }

    if (mode === 'symbolStrictOuter' || mode === 'tigerMascot') {
      // Strict edge-connected BFS so white tiger fur/belly/teeth are 100% preserved,
      // plus small-island cleanup so stray JPEG margin specks never distort tight bounds.
      const seeds = getBorderSeeds(w, h);
      const minRgb = mode === 'tigerMascot' ? 236 : 242;
      const maxChroma = mode === 'tigerMascot' ? 16 : 14;
      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= minRgb && chroma <= maxChroma;
        },
        seeds,
        mode === 'tigerMascot' ? 214 : 218,
        mode === 'tigerMascot' ? 26 : 22
      );

      removeSmallOpaqueIslands(data, w, h, mode === 'tigerMascot' ? 220 : 64);
      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(
        canvas,
        data,
        w,
        h,
        mode === 'tigerMascot' ? 28 : 18,
        2
      );
      return cacheAndReturn(cropped.canvas);
    }

    if (mode === 'gridFrame') {
      // Seed BOTH outer perimeter AND inner 3x3 window center so the white center opens cleanly
      const seeds = getBorderSeeds(w, h);
      const cx = Math.floor(w * 0.5);
      const cy = Math.floor(h * 0.58);
      for (let dy = -30; dy <= 30; dy += 10) {
        for (let dx = -30; dx <= 30; dx += 10) {
          seeds.push([cx + dx, cy + dy]);
        }
      }

      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 238 && chroma <= 18;
        },
        seeds,
        210,
        26
      );

      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 20, 2);
      const croppedCtx = cropped.canvas.getContext('2d');
      const croppedData = croppedCtx
        ? croppedCtx.getImageData(0, 0, cropped.canvas.width, cropped.canvas.height).data
        : data;
      const innerRect = detectCenterTransparentRect(
        croppedData,
        cropped.canvas.width,
        cropped.canvas.height
      );

      return cacheAndReturn(cropped.canvas, innerRect);
    }

    if (mode === 'pagodaArch') {
      // Strip white letterbox margins + pale blue cloudy sky + lower white archway opening
      const seeds = getBorderSeeds(w, h);
      // Also seed the center lower arch entrance & upper sky corners
      seeds.push(
        [Math.floor(w * 0.5), Math.floor(h * 0.78)],
        [Math.floor(w * 0.5), Math.floor(h * 0.72)],
        [Math.floor(w * 0.36), Math.floor(h * 0.24)],
        [Math.floor(w * 0.64), Math.floor(h * 0.24)]
      );

      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const maxC = Math.max(r, g, b);
          const chroma = maxC - minC;
          // Pure white letterbox/archway
          if (minC >= 232 && chroma <= 24) return true;
          // Pale sky blue & cloud haze (blue >= red, bright, low green excess, not pink blossom)
          if (b >= 178 && g >= 165 && b >= r - 2 && r - g <= 12 && b - r <= 68 && g - b <= 10) {
            return true;
          }
          return false;
        },
        seeds,
        198,
        34
      );

      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 18, 2);
      return cacheAndReturn(cropped.canvas);
    }

    return cacheAndReturn(canvas);
  } catch {
    return cacheAndReturn(canvas);
  }
}

/**
 * Loads all sequential Tiger frames and crops them using a SINGLE shared union
 * bounding box so waist, torso, and front paw stay pixel-locked across frames
 * with zero vertical/horizontal jitter.
 */
export async function processTigerSpriteSequence(
  urls: readonly string[]
): Promise<TigerSpriteSequenceResult> {
  const loadedFrames = await Promise.all(urls.map((url) => loadImageData(url)));
  if (loadedFrames.length === 0) {
    throw new Error('processTigerSpriteSequence requires at least one frame URL.');
  }

  const refW = loadedFrames[0].imageData.width;
  const refH = loadedFrames[0].imageData.height;

  let uMinX = refW;
  let uMinY = refH;
  let uMaxX = -1;
  let uMaxY = -1;

  for (const frame of loadedFrames) {
    const { data, width: w, height: h } = frame.imageData;
    const seeds = getBorderSeeds(w, h);
    floodFillBackground(
      data,
      w,
      h,
      (r, g, b) => {
        const minC = Math.min(r, g, b);
        const chroma = Math.max(r, g, b) - minC;
        return minC >= 238 && chroma <= 14;
      },
      seeds,
      214,
      24
    );
    removeSmallOpaqueIslands(data, w, h, 240, 24);
    frame.ctx.putImageData(frame.imageData, 0, 0);

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        if (data[(rowOff + x) * 4 + 3] > 28) {
          if (x < uMinX) uMinX = x;
          if (x > uMaxX) uMaxX = x;
          if (y < uMinY) uMinY = y;
          if (y > uMaxY) uMaxY = y;
        }
      }
    }
  }

  if (uMaxX < uMinX || uMaxY < uMinY) {
    uMinX = 0;
    uMinY = 0;
    uMaxX = refW - 1;
    uMaxY = refH - 1;
  } else {
    uMinX = Math.max(0, uMinX - 2);
    uMinY = Math.max(0, uMinY - 2);
    uMaxX = Math.min(refW - 1, uMaxX + 2);
    uMaxY = Math.min(refH - 1, uMaxY + 2);
  }

  const cw = Math.max(1, uMaxX - uMinX + 1);
  const ch = Math.max(1, uMaxY - uMinY + 1);

  // Detect horizontal waist cut line on Frame 0 where paw-only overhang meets full torso cut
  const baseData = loadedFrames[0].imageData.data;
  let waistRow = Math.round(uMinY + ch * 0.86);
  for (let y = uMaxY; y >= uMinY + Math.floor(ch * 0.45); y--) {
    let rowMinX = refW;
    let rowMaxX = -1;
    const rowOff = y * refW;
    for (let x = uMinX; x <= uMaxX; x++) {
      if (baseData[(rowOff + x) * 4 + 3] > 48) {
        if (x < rowMinX) rowMinX = x;
        if (x > rowMaxX) rowMaxX = x;
      }
    }
    const span = rowMaxX >= rowMinX ? rowMaxX - rowMinX + 1 : 0;
    if (span >= cw * 0.48) {
      waistRow = y;
      break;
    }
  }

  const textures = loadedFrames.map((frame) => {
    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const outCtx = out.getContext('2d');
    if (outCtx) {
      outCtx.drawImage(frame.canvas, uMinX, uMinY, cw, ch, 0, 0, cw, ch);
    }
    return Texture.from(out);
  });

  // Fixed center of the ? red envelope inside the 864x1157 Tiger coordinate space
  const envOriginX = refW * 0.148;
  const envOriginY = refH * 0.244;

  return {
    textures,
    width: cw,
    height: ch,
    waistYRatio: clamp01((waistRow - uMinY) / ch),
    envelopeNorm: {
      x: clamp01((envOriginX - uMinX) / cw),
      y: clamp01((envOriginY - uMinY) / ch),
    },
  };
}

/**
 * Internal helper: extracts 6 row-major cells from a 2x3 transparent Tiger sheet
 * with gap detection and per-cell waist/palm metrics.
 */
async function extractCellsFrom2x3Sheet(url: string): Promise<{
  canvas: HTMLCanvasElement;
  cells: Array<{
    minX: number;
    minY: number;
    cw: number;
    ch: number;
    waistRow: number;
    pawLocalX: number;
    pawLocalY: number;
  }>;
}> {
  const { canvas, ctx, imageData } = await loadImageData(url);
  const { data, width: w, height: h } = imageData;

  const hasNativeAlpha = data[3] < 20 && data[(w - 1) * 4 + 3] < 20;
  if (!hasNativeAlpha) {
    const seeds = getBorderSeeds(w, h);
    floodFillBackground(
      data,
      w,
      h,
      (r, g, b) => {
        const minC = Math.min(r, g, b);
        const chroma = Math.max(r, g, b) - minC;
        return minC >= 238 && chroma <= 14;
      },
      seeds,
      214,
      24
    );
    removeSmallOpaqueIslands(data, w, h, 200, 24);
    ctx.putImageData(imageData, 0, 0);
  }

  interface SlicedCellMeta {
    minX: number;
    minY: number;
    cw: number;
    ch: number;
    waistRow: number;
    pawLocalX: number;
    pawLocalY: number;
  }

  const colBounds = [0, Math.floor(w / 3), Math.floor((2 * w) / 3), w];
  const cellsByRow: [SlicedCellMeta[], SlicedCellMeta[]] = [[], []];

  for (let col = 0; col < 3; col++) {
    const x0 = colBounds[col];
    const x1 = colBounds[col + 1];

    const scanTop = Math.floor(h * 0.42);
    const scanBot = Math.floor(h * 0.64);
    let bestRunStart = -1;
    let bestRunLen = 0;
    let curRunStart = -1;
    let curRunLen = 0;

    for (let y = scanTop; y <= scanBot; y++) {
      let anyOpaque = false;
      const rowOff = y * w;
      for (let x = x0; x < x1; x++) {
        if (data[(rowOff + x) * 4 + 3] > 20) {
          anyOpaque = true;
          break;
        }
      }
      if (!anyOpaque) {
        if (curRunStart === -1) curRunStart = y;
        curRunLen++;
        if (curRunLen > bestRunLen) {
          bestRunLen = curRunLen;
          bestRunStart = curRunStart;
        }
      } else {
        curRunStart = -1;
        curRunLen = 0;
      }
    }

    const splitY =
      bestRunLen >= 4 ? Math.round(bestRunStart + bestRunLen * 0.5) : Math.floor(h * 0.534);

    const rowRanges: Array<[number, number, number]> = [
      [0, 0, splitY],
      [1, splitY, h],
    ];

    for (const [rIdx, yStart, yEnd] of rowRanges) {
      let minX = x1;
      let minY = yEnd;
      let maxX = x0 - 1;
      let maxY = yStart - 1;

      for (let y = yStart; y < yEnd; y++) {
        const rowOff = y * w;
        for (let x = x0; x < x1; x++) {
          if (data[(rowOff + x) * 4 + 3] > 24) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        minX = x0;
        minY = yStart;
        maxX = x1 - 1;
        maxY = yEnd - 1;
      }

      const cw = Math.max(1, maxX - minX + 1);
      const ch = Math.max(1, maxY - minY + 1);

      let waistRow = maxY;
      for (let y = maxY; y >= minY + Math.floor(ch * 0.5); y--) {
        let lx = x1;
        let rx = x0 - 1;
        const rowOff = y * w;
        for (let x = minX; x <= maxX; x++) {
          if (data[(rowOff + x) * 4 + 3] > 48) {
            if (x < lx) lx = x;
            if (x > rx) rx = x;
          }
        }
        if (rx >= lx && rx - lx + 1 >= cw * 0.48) {
          waistRow = y;
          break;
        }
      }

      let pawSumX = 0;
      let pawSumY = 0;
      let pawCnt = 0;
      const pawY0 = minY + Math.floor(ch * 0.25);
      const pawY1 = minY + Math.floor(ch * 0.65);
      const pawX1 = minX + Math.floor(cw * 0.24);
      for (let y = pawY0; y <= pawY1; y++) {
        const rowOff = y * w;
        for (let x = minX; x <= pawX1; x++) {
          if (data[(rowOff + x) * 4 + 3] > 48) {
            pawSumX += x - minX;
            pawSumY += y - minY;
            pawCnt++;
          }
        }
      }

      cellsByRow[rIdx].push({
        minX,
        minY,
        cw,
        ch,
        waistRow,
        pawLocalX: pawCnt > 0 ? pawSumX / pawCnt : cw * 0.14,
        pawLocalY: pawCnt > 0 ? pawSumY / pawCnt : ch * 0.44,
      });
    }
  }

  return {
    canvas,
    cells: [...cellsByRow[0], ...cellsByRow[1]],
  };
}

/**
 * Combines two 2x3 Tiger sheets (6 Idle/Blink frames + 6 Tease/Win frames) into ONE
 * waist-locked 12-frame sequence with a shared canvas dimension so Idle, Blink, Tease,
 * and Win transitions have zero pixel jitter.
 */
export async function processCombinedTigerSheets2x3(
  idleBlinkUrl: string,
  teaseWinUrl: string
): Promise<TigerSpriteSequenceResult> {
  const cacheKey = `${idleBlinkUrl}::${teaseWinUrl}`;
  const cached = tigerSequenceCache.get(cacheKey);
  if (cached) {
    return {
      textures: cached.canvases.map((c) => textureFromCanvas(c)),
      width: cached.width,
      height: cached.height,
      waistYRatio: cached.waistYRatio,
      envelopeNorm: cached.envelopeNorm,
    };
  }

  const [idleSheet, teaseWinSheet] = await Promise.all([
    extractCellsFrom2x3Sheet(idleBlinkUrl),
    extractCellsFrom2x3Sheet(teaseWinUrl),
  ]);

  const allEntries = [
    ...idleSheet.cells.map((cell) => ({ canvas: idleSheet.canvas, cell })),
    ...teaseWinSheet.cells.map((cell) => ({ canvas: teaseWinSheet.canvas, cell })),
  ];

  const pad = 2;
  let maxW = 1;
  let maxAboveWaist = 1;
  let maxBelowWaist = 1;

  for (const { cell } of allEntries) {
    maxW = Math.max(maxW, cell.cw + pad * 2);
    maxAboveWaist = Math.max(maxAboveWaist, cell.waistRow - cell.minY + pad);
    maxBelowWaist = Math.max(maxBelowWaist, cell.minY + cell.ch - cell.waistRow + pad);
  }

  const sharedW = maxW;
  const sharedWaistY = maxAboveWaist;
  const sharedH = maxAboveWaist + maxBelowWaist;

  let avgPawX = 0;
  let avgPawY = 0;

  const canvases = allEntries.map(({ canvas, cell }) => {
    const out = document.createElement('canvas');
    out.width = sharedW;
    out.height = sharedH;
    const outCtx = out.getContext('2d');
    const destX = Math.round((sharedW - cell.cw) * 0.5);
    const destY = sharedWaistY - (cell.waistRow - cell.minY);
    avgPawX += destX + cell.pawLocalX;
    avgPawY += destY + cell.pawLocalY;
    if (outCtx) {
      outCtx.drawImage(canvas, cell.minX, cell.minY, cell.cw, cell.ch, destX, destY, cell.cw, cell.ch);
    }
    return out;
  });

  avgPawX /= Math.max(1, allEntries.length);
  avgPawY /= Math.max(1, allEntries.length);

  const waistYRatio = clamp01(sharedWaistY / sharedH);
  const envelopeNorm = {
    x: clamp01(avgPawX / sharedW),
    y: clamp01(avgPawY / sharedH),
  };

  tigerSequenceCache.set(cacheKey, {
    canvases,
    width: sharedW,
    height: sharedH,
    waistYRatio,
    envelopeNorm,
  });

  return {
    textures: canvases.map((c) => textureFromCanvas(c)),
    width: sharedW,
    height: sharedH,
    waistYRatio,
    envelopeNorm,
  };
}

/**
 * Slices a 2x3 transparent RGBA Tiger spritesheet into 6 waist-locked individual frames.
 */
export async function processTigerSpriteSheet2x3(
  url: string
): Promise<TigerSpriteSequenceResult> {
  const sheet = await extractCellsFrom2x3Sheet(url);
  const pad = 2;
  let maxW = 1;
  let maxAboveWaist = 1;
  let maxBelowWaist = 1;

  for (const cell of sheet.cells) {
    maxW = Math.max(maxW, cell.cw + pad * 2);
    maxAboveWaist = Math.max(maxAboveWaist, cell.waistRow - cell.minY + pad);
    maxBelowWaist = Math.max(maxBelowWaist, cell.minY + cell.ch - cell.waistRow + pad);
  }

  const sharedW = maxW;
  const sharedWaistY = maxAboveWaist;
  const sharedH = maxAboveWaist + maxBelowWaist;

  let avgPawX = 0;
  let avgPawY = 0;

  const textures = sheet.cells.map((cell) => {
    const out = document.createElement('canvas');
    out.width = sharedW;
    out.height = sharedH;
    const outCtx = out.getContext('2d');
    const destX = Math.round((sharedW - cell.cw) * 0.5);
    const destY = sharedWaistY - (cell.waistRow - cell.minY);
    avgPawX += destX + cell.pawLocalX;
    avgPawY += destY + cell.pawLocalY;
    if (outCtx) {
      outCtx.drawImage(
        sheet.canvas,
        cell.minX,
        cell.minY,
        cell.cw,
        cell.ch,
        destX,
        destY,
        cell.cw,
        cell.ch
      );
    }
    return textureFromCanvas(out);
  });

  avgPawX /= Math.max(1, sheet.cells.length);
  avgPawY /= Math.max(1, sheet.cells.length);

  return {
    textures,
    width: sharedW,
    height: sharedH,
    waistYRatio: clamp01(sharedWaistY / sharedH),
    envelopeNorm: {
      x: clamp01(avgPawX / sharedW),
      y: clamp01(avgPawY / sharedH),
    },
  };
}

/**
 * Slices a 3x3 transparent ? Envelope spritesheet (9 frames) centered around each
 * pose's optical midpoint into a uniform canvas size so 3D rotation has zero wobble.
 */
export async function processEnvelopeSpriteSheet3x3(
  url: string
): Promise<EnvelopeSpriteSequenceResult> {
  const cached = envelopeSequenceCache.get(url);
  if (cached) {
    return {
      textures: cached.canvases.map((c) => textureFromCanvas(c)),
      width: cached.width,
      height: cached.height,
    };
  }

  const { canvas, ctx, imageData } = await loadImageData(url);
  const { data, width: w, height: h } = imageData;

  const hasNativeAlpha = data[3] < 20 && data[(w - 1) * 4 + 3] < 20;
  if (!hasNativeAlpha) {
    const seeds = getBorderSeeds(w, h);
    floodFillBackground(
      data,
      w,
      h,
      (r, g, b) => {
        const minC = Math.min(r, g, b);
        const chroma = Math.max(r, g, b) - minC;
        return minC >= 238 && chroma <= 14;
      },
      seeds,
      214,
      24
    );
    ctx.putImageData(imageData, 0, 0);
  }

  interface EnvCell {
    minX: number;
    minY: number;
    cw: number;
    ch: number;
  }

  const cells: EnvCell[] = [];
  let maxW = 1;
  let maxH = 1;

  for (let row = 0; row < 3; row++) {
    const y0 = Math.floor((row * h) / 3);
    const y1 = Math.floor(((row + 1) * h) / 3);
    for (let col = 0; col < 3; col++) {
      const x0 = Math.floor((col * w) / 3);
      const x1 = Math.floor(((col + 1) * w) / 3);

      let minX = x1;
      let minY = y1;
      let maxX = x0 - 1;
      let maxY = y0 - 1;

      for (let y = y0; y < y1; y++) {
        const rowOff = y * w;
        for (let x = x0; x < x1; x++) {
          if (data[(rowOff + x) * 4 + 3] > 20) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        minX = x0;
        minY = y0;
        maxX = x1 - 1;
        maxY = y1 - 1;
      }

      const cw = Math.max(1, maxX - minX + 1);
      const ch = Math.max(1, maxY - minY + 1);
      maxW = Math.max(maxW, cw);
      maxH = Math.max(maxH, ch);
      cells.push({ minX, minY, cw, ch });
    }
  }

  const sharedW = maxW + 8;
  const sharedH = maxH + 8;

  const canvases = cells.map((cell) => {
    const out = document.createElement('canvas');
    out.width = sharedW;
    out.height = sharedH;
    const outCtx = out.getContext('2d');
    const destX = Math.round((sharedW - cell.cw) * 0.5);
    const destY = Math.round((sharedH - cell.ch) * 0.5);
    if (outCtx) {
      outCtx.drawImage(canvas, cell.minX, cell.minY, cell.cw, cell.ch, destX, destY, cell.cw, cell.ch);
    }
    return out;
  });

  envelopeSequenceCache.set(url, {
    canvases,
    width: sharedW,
    height: sharedH,
  });

  return {
    textures: canvases.map((c) => textureFromCanvas(c)),
    width: sharedW,
    height: sharedH,
  };
}

/**
 * Extracts individual painted sprite textures from a transparent RGBA sheet
 * (used for the sakura petal atlas so each falling petal is an authentic asset).
 */
export async function extractSpriteAtlasComponents(
  url: string,
  minComponentPixels = 160
): Promise<Texture[]> {
  const cacheKey = `${url}::${minComponentPixels}`;
  const cached = atlasComponentsCache.get(cacheKey);
  if (cached) {
    return cached.map((c) => textureFromCanvas(c));
  }

  try {
    const { canvas, imageData } = await loadImageData(url);
    await yieldToMainThread();
    const { data, width: w, height: h } = imageData;
    const total = w * h;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    const canvases: HTMLCanvasElement[] = [];

    for (let start = 0; start < total; start++) {
      if (visited[start] || data[start * 4 + 3] <= 24) continue;
      let head = 0;
      let tail = 0;
      visited[start] = 1;
      queue[tail++] = start;

      let minX = w;
      let minY = h;
      let maxX = -1;
      let maxY = -1;

      while (head < tail) {
        const idx = queue[head++];
        const x = idx % w;
        const y = (idx - x) / w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= w) continue;
            const nIdx = ny * w + nx;
            if (!visited[nIdx] && data[nIdx * 4 + 3] > 24) {
              visited[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }
      }

      if (tail < minComponentPixels || maxX < minX || maxY < minY) continue;

      const pad = 2;
      const sx = Math.max(0, minX - pad);
      const sy = Math.max(0, minY - pad);
      const ex = Math.min(w - 1, maxX + pad);
      const ey = Math.min(h - 1, maxY + pad);
      const cw = ex - sx + 1;
      const ch = ey - sy + 1;

      const out = document.createElement('canvas');
      out.width = cw;
      out.height = ch;
      const outCtx = out.getContext('2d');
      if (outCtx) {
        outCtx.drawImage(canvas, sx, sy, cw, ch, 0, 0, cw, ch);
        canvases.push(out);
      }
    }

    if (canvases.length > 0) {
      atlasComponentsCache.set(cacheKey, canvases);
    }
    return canvases.map((c) => textureFromCanvas(c));
  } catch {
    return [];
  }
}

export type SymbolSheetAssetKey =
  | 'orange'
  | 'firecracker'
  | 'pouch'
  | 'envelope'
  | 'ruyi'
  | 'ingot'
  | 'wild';

const SYMBOL_SHEET_2X4_KEYS: readonly SymbolSheetAssetKey[] = [
  'orange',
  'firecracker',
  'pouch',
  'envelope',
  'ruyi',
  'ingot',
  'wild',
];

/**
 * Slices a 2x4 transparent symbol spritesheet (indices 0..6, ignoring blank index 7)
 * and crops each symbol tightly to its opaque bounding box.
 */
export async function processSymbolSpriteSheet2x4(
  url: string
): Promise<Record<SymbolSheetAssetKey, Texture>> {
  const cached = symbolSheetCache.get(url);
  if (cached) {
    const outTextures = {} as Record<SymbolSheetAssetKey, Texture>;
    for (const key of SYMBOL_SHEET_2X4_KEYS) {
      outTextures[key] = textureFromCanvas(cached[key]);
    }
    return outTextures;
  }

  const { canvas, ctx, imageData } = await loadImageData(url);
  const { data, width: w, height: h } = imageData;

  const hasNativeAlpha = data[3] < 20 && data[(w - 1) * 4 + 3] < 20;
  if (!hasNativeAlpha) {
    const seeds = getBorderSeeds(w, h);
    floodFillBackground(
      data,
      w,
      h,
      (r, g, b) => {
        const minC = Math.min(r, g, b);
        const chroma = Math.max(r, g, b) - minC;
        return minC >= 242 && chroma <= 14;
      },
      seeds,
      214,
      24
    );
    removeSmallOpaqueIslands(data, w, h, 48);
    ctx.putImageData(imageData, 0, 0);
  }

  const cachedCanvases = {} as Record<SymbolSheetAssetKey, HTMLCanvasElement>;
  const textures = {} as Record<SymbolSheetAssetKey, Texture>;

  for (let idx = 0; idx < SYMBOL_SHEET_2X4_KEYS.length; idx++) {
    const row = Math.floor(idx / 4);
    const col = idx % 4;
    const x0 = Math.floor((col * w) / 4);
    const x1 = Math.floor(((col + 1) * w) / 4);
    const y0 = Math.floor((row * h) / 2);
    const y1 = Math.floor(((row + 1) * h) / 2);

    let minX = x1;
    let minY = y1;
    let maxX = x0 - 1;
    let maxY = y0 - 1;

    for (let y = y0; y < y1; y++) {
      const rowOff = y * w;
      for (let x = x0; x < x1; x++) {
        if (data[(rowOff + x) * 4 + 3] > 18) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      minX = x0;
      minY = y0;
      maxX = x1 - 1;
      maxY = y1 - 1;
    } else {
      const pad = 2;
      minX = Math.max(x0, minX - pad);
      minY = Math.max(y0, minY - pad);
      maxX = Math.min(x1 - 1, maxX + pad);
      maxY = Math.min(y1 - 1, maxY + pad);
    }

    const cw = Math.max(1, maxX - minX + 1);
    const ch = Math.max(1, maxY - minY + 1);
    const symPad = 10;
    const outW = cw + symPad * 2;
    const outH = ch + symPad * 2;

    // 1. Saturated, high-contrast base pass centered with symmetric shadow padding
    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = outW;
    baseCanvas.height = outH;
    const baseCtx = baseCanvas.getContext('2d');
    if (baseCtx) {
      if ('filter' in baseCtx) {
        baseCtx.filter = 'saturate(1.15) contrast(1.06) brightness(1.02)';
      }
      baseCtx.drawImage(canvas, minX, minY, cw, ch, symPad, symPad, cw, ch);
      if ('filter' in baseCtx) {
        baseCtx.filter = 'none';
      }
    }

    // 2. Subtle warm top-left rim light pass along symbol silhouettes
    const rimCanvas = document.createElement('canvas');
    rimCanvas.width = outW;
    rimCanvas.height = outH;
    const rimCtx = rimCanvas.getContext('2d');
    if (rimCtx) {
      rimCtx.drawImage(baseCanvas, 0, 0);
      rimCtx.globalCompositeOperation = 'source-in';
      rimCtx.fillStyle = 'rgba(255, 244, 198, 0.9)';
      rimCtx.fillRect(0, 0, outW, outH);
      rimCtx.globalCompositeOperation = 'destination-out';
      rimCtx.drawImage(baseCanvas, 1.8, 2.2);
      rimCtx.globalCompositeOperation = 'source-over';
    }

    // 3. Final composite with grounded 3D contour drop shadow + warm specular rim
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const outCtx = out.getContext('2d');
    if (outCtx) {
      outCtx.save();
      outCtx.shadowColor = 'rgba(36, 10, 2, 0.42)';
      outCtx.shadowBlur = 7;
      outCtx.shadowOffsetX = 2;
      outCtx.shadowOffsetY = 5;
      outCtx.drawImage(baseCanvas, 0, 0);
      outCtx.restore();

      outCtx.save();
      outCtx.globalCompositeOperation = 'lighter';
      outCtx.globalAlpha = 0.28;
      outCtx.drawImage(rimCanvas, 0, 0);
      outCtx.restore();
    }

    const key = SYMBOL_SHEET_2X4_KEYS[idx];
    cachedCanvases[key] = out;
    textures[key] = textureFromCanvas(out);
  }

    symbolSheetCache.set(url, cachedCanvases);
  return textures;
}

interface GoldFooterCacheEntry {
  leftCanvas: HTMLCanvasElement;
  centerCanvas: HTMLCanvasElement;
  rightCanvas: HTMLCanvasElement;
  centerHoleNorm: { x: number; y: number };
  centerHoleDiam: { x: number; y: number };
}

const goldFooterCache = new Map<string, GoldFooterCacheEntry>();

function cropRegionToOpaqueCanvas(
  srcCanvas: HTMLCanvasElement,
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  x1: number,
  alphaThreshold = 16
): { canvas: HTMLCanvasElement; minX: number; minY: number; cw: number; ch: number } {
  let minX = x1;
  let maxX = x0;
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = x0; x <= x1; x++) {
      if (data[(rowOff + x) * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    minX = x0;
    maxX = x1;
    minY = 0;
    maxY = h - 1;
  }
  const cw = Math.max(1, maxX - minX + 1);
  const ch = Math.max(1, maxY - minY + 1);
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const outCtx = out.getContext('2d');
  if (outCtx) {
    outCtx.drawImage(srcCanvas, minX, minY, cw, ch, 0, 0, cw, ch);
  }
  return { canvas: out, minX, minY, cw, ch };
}

export async function processGoldFooterOrnaments(
  url: string
): Promise<GoldFooterOrnamentsResult> {
  const cached = goldFooterCache.get(url);
  if (cached) {
    return {
      leftTexture: textureFromCanvas(cached.leftCanvas),
      centerTexture: textureFromCanvas(cached.centerCanvas),
      rightTexture: textureFromCanvas(cached.rightCanvas),
      leftSize: { width: cached.leftCanvas.width, height: cached.leftCanvas.height },
      centerSize: { width: cached.centerCanvas.width, height: cached.centerCanvas.height },
      rightSize: { width: cached.rightCanvas.width, height: cached.rightCanvas.height },
      centerHoleNorm: cached.centerHoleNorm,
      centerHoleDiam: cached.centerHoleDiam,
    };
  }

  const { canvas, imageData } = await loadImageData(url);
  await yieldToMainThread();
  const { data, width: w, height: h } = imageData;

  const colHasOpaque = (x: number): boolean => {
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * 4 + 3] > 16) return true;
    }
    return false;
  };

  let splitL = Math.floor(w * 0.354);
  for (let x = Math.floor(w * 0.28); x <= Math.floor(w * 0.42); x++) {
    if (!colHasOpaque(x)) {
      splitL = x;
      break;
    }
  }

  let splitR = Math.floor(w * 0.652);
  for (let x = Math.floor(w * 0.72); x >= Math.floor(w * 0.58); x--) {
    if (!colHasOpaque(x)) {
      splitR = x;
      break;
    }
  }

  const left = cropRegionToOpaqueCanvas(canvas, data, w, h, 0, Math.max(1, splitL - 1));
  const center = cropRegionToOpaqueCanvas(
    canvas,
    data,
    w,
    h,
    Math.min(w - 2, splitL + 1),
    Math.max(splitL + 2, splitR - 1)
  );
  const right = cropRegionToOpaqueCanvas(canvas, data, w, h, Math.min(w - 1, splitR + 1), w - 1);

  // Measure the transparent circular cutout inside the center tiger bezel
  const cxAbs = Math.floor(center.minX + center.cw * 0.5);
  let holeTopAbs = -1;
  let holeBotAbs = -1;
  for (let y = center.minY; y < center.minY + center.ch; y++) {
    if (data[(y * w + cxAbs) * 4 + 3] > 180) {
      for (let y2 = y + 1; y2 < center.minY + center.ch; y2++) {
        if (data[(y2 * w + cxAbs) * 4 + 3] < 20) {
          holeTopAbs = y2;
          for (let y3 = y2; y3 < center.minY + center.ch; y3++) {
            if (data[(y3 * w + cxAbs) * 4 + 3] > 20) {
              holeBotAbs = y3 - 1;
              break;
            }
          }
          break;
        }
      }
      break;
    }
  }

  let holeLeftAbs = cxAbs - Math.floor(center.cw * 0.3);
  let holeRightAbs = cxAbs + Math.floor(center.cw * 0.3);
  if (holeTopAbs >= 0 && holeBotAbs > holeTopAbs) {
    const midYAbs = Math.floor((holeTopAbs + holeBotAbs) * 0.5);
    for (let x = cxAbs; x >= center.minX; x--) {
      if (data[(midYAbs * w + x) * 4 + 3] > 20) {
        holeLeftAbs = x + 1;
        break;
      }
    }
    for (let x = cxAbs; x < center.minX + center.cw; x++) {
      if (data[(midYAbs * w + x) * 4 + 3] > 20) {
        holeRightAbs = x - 1;
        break;
      }
    }
  } else {
    holeTopAbs = center.minY + Math.floor(center.ch * 0.1);
    holeBotAbs = center.minY + Math.floor(center.ch * 0.8);
  }

  const holeCxLocal = (holeLeftAbs + holeRightAbs) * 0.5 - center.minX;
  const holeCyLocal = (holeTopAbs + holeBotAbs) * 0.5 - center.minY;
  const centerHoleNorm = {
    x: holeCxLocal / center.cw,
    y: holeCyLocal / center.ch,
  };
  const centerHoleDiam = {
    x: Math.max(1, holeRightAbs - holeLeftAbs + 1),
    y: Math.max(1, holeBotAbs - holeTopAbs + 1),
  };

  goldFooterCache.set(url, {
    leftCanvas: left.canvas,
    centerCanvas: center.canvas,
    rightCanvas: right.canvas,
    centerHoleNorm,
    centerHoleDiam,
  });

  return {
    leftTexture: textureFromCanvas(left.canvas),
    centerTexture: textureFromCanvas(center.canvas),
    rightTexture: textureFromCanvas(right.canvas),
    leftSize: { width: left.cw, height: left.ch },
    centerSize: { width: center.cw, height: center.ch },
    rightSize: { width: right.cw, height: right.ch },
    centerHoleNorm,
    centerHoleDiam,
  };
}
