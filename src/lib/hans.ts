import {
  HansContextProfile,
  HslRange,
  LayerId,
  MixState,
  MusicalScale,
} from "@/types/artwork";
import { classifyPixelPigment } from "./pigmentClassifier";
import { computeWaveformColumnStats, WaveformColumnStats } from "./waveformMonitor";

export const LAYER_ORDER: LayerId[] = ["pad", "bass", "lead", "drums", "fx"];
export const ALL_CHANNEL_IDS: LayerId[] = LAYER_ORDER;

export const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

export const SCALES: Record<Exclude<MusicalScale, "auto">, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};

export interface HslPixel {
  h: number;
  s: number;
  l: number;
  r: number;
  g: number;
  b: number;
}

export interface LayerBandSummary {
  coverage: number;
  avgSaturation: number;
  avgLightness: number;
}

export interface VisualChapter {
  startBar: number;
  endBar: number;
  rootSemi: number;
  avgEnergy: number;
  avgLuma: number;
  arpSeed: number;
}

export interface DrumParts {
  kick?: boolean;
  kickAccent?: boolean;
  rumble?: number; // 0..1 Berlin techno sub-rumble intensity
  clap?: boolean;
  snareRoll?: boolean;
  rim?: boolean;
  hat?: boolean;
  openHat?: boolean;
  ride?: boolean;
  crash?: boolean;
}

export interface HansStepEvent {
  layer: LayerId;
  note?: string;
  subNote?: string;
  notes?: string[];
  velocity: number;
  durationSec: number;
  cutoff: number;
  resonance: number;
  panOffset: number;
  drive: number; // 0 (lounge/dub) -> 0.5 (melodic techno) -> 1 (acid/hard-techno)
  arpOpen?: number; // 0..1 automation lane for synth filter envelope
  accent?: boolean;
  slide?: boolean; // 303 acid slide
  isDubChord?: boolean;
  drumParts?: DrumParts;
  sweepKind?: "riser" | "downlifter" | "air";
}

export interface StepEvent {
  step: number;
  colNorm: number;
  colAutoLpf: number;
  colWaveformBands: {
    low: number;
    mid: number;
    high: number;
    spread: number;
    mean: number;
    transient: number;
  };
  events: HansStepEvent[];
  activePoints: Array<{
    channel: LayerId;
    label?: string;
    yNorm: number;
    color: string;
    intensity: number;
  }>;
}

export interface CompiledScore {
  steps: StepEvent[];
  stepDurationSec: number;
  totalDurationSec: number;
  rootNoteName: string;
  activeScale: Exclude<MusicalScale, "auto">;
  chapters: VisualChapter[];
  energyScore: number;
}

export interface PixelGrid {
  cols: number;
  rows: number;
  pixels: HslPixel[];
  naturalWidth: number;
  naturalHeight: number;
  aspectRatio: number;
  totalBars: number;
  dominantHue: number;
  dominantSemitone: number;
  avgLightness: number;
  avgSaturation: number;
  p25Lightness: number;
  p75Lightness: number;
  warmthRatio: number;
  edgeDensity: number;
  energyScore: number; // Continuous drive axis: 0 (Lounge/Dub) .. 1 (Acid/Hard-Techno)
  layerProfile: Record<LayerId, LayerBandSummary>;
  waveformCols: WaveformColumnStats[];
  suggestedScale: Exclude<MusicalScale, "auto">;
  suggestedBpm: number;
  electronicMood: string;
}

export function midiToNote(midi: number): string {
  const clamped = Math.max(24, Math.min(108, Math.round(midi)));
  const note = NOTE_NAMES[clamped % 12];
  const octave = Math.floor(clamped / 12) - 1;
  return `${note}${octave}`;
}

export function hueToSemitone(hue: number): { semitone: number; octaveBoost: number } {
  const normHue = ((hue % 360) + 360) % 360;
  const semitone = Math.floor(normHue / 30) % 12;
  const octaveBoost = normHue >= 240 ? 1 : 0;
  return { semitone, octaveBoost };
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return { h: 0, s: 0, l: l * 100 };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h /= 6;
  return { h: h * 360, s: s * 100, l: l * 100 };
}

const DEFAULT_LAYER_HSL: Record<LayerId, HslRange> = {
  pad: { hueMin: 0, hueMax: 360, satMin: 10, satMax: 85, lightMin: 22, lightMax: 78 },
  bass: { hueMin: 0, hueMax: 360, satMin: 8, satMax: 100, lightMin: 0, lightMax: 34 },
  lead: { hueMin: 0, hueMax: 360, satMin: 35, satMax: 100, lightMin: 30, lightMax: 92 },
  drums: { hueMin: 0, hueMax: 360, satMin: 0, satMax: 14, lightMin: 0, lightMax: 100 },
  fx: { hueMin: 165, hueMax: 310, satMin: 6, satMax: 100, lightMin: 55, lightMax: 96 },
};

