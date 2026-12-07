import { Assets, Texture } from 'pixi.js';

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
  | 'raw'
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
  try {
    const { canvas, ctx, imageData } = await loadImageData(url);
    const { data, width: w, height: h } = imageData;
    const total = w * h;

    if (mode === 'raw') {
      return { texture: Texture.from(canvas) };
    }

    if (mode === 'transparentCrop') {
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 14, 2);
      return { texture: Texture.from(cropped.canvas) };
    }

    if (mode === 'skyBackdrop') {
      // Crop bottom 3% strip so any edge margin from the sky JPG is cleanly removed
      const cropH = Math.max(1, Math.floor(h * 0.97));
      const out = document.createElement('canvas');
      out.width = w;
      out.height = cropH;
      const outCtx = out.getContext('2d');
      if (outCtx) {
        outCtx.drawImage(canvas, 0, 0, w, cropH, 0, 0, w, cropH);
      }
      return { texture: Texture.from(out) };
    }

    if (mode === 'sakuraBranches') {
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
      return { texture: Texture.from(canvas) };
    }

    if (mode === 'templeRoof') {
      const seeds = getBorderSeeds(w, h);
      const cx = Math.floor(w * 0.5);
      for (let dy = -20; dy <= 20; dy += 10) {
        for (let dx = -30; dx <= 30; dx += 10) {
          seeds.push([cx + dx, Math.floor(h * 0.82) + dy]);
        }
      }
      floodFillBackground(
        data,
        w,
        h,
        (r, g, b) => {
          const minC = Math.min(r, g, b);
          const chroma = Math.max(r, g, b) - minC;
          return minC >= 232 && chroma <= 18;
        },
        seeds,
        204,
        28
      );
      removeSmallOpaqueIslands(data, w, h, 80);
      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 20, 2);
      return { texture: Texture.from(cropped.canvas) };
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
      return { texture: Texture.from(cropped.canvas) };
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
        return { texture: Texture.from(canvas) };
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
      return {
        texture: Texture.from(cropped.canvas),
        innerRect,
      };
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
      return {
        texture: Texture.from(cropped.canvas),
        innerRect,
      };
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

      removeSmallOpaqueIslands(data, w, h, 48);
      ctx.putImageData(imageData, 0, 0);
      const cropped = cropCanvasToOpaqueBounds(canvas, data, w, h, 18, 2);
      return { texture: Texture.from(cropped.canvas) };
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
