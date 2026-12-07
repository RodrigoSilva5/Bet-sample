import { Assets, Texture } from 'pixi.js';

export type AssetProcessMode =
  | 'symbol'
  | 'symbolStrictOuter'
  | 'tigerMascot'
  | 'pagodaArch'
  | 'gridFrame'
  | 'winHalo'
  | 'coinBurst';

export interface ProcessedAssetResult {
  texture: Texture;
  /** Normalized (0..1) transparent inner window bounds for gridFrame */
  innerRect?: { x: number; y: number; w: number; h: number };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Loads an image URL and returns a freshly drawn 2D canvas + ImageData.
 */
async function loadImageData(url: string): Promise<{
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imageData: ImageData;
}> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`));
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
  const imageData = ctx.getImageData(0, 0, w, h);
  return { canvas, ctx, imageData };
}

/**
 * Flood-fills connected background pixels starting from seed pixels,
 * then applies subtle 1.5px anti-aliased edge feathering and color decontamination
 * so JPEG white fringes vanish without eating into internal white fur or highlights.
 */
function floodFillBackground(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  isBgPixel: (r: number, g: number, b: number) => boolean,
  seeds: Array<[number, number]>,
  featherThresholdMinRgb = 216,
  featherMaxChroma = 26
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

  // 2-pass edge fringe decontamination & smooth alpha ramp
  const nearBg = new Uint8Array(total);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (bgMask[idx]) continue;
      if (
        bgMask[idx - 1] ||
        bgMask[idx + 1] ||
        bgMask[idx - w] ||
        bgMask[idx + w]
      ) {
        nearBg[idx] = 1;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (!nearBg[i]) continue;
    const off = i * 4;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    const chroma = maxC - minC;

    if (minC >= featherThresholdMinRgb && chroma <= featherMaxChroma) {
      const alphaFactor = clamp01((250 - minC) / Math.max(1, 250 - featherThresholdMinRgb));
      data[off + 3] = Math.round(data[off + 3] * alphaFactor * 0.65);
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

function detectCenterTransparentRect(
  data: Uint8ClampedArray,
  w: number,
  h: number
): { x: number; y: number; w: number; h: number } {
  const cx = Math.floor(w * 0.5);
  const cy = Math.floor(h * 0.58);

  let left = cx;
  while (left > 0 && data[(cy * w + left) * 4 + 3] < 32) left--;
  let right = cx;
  while (right < w - 1 && data[(cy * w + right) * 4 + 3] < 32) right++;
  let top = cy;
  while (top > 0 && data[(top * w + cx) * 4 + 3] < 32) top--;
  let bottom = cy;
  while (bottom < h - 1 && data[(bottom * w + cx) * 4 + 3] < 32) bottom--;

  // Fallback safe proportions if detection fails
  if (right - left < w * 0.35 || bottom - top < h * 0.35) {
    return { x: 0.145, y: 0.255, w: 0.71, h: 0.62 };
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
  try {
    const { canvas, ctx, imageData } = await loadImageData(url);
    const { data, width: w, height: h } = imageData;
    const total = w * h;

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
      return { texture: Texture.from(canvas) };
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
      return { texture: Texture.from(cropped.canvas) };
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

      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 16, 2);
      return { texture: Texture.from(cropped.canvas) };
    }

    if (mode === 'symbolStrictOuter' || mode === 'tigerMascot') {
      // Strict edge-connected BFS so white tiger fur/belly/teeth are 100% preserved
      const seeds = getBorderSeeds(w, h);
      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 245 && chroma <= 10;
        },
        seeds,
        222,
        20
      );

      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 16, 2);
      return { texture: Texture.from(cropped.canvas) };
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

      return {
        texture: Texture.from(cropped.canvas),
        innerRect,
      };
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
      return { texture: Texture.from(cropped.canvas) };
    }

    return { texture: await Assets.load<Texture>(url) };
  } catch {
    return { texture: await Assets.load<Texture>(url) };
  }
}