function hasCustomHsl(id: LayerId, range: HslRange): boolean {
  const def = DEFAULT_LAYER_HSL[id];
  return (
    range.hueMin !== def.hueMin ||
    range.hueMax !== def.hueMax ||
    range.satMin !== def.satMin ||
    range.satMax !== def.satMax ||
    range.lightMin !== def.lightMin ||
    range.lightMax !== def.lightMax
  );
}

export function matchesHsl(px: HslPixel, range: HslRange): boolean {
  if (px.s < range.satMin || px.s > range.satMax) return false;
  if (px.l < range.lightMin || px.l > range.lightMax) return false;
  if (range.hueMin === 0 && range.hueMax === 360) return true;
  if (range.hueMin <= range.hueMax) {
    return px.h >= range.hueMin && px.h <= range.hueMax;
  }
  return px.h >= range.hueMin || px.h <= range.hueMax;
}

export function resolveLayerForPixel(px: HslPixel, mix: MixState): LayerId {
  for (const id of LAYER_ORDER) {
    if (hasCustomHsl(id, mix.channels[id].hsl) && matchesHsl(px, mix.channels[id].hsl)) {
      return id;
    }
  }
  return classifyPixelPigment(px.r, px.g, px.b).layer;
}

export function createDefaultMixState(
  suggestedBpm = 118,
  layerProfile?: Record<LayerId, LayerBandSummary>,
  energyScore = 0.5
): MixState {
  const scaleCov = (id: LayerId, minG: number, maxG: number): number => {
    if (!layerProfile) return Number(((minG + maxG) * 0.5).toFixed(2));
    const cov = layerProfile[id]?.coverage ?? 0;
    return Number(Math.min(maxG, Math.max(minG, minG + Math.sqrt(cov) * (maxG - minG) * 1.4)).toFixed(2));
  };

  return {
    bpm: suggestedBpm,
    scale: "auto",
    transpose: 0,
    reverb: Number((0.42 - energyScore * 0.14).toFixed(2)),
    delay: Number((0.36 + (1 - energyScore) * 0.14).toFixed(2)),
    sidechainDepth: Number((0.38 + energyScore * 0.44).toFixed(2)),
    drumMode: "drumpad",
    channels: {
      pad: {
        id: "pad",
        label: "Atmosfera / Pad",
        subtitle: "HPF 300Hz · Colla armonica",
        color: "#fbbf24",
        // Deliberately tucked underneath so it NEVER covers bass, drums, or arp!
        gain: scaleCov("pad", 0.24, 0.42),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2400,
        hsl: { ...DEFAULT_LAYER_HSL.pad },
      },
      bass: {
        id: "bass",
        label: "Synth Bass",
        subtitle: "Sub / Rolling Moog / 303 Acid",
        color: "#60a5fa",
        gain: scaleCov("bass", 0.72, 0.94),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2200,
        hsl: { ...DEFAULT_LAYER_HSL.bass },
      },
      lead: {
        id: "lead",
        label: "Arp / Dub Chords",
        subtitle: "Juno Pluck & Tape Echo",
        color: "#fb7185",
        gain: scaleCov("lead", 0.68, 0.9),
        pan: 0.06,
        mute: false,
        solo: false,
        filterFreq: 8500,
        hsl: { ...DEFAULT_LAYER_HSL.lead },
      },
      drums: {
        id: "drums",
        label: "Drum Machine",
        subtitle: "808 / 909 / Techno Rumble",
        color: "#f8fafc",
        gain: scaleCov("drums", 0.64, 0.8),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 14500,
        hsl: { ...DEFAULT_LAYER_HSL.drums },
      },
      fx: {
        id: "fx",
        label: "Sweeps & Air",
        subtitle: "Risers, Drops & Shimmer",
        color: "#38bdf8",
        gain: scaleCov("fx", 0.44, 0.68),
        pan: -0.06,
        mute: false,
        solo: false,
        filterFreq: 7200,
        hsl: { ...DEFAULT_LAYER_HSL.fx },
      },
    },
  };
}

