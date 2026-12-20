import type { PixelGrid } from "./hans";
import { rgbToOklab } from "./pigmentClassifier";

export type WaveformMode =
  | "luma-color"
  | "chroma"
  | "audio-wave"
  | "rgb-overlay"
  | "rgb-parade"
  | "luma"
  | "hsl-lightness";

export interface WaveformColumnStats {
  meanIre: number; // 0..1
  lowIreEnergy: number; // 0..1 (0..25 IRE)
  midIreEnergy: number; // 0..1 (25..70 IRE)
  highIreEnergy: number; // 0..1 (70..100 IRE)
  ireSpread: number; // 0..1 vertical trace span
  transient: number; // 0..1 delta vs previous column
  chromaMean: number; // 0..1 normalized OKLab chroma across column
  chromaPeak: number; // 0..1 peak OKLab chroma in column
}

export type WaveformSource =
  | ImageData
  | HTMLCanvasElement
  | HTMLImageElement
  | PixelGrid;

export interface WaveformData {
  width: number;
  height: number;
  mode: WaveformMode;
  imageData: ImageData;
  maxDensity: number;
}

export interface WaveformComputeOptions {
  lightMode?: boolean;
  /** Optional pre-allocated density buffers to avoid allocations across recomputations */
  scratchDensity?: Float32Array;
  /** Optional pre-allocated ImageData buffer */
  scratchImageData?: ImageData;
}

function isPixelGrid(src: WaveformSource): src is PixelGrid {
  return (
    typeof src === "object" &&
    src !== null &&
    "pixels" in src &&
    "cols" in src &&
    "rows" in src
  );
}

/**
 * Extracts raw RGBA pixel data from an ImageData, HTMLCanvasElement, HTMLImageElement,
 * or PixelGrid adapter, downsampling cleanly when lightMode is enabled.
 */
export function extractSourcePixels(
  source: WaveformSource,
  maxSampleW: number,
  maxSampleH: number,
  lightMode = false
): { data: Uint8ClampedArray; width: number; height: number } {
  const scaleFactor = lightMode ? 0.55 : 1;
  const capW = Math.max(48, Math.round(maxSampleW * scaleFactor));
  const capH = Math.max(48, Math.round(maxSampleH * scaleFactor));

  if (source instanceof ImageData) {
    return { data: source.data, width: source.width, height: source.height };
  }

  if (isPixelGrid(source)) {
    const w = source.cols;
    const h = source.rows;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < source.pixels.length; i++) {
      const px = source.pixels[i];
      const o = i * 4;
      data[o] = px.r;
      data[o + 1] = px.g;
      data[o + 2] = px.b;
      data[o + 3] = 255;
    }
    return { data, width: w, height: h };
  }

  if (source instanceof HTMLCanvasElement) {
    const ctx = source.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable for waveform extraction");
    }
    const img = ctx.getImageData(0, 0, source.width, source.height);
    return { data: img.data, width: img.width, height: img.height };
  }

  // HTMLImageElement
  const natW = source.naturalWidth || source.width || 320;
  const natH = source.naturalHeight || source.height || 240;
  const w = Math.min(natW, capW);
  const h = Math.min(natH, capH);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable for HTMLImageElement waveform");
  }
  ctx.drawImage(source, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  return { data: img.data, width: img.width, height: img.height };
}

/**
 * Computes a color-grading style phosphor density Waveform ImageData.
 * - X axis: horizontal painting position (0..targetWidth-1), synced with compileScore
 * - Y axis: 0 (bottom, 0% IRE) to 255 (top, 100% IRE)
 */