/** Smooth a column curve with a moving average so Ableton-style automation sweeps feel organic */
function smoothCurve(values: number[], radius = 4): number[] {
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let cnt = 0;
    for (let k = -radius; k <= radius; k++) {
      const idx = i + k;
      if (idx >= 0 && idx < values.length) {
        sum += values[idx];
        cnt++;
      }
    }
    out[i] = sum / Math.max(1, cnt);
  }
  return out;
}

export function extractImageGrid(
  img: HTMLImageElement,
  hansContext?: HansContextProfile | null
): PixelGrid {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 600;
  const aspectRatio = Math.min(2.4, Math.max(0.45, natW / natH));

  const rows = 96;
  const cols = Math.min(288, Math.max(96, Math.round(144 * aspectRatio)));

  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable");
  ctx.drawImage(img, 0, 0, cols, rows);
  const { data } = ctx.getImageData(0, 0, cols, rows);

  const pixels: HslPixel[] = new Array(cols * rows);
  const lightnessList: number[] = new Array(cols * rows);
  const hueBuckets = new Array(12).fill(0);
  let totalL = 0;
  let totalS = 0;
  let totalContrastAcc = 0;
  let blackCount = 0;
  let warmWeight = 0;
  let coolWeight = 0;

  const bandAcc: Record<LayerId, { weight: number; satAcc: number; lAcc: number }> = {
    pad: { weight: 0, satAcc: 0, lAcc: 0 },
    bass: { weight: 0, satAcc: 0, lAcc: 0 },
    lead: { weight: 0, satAcc: 0, lAcc: 0 },
    drums: { weight: 0, satAcc: 0, lAcc: 0 },
    fx: { weight: 0, satAcc: 0, lAcc: 0 },
  };

  for (let i = 0; i < cols * rows; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    pixels[i] = { h, s, l, r, g, b };
    lightnessList[i] = l;
    totalL += l;
    totalS += s;
    if (l <= 24) blackCount++;

    if (s > 16 && l > 10 && l < 92) {
      hueBuckets[hueToSemitone(h).semitone] += s;
    }
    if (l >= 15 && s >= 15) {
      if (h <= 75 || h >= 315) warmWeight += s;
      else if (h >= 150 && h <= 290) coolWeight += s;
    }
    if (i > 0) {
      totalContrastAcc += Math.abs(l - pixels[i - 1].l);
    }

    const cls = classifyPixelPigment(r, g, b);
    const prim = bandAcc[cls.layer];
    prim.weight += 1;
    prim.satAcc += s;
    prim.lAcc += l;
    if (cls.secondaryLayer && cls.secondaryWeight > 0) {
      const sec = bandAcc[cls.secondaryLayer];
      sec.weight += cls.secondaryWeight;
      sec.satAcc += s * cls.secondaryWeight;
      sec.lAcc += l * cls.secondaryWeight;
    }
  }

  const layerProfile = {} as Record<LayerId, LayerBandSummary>;
  for (const id of LAYER_ORDER) {
    const acc = bandAcc[id];
    layerProfile[id] = {
      coverage: acc.weight / Math.max(1, pixels.length),
      avgSaturation: acc.weight > 0 ? acc.satAcc / acc.weight : 0,
      avgLightness: acc.weight > 0 ? acc.lAcc / acc.weight : 50,
    };
  }

  const sortedL = [...lightnessList].sort((a, b) => a - b);
  const p25Lightness = sortedL[Math.floor(sortedL.length * 0.25)] ?? 25;
  const p75Lightness = sortedL[Math.floor(sortedL.length * 0.75)] ?? 65;
  const dynamicSpread = Math.min(1, (p75Lightness - p25Lightness) / 60);

  let dominantSemitone = 0;
  let maxBucket = -1;
  for (let s = 0; s < 12; s++) {
    if (hueBuckets[s] > maxBucket) {
      maxBucket = hueBuckets[s];
      dominantSemitone = s;
    }
  }

  const avgLightness = totalL / (cols * rows);
  const avgSaturation = totalS / (cols * rows);
  const avgContrast = totalContrastAcc / (cols * rows);
  const edgeDensity = Math.min(1, avgContrast / 26);
  const normSat = Math.min(1, Math.max(0, (avgSaturation - 12) / 48));
  const blackRatio = blackCount / (cols * rows);
  const rawWarmth =
    warmWeight + coolWeight > 0 ? warmWeight / (warmWeight + coolWeight) : 0.5;
  const warmthRatio = Math.min(
    1,
    Math.max(0, rawWarmth + (hansContext?.warmthBias ?? 0) * 0.16)
  );

  // Continuous electronic drive (0 = Lounge/Dub Downtempo -> 0.5 = Deep/Melodic Techno -> 1 = Acid/Hard-Techno)
  const tensionMod = (hansContext?.tensionBias ?? 0.35) * 0.2;
  const energyScore = Math.min(
    1,
    Math.max(
      0,
      edgeDensity * 0.4 + dynamicSpread * 0.25 + normSat * 0.22 + (1 - blackRatio * 0.4) * 0.05 + tensionMod
    )
  );

  // Scale & electronic mood
  let suggestedScale: Exclude<MusicalScale, "auto"> = "dorian";
  let electronicMood = "Melodic Electronica";
  if (energyScore < 0.34) {
    suggestedScale = warmthRatio >= 0.48 ? "lydian" : "pentatonic";
    electronicMood = "Lounge / Dub Electronica";
  } else if (energyScore < 0.66) {
    suggestedScale = warmthRatio >= 0.52 ? "major" : "dorian";
    electronicMood = warmthRatio >= 0.52 ? "Organic Deep House" : "Melodic Techno";
  } else {
    suggestedScale =
      hansContext?.vibe === "dramatic" || hansContext?.vibe === "turbulent" || warmthRatio < 0.45
        ? "phrygian"
        : "minor";
    electronicMood = energyScore > 0.8 ? "Acid / Hard-Techno" : "Driving Techno";
  }

  // Continuous BPM across 82 .. 140
  const suggestedBpm = Math.round(82 + energyScore * 58);

  // Duration scaled cleanly to aspect ratio:
  // Vertical (<0.85): 46-56s | Square (0.85..1.25): 62-75s | Panoramic (>1.25): 90-145s
  const targetDurationSec =
    aspectRatio < 0.85
      ? 46 + (1 - aspectRatio / 0.85) * 10
      : aspectRatio <= 1.25
      ? 62 + ((aspectRatio - 0.85) / 0.4) * 13
      : Math.min(145, 90 + ((aspectRatio - 1.25) / 1.15) * 52);

  const barDurationSec = (60 / suggestedBpm) * 4;
  const totalBars = Math.max(12, Math.min(64, Math.round(targetDurationSec / barDurationSec)));

  const waveformCols = computeWaveformColumnStats(pixels, cols, rows);

  return {
    cols,
    rows,
    pixels,
    naturalWidth: natW,
    naturalHeight: natH,
    aspectRatio,
    totalBars,
    dominantHue: dominantSemitone * 30,
    dominantSemitone,
    avgLightness,
    avgSaturation,
    p25Lightness,
    p75Lightness,
    warmthRatio,
    edgeDensity,
    energyScore,
    layerProfile,
    waveformCols,
    suggestedScale,
    suggestedBpm,
    electronicMood,
  };
}

function quantizeSemitone(
  semitone: number,
  root: number,
  scale: Exclude<MusicalScale, "auto">
): number {
  const intervals = SCALES[scale];
  const rel = ((semitone - root) % 12 + 12) % 12;
  let best = intervals[0];
  let bestDist = 99;
  for (const iv of intervals) {
    const d = Math.min(Math.abs(rel - iv), 12 - Math.abs(rel - iv));
    if (d < bestDist) {
      bestDist = d;
      best = iv;
    }
  }
  return (root + best) % 12;
}

function detectVisualChapters(
  grid: PixelGrid,
  root: number,
  scale: Exclude<MusicalScale, "auto">
): VisualChapter[] {
  const barStats: Array<{ ire: number; spread: number; rootSemi: number; energy: number; seed: number }> = [];

  for (let b = 0; b < grid.totalBars; b++) {
    const x0 = Math.floor((b / grid.totalBars) * grid.cols);
    const x1 = Math.max(x0 + 1, Math.floor(((b + 1) / grid.totalBars) * grid.cols));
    let ireAcc = 0;
    let spreadAcc = 0;
    let transAcc = 0;
    const hueBuckets = new Array(12).fill(0);

    for (let x = x0; x < x1; x++) {
      const wf = grid.waveformCols[x];
      if (wf) {
        ireAcc += wf.meanIre;
        spreadAcc += wf.ireSpread;
        transAcc += wf.transient;
      }
      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + x];
        if (px.s > 14 && px.l > 12 && px.l < 90) {
          hueBuckets[hueToSemitone(px.h).semitone] += px.s;
        }
      }
    }

    const span = Math.max(1, x1 - x0);
    let domSemi = root;
    let maxW = -1;
    for (let i = 0; i < 12; i++) {
      if (hueBuckets[i] > maxW) {
        maxW = hueBuckets[i];
        domSemi = i;
      }
    }

    const ire = ireAcc / span;
    const spread = spreadAcc / span;
    const trans = transAcc / span;
    barStats.push({
      ire,
      spread,
      rootSemi: b === 0 ? root : quantizeSemitone(domSemi, root, scale),
      energy: Math.min(1, ire * 0.35 + spread * 0.45 + trans * 0.5),
      seed: Math.round(ire * 100 + spread * 50 + domSemi * 7),
    });
  }

  const chapters: VisualChapter[] = [];
  let startBar = 0;
  const minChapterLen = Math.max(4, Math.floor(grid.totalBars / 6));
  for (let b = 1; b < barStats.length; b++) {
    const prev = barStats[b - 1];
    const cur = barStats[b];
    const ireJump = Math.abs(cur.ire - prev.ire);
    const rootChanged = cur.rootSemi !== prev.rootSemi;

    if (
      b - startBar >= minChapterLen &&
      (ireJump > 0.13 || (rootChanged && b - startBar >= minChapterLen + 1))
    ) {
      const slice = barStats.slice(startBar, b);
      chapters.push({
        startBar,
        endBar: b - 1,
        rootSemi: slice[0].rootSemi,
        avgEnergy: slice.reduce((a, v) => a + v.energy, 0) / slice.length,
        avgLuma: slice.reduce((a, v) => a + v.ire, 0) / slice.length,
        arpSeed: slice[0].seed,
      });
      startBar = b;
    }
  }

  const tail = barStats.slice(startBar);
  if (tail.length > 0) {
    chapters.push({
      startBar,
      endBar: barStats.length - 1,
      rootSemi: tail[0].rootSemi,
      avgEnergy: tail.reduce((a, v) => a + v.energy, 0) / tail.length,
      avgLuma: tail.reduce((a, v) => a + v.ire, 0) / tail.length,
      arpSeed: tail[0].seed,
    });
  }
  return chapters;
}