export function computeWaveformData(
  source: WaveformSource,
  targetWidth: number,
  targetHeight: number,
  mode: WaveformMode,
  options: WaveformComputeOptions = {}
): WaveformData {
  const w = Math.max(16, Math.floor(targetWidth));
  const h = Math.max(16, Math.floor(targetHeight));
  const lightMode = Boolean(options.lightMode);

  const src = extractSourcePixels(
    source,
    Math.max(w, 360),
    Math.max(h, 256),
    lightMode
  );

  const planeSize = w * h;
  const isMultiChannel = mode === "rgb-overlay" || mode === "rgb-parade";
  const isColorAccum = mode === "luma-color" || mode === "chroma";
  const isAudioWave = mode === "audio-wave";

  if (isAudioWave) {
    // Symmetrical SoundCloud / Ableton mirrored energy waveform colored by each column's dominant pigment
    const imgData =
      options.scratchImageData &&
      options.scratchImageData.width === w &&
      options.scratchImageData.height === h
        ? options.scratchImageData
        : new ImageData(w, h);
    const out = imgData.data;
    out.fill(0);

    const srcW = src.width;
    const srcH = src.height;
    const pixels = src.data;
    const yStep = lightMode && srcH > 128 ? 2 : 1;
    const midY = (h - 1) * 0.5;
    let prevIre = -1;

    for (let tx = 0; tx < w; tx++) {
      const sx = Math.min(srcW - 1, Math.floor((tx / Math.max(1, w - 1)) * (srcW - 1)));
      let minIre = 1;
      let maxIre = 0;
      let sumIre = 0;
      let sumChroma = 0;
      let wR = 0;
      let wG = 0;
      let wB = 0;
      let wTot = 0;
      let n = 0;

      for (let sy = 0; sy < srcH; sy += yStep) {
        const idx = (sy * srcW + sx) * 4;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];
        const ire = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const lab = rgbToOklab(r, g, b);
        const c = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
        sumIre += ire;
        sumChroma += c;
        if (ire < minIre) minIre = ire;
        if (ire > maxIre) maxIre = ire;
        const weight = 0.25 + c * 8;
        wR += r * weight;
        wG += g * weight;
        wB += b * weight;
        wTot += weight;
        n++;
      }

      const meanIre = sumIre / Math.max(1, n);
      const meanChroma = Math.min(1, (sumChroma / Math.max(1, n)) / 0.16);
      const spread = Math.max(0, maxIre - minIre);
      const delta = prevIre < 0 ? 0 : Math.abs(meanIre - prevIre) * 3.5;
      prevIre = meanIre;

      // Subtle bar gap every 3px for crisp Ableton/SoundCloud aesthetic
      const isBarGap = w >= 120 && tx % 3 === 2;
      const amp = Math.min(
        0.95,
        Math.max(0.08, spread * 0.48 + meanChroma * 0.36 + delta * 0.35)
      );
      const halfBar = amp * midY;

      const avgR = wTot > 0 ? wR / wTot : 200;
      const avgG = wTot > 0 ? wG / wTot : 200;
      const avgB = wTot > 0 ? wB / wTot : 200;
      const boost = 1.25;
      const cr = Math.min(255, Math.round(avgR * boost));
      const cg = Math.min(255, Math.round(avgG * boost));
      const cb = Math.min(255, Math.round(avgB * boost));

      if (!isBarGap) {
        const yTop = Math.max(0, Math.floor(midY - halfBar));
        const yBot = Math.min(h - 1, Math.ceil(midY + halfBar));
        for (let ty = yTop; ty <= yBot; ty++) {
          const distNorm = Math.abs(ty - midY) / Math.max(1, halfBar);
          const alpha = Math.round((1 - distNorm * 0.35) * 235);
          const coreBoost = distNorm < 0.28 ? 1.15 : 1;
          const o = (ty * w + tx) * 4;
          out[o] = Math.min(255, Math.round(cr * coreBoost));
          out[o + 1] = Math.min(255, Math.round(cg * coreBoost));
          out[o + 2] = Math.min(255, Math.round(cb * coreBoost));
          out[o + 3] = alpha;
        }
      }
    }

    return { width: w, height: h, mode, imageData: imgData, maxDensity: 1 };
  }

  const neededFloats = isColorAccum ? planeSize * 4 : planeSize * 3;
  const density =
    options.scratchDensity && options.scratchDensity.length >= neededFloats
      ? options.scratchDensity
      : new Float32Array(neededFloats);
  density.fill(0, 0, neededFloats);

  const srcW = src.width;
  const srcH = src.height;
  const pixels = src.data;
  const xStep = lightMode && srcW > w * 1.5 ? 2 : 1;
  const yStep = lightMode && srcH > h * 1.5 ? 2 : 1;

  const paradeBandW = Math.max(1, Math.floor(w / 3));

  for (let sy = 0; sy < srcH; sy += yStep) {
    for (let sx = 0; sx < srcW; sx += xStep) {
      const idx = (sy * srcW + sx) * 4;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];

      const xNorm = sx / Math.max(1, srcW - 1);

      if (mode === "luma-color") {
        const tx = Math.min(w - 1, Math.floor(xNorm * (w - 1)));
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const ty = h - 1 - Math.min(h - 1, Math.round((luma / 255) * (h - 1)));
        const cell = ty * w + tx;
        density[cell] += 1;
        density[planeSize + cell] += r;
        density[planeSize * 2 + cell] += g;
        density[planeSize * 3 + cell] += b;
      } else if (mode === "chroma") {
        const tx = Math.min(w - 1, Math.floor(xNorm * (w - 1)));
        const lab = rgbToOklab(r, g, b);
        const chromaNorm = Math.min(1, Math.sqrt(lab.a * lab.a + lab.b * lab.b) / 0.28);
        const ty = h - 1 - Math.min(h - 1, Math.round(chromaNorm * (h - 1)));
        const cell = ty * w + tx;
        density[cell] += 1;
        density[planeSize + cell] += r;
        density[planeSize * 2 + cell] += g;
        density[planeSize * 3 + cell] += b;
      } else if (mode === "rgb-overlay") {
        const tx = Math.min(w - 1, Math.floor(xNorm * (w - 1)));
        const yr = h - 1 - Math.min(h - 1, Math.round((r / 255) * (h - 1)));
        const yg = h - 1 - Math.min(h - 1, Math.round((g / 255) * (h - 1)));
        const yb = h - 1 - Math.min(h - 1, Math.round((b / 255) * (h - 1)));
        density[yr * w + tx] += 1;
        density[planeSize + yg * w + tx] += 1;
        density[planeSize * 2 + yb * w + tx] += 1;
      } else if (mode === "rgb-parade") {
        const bandX = Math.min(paradeBandW - 1, Math.floor(xNorm * (paradeBandW - 1)));
        const txR = bandX;
        const txG = Math.min(w - 1, paradeBandW + bandX);
        const txB = Math.min(w - 1, paradeBandW * 2 + bandX);
        const yr = h - 1 - Math.min(h - 1, Math.round((r / 255) * (h - 1)));
        const yg = h - 1 - Math.min(h - 1, Math.round((g / 255) * (h - 1)));
        const yb = h - 1 - Math.min(h - 1, Math.round((b / 255) * (h - 1)));
        density[yr * w + txR] += 1;
        density[planeSize + yg * w + txG] += 1;
        density[planeSize * 2 + yb * w + txB] += 1;
      } else if (mode === "luma") {
        const tx = Math.min(w - 1, Math.floor(xNorm * (w - 1)));
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const ty = h - 1 - Math.min(h - 1, Math.round((luma / 255) * (h - 1)));
        density[ty * w + tx] += 1;
      } else {
        // hsl-lightness
        const tx = Math.min(w - 1, Math.floor(xNorm * (w - 1)));
        const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
        const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
        const hslL = (maxC + minC) * 0.5;
        const ty = h - 1 - Math.min(h - 1, Math.round((hslL / 255) * (h - 1)));
        density[ty * w + tx] += 1;
      }
    }
  }

  // Find max density for logarithmic normalization
  let maxDensity = 1;
  const checkLimit = isColorAccum ? planeSize : isMultiChannel ? neededFloats : planeSize;
  for (let i = 0; i < checkLimit; i++) {
    if (density[i] > maxDensity) maxDensity = density[i];
  }

  const imgData =
    options.scratchImageData &&
    options.scratchImageData.width === w &&
    options.scratchImageData.height === h
      ? options.scratchImageData
      : new ImageData(w, h);
  const out = imgData.data;
  const logDenom = Math.log1p(maxDensity);
  const gamma = 0.68;

  for (let i = 0; i < planeSize; i++) {
    const o = i * 4;
    if (isColorAccum) {
      const cnt = density[i];
      if (cnt <= 0) {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 0;
      } else {
        const norm = Math.pow(Math.log1p(cnt) / logDenom, gamma);
        const avgR = density[planeSize + i] / cnt;
        const avgG = density[planeSize * 2 + i] / cnt;
        const avgB = density[planeSize * 3 + i] / cnt;
        // Boost trace brightness slightly while preserving true pixel hue
        const gain = 0.35 + norm * 0.95;
        out[o] = Math.min(255, Math.round(avgR * gain));
        out[o + 1] = Math.min(255, Math.round(avgG * gain));
        out[o + 2] = Math.min(255, Math.round(avgB * gain));
        out[o + 3] = Math.min(255, Math.round(Math.min(1, norm * 1.15) * 255));
      }
    } else if (isMultiChannel) {
      const rVal = density[i];
      const gVal = density[planeSize + i];
      const bVal = density[planeSize * 2 + i];

      const rNorm = rVal > 0 ? Math.pow(Math.log1p(rVal) / logDenom, gamma) : 0;
      const gNorm = gVal > 0 ? Math.pow(Math.log1p(gVal) / logDenom, gamma) : 0;
      const bNorm = bVal > 0 ? Math.pow(Math.log1p(bVal) / logDenom, gamma) : 0;

      out[o] = Math.min(255, Math.round(rNorm * 255));
      out[o + 1] = Math.min(255, Math.round(gNorm * 255));
      out[o + 2] = Math.min(255, Math.round(bNorm * 255));
      const alpha = Math.max(rNorm, gNorm, bNorm);
      out[o + 3] = Math.min(255, Math.round(alpha * 255));
    } else {
      const val = density[i];
      const norm = val > 0 ? Math.pow(Math.log1p(val) / logDenom, gamma) : 0;
      if (mode === "luma") {
        // Phosphor green-cyan luma trace
        out[o] = Math.min(255, Math.round(norm * 205));
        out[o + 1] = Math.min(255, Math.round(norm * 248));
        out[o + 2] = Math.min(255, Math.round(norm * 228));
      } else {
        // hsl-lightness: crisp amber-white trace
        out[o] = Math.min(255, Math.round(norm * 252));
        out[o + 1] = Math.min(255, Math.round(norm * 228));
        out[o + 2] = Math.min(255, Math.round(norm * 170));
      }
      out[o + 3] = Math.min(255, Math.round(norm * 255));
    }
  }

  return { width: w, height: h, mode, imageData: imgData, maxDensity };
}