export function compileScore(grid: PixelGrid, mix: MixState): CompiledScore {
  const activeScale: Exclude<MusicalScale, "auto"> =
    mix.scale === "auto" ? grid.suggestedScale : mix.scale;
  const root = ((grid.dominantSemitone + mix.transpose) % 12 + 12) % 12;
  const scaleIntervals = SCALES[activeScale];
  const chapters = detectVisualChapters(grid, root, activeScale);

  // Smooth Ableton-style automation curves derived from the painting's Waveform!
  const smoothHigh = smoothCurve(grid.waveformCols.map((w) => w.highIreEnergy), 5);
  const smoothLow = smoothCurve(grid.waveformCols.map((w) => w.lowIreEnergy), 5);
  const smoothMid = smoothCurve(grid.waveformCols.map((w) => w.midIreEnergy), 5);
  const smoothSpread = smoothCurve(grid.waveformCols.map((w) => w.ireSpread), 5);

  const stepsPerBar = 16;
  const totalSteps = grid.totalBars * stepsPerBar;
  const stepDurationSec = 60 / mix.bpm / 4;
  const steps: StepEvent[] = [];

  const degreeToSemi = (deg: number): number => {
    const len = scaleIntervals.length;
    return scaleIntervals[((deg % len) + len) % len];
  };

  for (let b = 0; b < grid.totalBars; b++) {
    const chapter =
      chapters.find((c) => b >= c.startBar && b <= c.endBar) ?? chapters[0];
    const isChapterStart = b === chapter.startBar;
    const isChapterEnd = b === chapter.endBar && b < grid.totalBars - 1;
    const isFinalBar = b === grid.totalBars - 1;

    const barRoot = chapter.rootSemi;
    const thirdSemi = (barRoot + degreeToSemi(2)) % 12;
    const fifthSemi = (barRoot + degreeToSemi(4)) % 12;
    const seventhSemi = (barRoot + degreeToSemi(6)) % 12;
    const ninthSemi = (barRoot + degreeToSemi(1)) % 12;

    // Interlocking electronic arpeggio chord palette for this chapter
    const arpPalette = [
      60 + barRoot,
      60 + thirdSemi + (thirdSemi < barRoot ? 12 : 0),
      60 + fifthSemi + (fifthSemi < barRoot ? 12 : 0),
      60 + seventhSemi + (seventhSemi < barRoot ? 12 : 0),
      72 + ninthSemi,
    ];
    // Polyrhythmic arp cycle length (3, 4, or 5 notes -> hypnotic electronic phrasing!)
    const arpCycleLen = 3 + (chapter.arpSeed % 3);

    const xStart = Math.floor((b / grid.totalBars) * grid.cols);
    const xEnd = Math.max(xStart + 1, Math.floor(((b + 1) / grid.totalBars) * grid.cols));
    const sliceW = Math.max(1, xEnd - xStart);

    for (let s = 0; s < stepsPerBar; s++) {
      const globalStep = b * stepsPerBar + s;
      const colNorm = (globalStep + 0.5) / totalSteps;
      const colX = Math.min(grid.cols - 1, xStart + Math.floor((s / stepsPerBar) * sliceW));
      const wf = grid.waveformCols[colX] ?? {
        meanIre: 0.5,
        lowIreEnergy: 0.2,
        midIreEnergy: 0.5,
        highIreEnergy: 0.2,
        ireSpread: 0.4,
        transient: 0,
      };

      // Smooth Ableton automation lanes at this exact horizontal position
      const laneLow = smoothLow[colX] ?? wf.lowIreEnergy;
      const laneMid = smoothMid[colX] ?? wf.midIreEnergy;
      const laneHigh = smoothHigh[colX] ?? wf.highIreEnergy;
      const laneSpread = smoothSpread[colX] ?? wf.ireSpread;

      const localDrive = Math.min(
        1,
        Math.max(0, grid.energyScore * 0.65 + laneSpread * 0.25 + wf.transient * 0.25)
      );
      const arpFilterOpen = Math.min(
        1,
        Math.max(0.08, laneHigh * 0.75 + laneMid * 0.35 + (isChapterEnd ? (s / 16) * 0.35 : 0))
      );
      const drumIntensity = Math.min(
        1,
        Math.max(0, grid.energyScore * 0.5 + laneSpread * 0.35 + laneLow * 0.2 + laneHigh * 0.2)
      );

      // Sample representative visual coordinates for the painting overlay dots
      let bestLeadY = 0.35;
      let bestBassY = 0.75;
      let bestDrumY = 0.5;
      let bestLeadW = -1;
      let bestBassW = -1;
      for (let y = 0; y < grid.rows; y += 2) {
        const px = grid.pixels[y * grid.cols + colX];
        const yNorm = y / Math.max(1, grid.rows - 1);
        const leadW = px.s * 0.7 + px.l * 0.3;
        if (leadW > bestLeadW) {
          bestLeadW = leadW;
          bestLeadY = yNorm;
        }
        const bassW = (100 - px.l) * 0.8 + px.s * 0.2;
        if (bassW > bestBassW) {
          bestBassW = bassW;
          bestBassY = yNorm;
        }
        if (px.s < 16 && (px.l < 28 || px.l > 74)) {
          bestDrumY = yNorm;
        }
      }

      const colAutoLpf = Math.round(
        Math.max(
          750,
          Math.min(
            12500,
            950 + Math.pow(arpFilterOpen, 1.1) * 7800 + localDrive * 2400
          )
        )
      );

      const events: HansStepEvent[] = [];
      const activePoints: StepEvent["activePoints"] = [];
      const isDropOut = (isChapterEnd && s >= 14) || (isFinalBar && s >= 12);

      // 1. PAD (Tucked subtle stereo harmonic glue — plays ONCE per chapter, HPF 300Hz, never covers the mix!)
      if (isChapterStart && s === 0) {
        const chapterBars = Math.max(2, chapter.endBar - chapter.startBar + 1);
        const padNotes = [
          midiToNote(48 + barRoot),
          midiToNote(60 + thirdSemi),
          midiToNote(60 + seventhSemi),
        ];
        events.push({
          layer: "pad",
          notes: padNotes,
          velocity: 0.42 + laneMid * 0.25,
          durationSec: stepDurationSec * stepsPerBar * Math.min(4, chapterBars) * 0.92,
          cutoff: Math.min(2200, Math.round(700 + arpFilterOpen * 1400)),
          resonance: 1.0,
          panOffset: 0,
          drive: localDrive,
        });
      }

      // 2. SYNTH BASS (Sub Lounge -> Rolling Moog Melodic Techno -> 303 Acid)
      if (!isDropOut) {
        let bassHit = false;
        let bassSemi = barRoot;
        let bassOctOffset = 0;
        let isAcidAccent = false;
        let isAcidSlide = false;
        let bassDurSteps = 2;

        if (localDrive < 0.36) {
          // Lounge / Dub syncopated warm sub
          bassHit = s === 0 || s === 6 || (s === 10 && laneLow > 0.2);
          bassSemi = s === 10 ? fifthSemi : barRoot;
          bassDurSteps = s === 0 ? 5.2 : 3.2;
        } else if (localDrive < 0.68) {
          // Rolling Melodic Techno / Deep House Moog pluck bassline (syncopated around kick!)
          const rollingPattern = [2, 3, 6, 7, 10, 11, 14, 15];
          bassHit = rollingPattern.includes(s) || (s === 0 && laneLow > 0.35);
          bassSemi = s === 14 || s === 15 ? fifthSemi : s === 6 ? thirdSemi : barRoot;
          bassOctOffset = s === 6 || s === 14 ? 12 : 0;
          bassDurSteps = 1.15;
          isAcidAccent = s === 2 || s === 10;
        } else {
          // TB-303 Acid / Hard-Techno 16th groove with accents & slides
          const acidMask = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1];
          bassHit = acidMask[(s + chapter.arpSeed) % 16] === 1;
          const degStep = [0, 0, 0, 4, 0, 2, 0, 6][(Math.floor(s / 2) + chapter.arpSeed) % 8];
          bassSemi = (barRoot + degreeToSemi(degStep)) % 12;
          bassOctOffset = s === 3 || s === 11 ? 12 : 0;
          isAcidAccent = s === 2 || s === 6 || s === 11 || wf.transient > 0.16;
          isAcidSlide = s === 3 || s === 11;
          bassDurSteps = isAcidSlide ? 1.8 : 0.95;
        }

        if (bassHit) {
          const bassMidi = Math.min(50, Math.max(28, 36 + bassSemi + bassOctOffset));
          const vel = Math.min(0.95, 0.55 + laneLow * 0.32 + (isAcidAccent ? 0.15 : 0));
          events.push({
            layer: "bass",
            note: midiToNote(bassMidi),
            subNote: midiToNote(36 + barRoot - 12),
            velocity: vel,
            durationSec: stepDurationSec * bassDurSteps,
            cutoff: Math.round(280 + localDrive * 1200 + arpFilterOpen * 700),
            resonance: localDrive > 0.65 ? (isAcidAccent ? 9.5 : 5.5) : 2.6,
            panOffset: 0,
            drive: localDrive,
            accent: isAcidAccent,
            slide: isAcidSlide,
          });
          if (s % 4 === 0 || isAcidAccent) {
            activePoints.push({
              channel: "bass",
              label: mix.channels.bass.label,
              yNorm: bestBassY,
              color: mix.channels.bass.color,
              intensity: vel,
            });
          }
        }
      }

      // 3. ARP / DUB CHORDS (Hypnotic Juno Pluck Arpeggio at mid/high drive; Dub Techno Stabs at low drive!)
      if (!isDropOut) {
        if (localDrive < 0.38) {
          // Lush Dub Techno / Lounge Chord Stabs echoing into stereo dotted-8th delay!
          const stabStep = s === 3 || (s === 10 && (laneHigh > 0.14 || b % 2 === 1));
          if (stabStep) {
            const dubNotes = [
              midiToNote(60 + barRoot),
              midiToNote(60 + thirdSemi + (thirdSemi < barRoot ? 12 : 0)),
              midiToNote(60 + fifthSemi + (fifthSemi < barRoot ? 12 : 0)),
              midiToNote(60 + seventhSemi + (seventhSemi < barRoot ? 12 : 0)),
            ];
            const vel = Math.min(0.84, 0.45 + arpFilterOpen * 0.38);
            events.push({
              layer: "lead",
              notes: dubNotes,
              velocity: vel,
              durationSec: stepDurationSec * 1.4,
              cutoff: Math.round(650 + arpFilterOpen * 3200),
              resonance: 2.2,
              panOffset: s === 3 ? -0.25 : 0.25,
              drive: localDrive,
              arpOpen: arpFilterOpen,
              isDubChord: true,
            });
            activePoints.push({
              channel: "lead",
              label: mix.channels.lead.label,
              yNorm: bestLeadY,
              color: mix.channels.lead.color,
              intensity: vel,
            });
          }
        } else {
          // Hypnotic Polyrhythmic Electronic Arpeggio (filter sweeps open along the painting!)
          const arpHit =
            localDrive > 0.65
              ? s % 2 === 0 || (arpFilterOpen > 0.55 && s % 4 === 3)
              : s % 2 === 0 && (s !== 14 || arpFilterOpen > 0.45);
          if (arpHit) {
            const arpIdx = (Math.floor(globalStep / 2) + chapter.arpSeed) % arpCycleLen;
            const octaveBoost = arpFilterOpen > 0.68 && s % 8 === 6 ? 12 : 0;
            const noteMidi = Math.min(88, arpPalette[arpIdx % arpPalette.length] + octaveBoost);
            const vel = Math.min(
              0.88,
              0.38 + arpFilterOpen * 0.42 + (s % 4 === 0 ? 0.1 : 0)
            );
            events.push({
              layer: "lead",
              note: midiToNote(noteMidi),
              velocity: vel,
              durationSec: stepDurationSec * (localDrive > 0.7 ? 1.15 : 1.65),
              cutoff: Math.round(520 + arpFilterOpen * 6400),
              resonance: 2.0 + localDrive * 2.5,
              panOffset: ((arpIdx % 3) - 1) * 0.32,
              drive: localDrive,
              arpOpen: arpFilterOpen,
            });
            if (s % 4 === 0) {
              activePoints.push({
                channel: "lead",
                label: mix.channels.lead.label,
                yNorm: bestLeadY,
                color: mix.channels.lead.color,
                intensity: vel,
              });
            }
          }
        }
      }

      // 4. ELECTRONIC DRUM MACHINE (808 / 909 / Warehouse Techno Rumble — driven by drumIntensity & transitions!)
      if (!isDropOut && drumIntensity >= 0.22) {
        const isBreakdown = drumIntensity < 0.34 && !isChapterEnd;
        const kick =
          !isBreakdown &&
          (localDrive >= 0.42
            ? s % 4 === 0 // Driving 4-on-the-floor Deep/Melodic/Hard-Techno kick
            : s === 0 || s === 10 || (s === 6 && laneLow > 0.26)); // Broken Downtempo/Lounge kick

        const rumble = kick && localDrive >= 0.62 ? Math.min(1, (localDrive - 0.55) * 2.1) : 0;
        const clap = !isBreakdown && (s === 4 || s === 12);
        const snareRoll = isChapterEnd && s >= 8 && s < 14 && (s >= 12 || s % 2 === 0);
        const rim = (s === 6 || s === 14) && laneMid > 0.28 && !snareRoll;
        const openHat = !isBreakdown && s % 4 === 2 && drumIntensity >= 0.42;
        const hat =
          !openHat &&
          (drumIntensity >= 0.55 ? true : s % 2 === 0) &&
          (s % 4 !== 0 || localDrive >= 0.52);
        const ride = localDrive >= 0.72 && !isBreakdown && s % 4 === 2;
        const crash = isChapterStart && s === 0 && b > 0;

        const drumParts: DrumParts = {
          kick,
          kickAccent: s === 0 || wf.transient > 0.16,
          rumble,
          clap,
          snareRoll,
          rim,
          hat,
          openHat,
          ride,
          crash,
        };

        if (Object.values(drumParts).some(Boolean)) {
          const vel = Math.min(0.95, 0.52 + drumIntensity * 0.42);
          events.push({
            layer: "drums",
            velocity: vel,
            durationSec: stepDurationSec,
            cutoff: 14500,
            resonance: 1,
            panOffset: 0,
            drive: localDrive,
            drumParts,
          });
          if (kick || clap || crash) {
            activePoints.push({
              channel: "drums",
              label: mix.channels.drums.label,
              yNorm: bestDrumY,
              color: mix.channels.drums.color,
              intensity: vel,
            });
          }
        }
      }

      // 5. SWEEPS & AIR (Real electronic risers before chapter drops & downlifters on drops!)
      if (isChapterEnd && s === 0) {
        events.push({
          layer: "fx",
          velocity: 0.55 + localDrive * 0.3,
          durationSec: stepDurationSec * 14,
          cutoff: 4200,
          resonance: 2.8,
          panOffset: 0,
          drive: localDrive,
          sweepKind: "riser",
        });
      } else if (isChapterStart && s === 0 && b > 0) {
        events.push({
          layer: "fx",
          velocity: 0.5 + localDrive * 0.25,
          durationSec: stepDurationSec * 12,
          cutoff: 3800,
          resonance: 2.0,
          panOffset: 0,
          drive: localDrive,
          sweepKind: "downlifter",
        });
      }

      steps.push({
        step: globalStep,
        colNorm,
        colAutoLpf,
        colWaveformBands: {
          low: laneLow,
          mid: laneMid,
          high: laneHigh,
          spread: laneSpread,
          mean: wf.meanIre,
          transient: wf.transient,
        },
        events,
        activePoints,
      });
    }
  }

  return {
    steps,
    stepDurationSec,
    totalDurationSec: totalSteps * stepDurationSec,
    rootNoteName: NOTE_NAMES[root],
    activeScale,
    chapters,
    energyScore: grid.energyScore,
  };
}