/**
 * Computes per-column Waveform IRE statistics (0..25 low, 25..70 mid, 70..100 high,
 * vertical IRE spread, and column-to-column transient) from PixelGrid pixels.
 * Used by synesthesia.ts so the Waveform drives WHERE, WHEN, and HOW MUCH instruments play.
 */
export function computeWaveformColumnStats(
  pixels: Array<{ r: number; g: number; b: number }>,
  cols: number,
  rows: number
): WaveformColumnStats[] {
  const stats: WaveformColumnStats[] = new Array(cols);
  let prevMean = -1;
  let prevHigh = -1;
  let prevLow = -1;

  for (let x = 0; x < cols; x++) {
    let low = 0;
    let mid = 0;
    let high = 0;
    let sumIre = 0;
    let sumChroma = 0;
    let maxChroma = 0;
    let minIre = 1;
    let maxIre = 0;

    for (let y = 0; y < rows; y++) {
      const px = pixels[y * cols + x];
      const ire = (0.2126 * px.r + 0.7152 * px.g + 0.0722 * px.b) / 255;
      const lab = rgbToOklab(px.r, px.g, px.b);
      const c = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
      sumIre += ire;
      sumChroma += c;
      if (c > maxChroma) maxChroma = c;
      if (ire < minIre) minIre = ire;
      if (ire > maxIre) maxIre = ire;
      if (ire < 0.25) low++;
      else if (ire <= 0.7) mid++;
      else high++;
    }

    const n = Math.max(1, rows);
    const meanIre = sumIre / n;
    const chromaMean = Math.min(1, (sumChroma / n) / 0.18);
    const chromaPeak = Math.min(1, maxChroma / 0.28);
    const lowIreEnergy = low / n;
    const midIreEnergy = mid / n;
    const highIreEnergy = high / n;
    const ireSpread = Math.max(0, maxIre - minIre);
    const transient =
      prevMean < 0
        ? 0
        : Math.min(
            1,
            Math.abs(meanIre - prevMean) * 2.4 +
              Math.abs(highIreEnergy - prevHigh) * 1.4 +
              Math.abs(lowIreEnergy - prevLow) * 1.4
          );

    prevMean = meanIre;
    prevHigh = highIreEnergy;
    prevLow = lowIreEnergy;

    stats[x] = {
      meanIre,
      lowIreEnergy,
      midIreEnergy,
      highIreEnergy,
      ireSpread,
      transient,
      chromaMean,
      chromaPeak,
    };
  }

  return stats;
}
