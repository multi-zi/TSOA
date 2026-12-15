import {
  ChannelId,
  HslRange,
  MixState,
  MusicalScale,
} from "@/types/artwork";

export interface HslPixel {
  h: number; // 0-360
  s: number; // 0-100
  l: number; // 0-100
  r: number;
  g: number;
  b: number;
}

export interface PixelGrid {
  cols: number;
  rows: number;
  pixels: HslPixel[]; // row-major: y * cols + x
  naturalWidth: number;
  naturalHeight: number;
  aspectRatio: number;
  colorEntropy: number; // 0.8 to 1.25
  totalBars: number; // 16 to 56 bars
  dominantHue: number;
  dominantSemitone: number;
  avgLightness: number;
  p75Lightness: number; // 75th percentile lightness so kick adapts to dark paintings too
  p25Lightness: number; // 25th percentile lightness for bassline sensitivity
  suggestedScale: Exclude<MusicalScale, "auto">;
  suggestedBpm: number;
  electronicMood: string;
}

export interface StepEvent {
  step: number;
  colNorm: number;
  melody?: {
    note: string;
    velocity: number;
    yNorm: number;
    color: string;
    durationSec: number;
    cutoff: number;
    resonance: number;
    panOffset: number;
  };
  harmony?: {
    notes: string[];
    velocity: number;
    yNorm: number;
    color: string;
    isStab: boolean;
    cutoff: number;
  };
  strings?: {
    note: string;
    subNote: string;
    velocity: number;
    cutoff: number;
    durationSteps: number;
    accent: boolean;
    color: string;
  };
  rhythm?: {
    kick: boolean;
    kickAccent: boolean;
    clap: boolean;
    hat: boolean;
    openHat: boolean;
    shaker: boolean;
    velocity: number;
    yNorm: number;
  };
  ambient?: { notes: string[]; velocity: number; density: number };
  activePoints: Array<{
    channel: ChannelId;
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
}

const NOTE_NAMES = [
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

const SCALES: Record<Exclude<MusicalScale, "auto">, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

const HUE_STOPS: Array<{ hue: number; semitone: number; octaveBoost: number }> = [
  { hue: 0, semitone: 0, octaveBoost: 0 },
  { hue: 18, semitone: 1, octaveBoost: 0 },
  { hue: 34, semitone: 2, octaveBoost: 0 },
  { hue: 48, semitone: 3, octaveBoost: 0 },
  { hue: 62, semitone: 4, octaveBoost: 0 },
  { hue: 112, semitone: 5, octaveBoost: 0 },
  { hue: 145, semitone: 6, octaveBoost: 0 },
  { hue: 165, semitone: 7, octaveBoost: 0 },
  { hue: 185, semitone: 8, octaveBoost: 0 },
  { hue: 208, semitone: 9, octaveBoost: 0 },
  { hue: 235, semitone: 10, octaveBoost: 0 },
  { hue: 256, semitone: 11, octaveBoost: 0 },
  { hue: 295, semitone: 0, octaveBoost: 1 },
  { hue: 342, semitone: 0, octaveBoost: 0 },
];

export function hueToSemitone(hue: number): {
  semitone: number;
  octaveBoost: number;
} {
  let best = HUE_STOPS[0];
  let bestDist = 999;
  for (const stop of HUE_STOPS) {
    const d = Math.abs(hue - stop.hue);
    const wrapped = Math.min(d, 360 - d);
    if (wrapped < bestDist) {
      bestDist = wrapped;
      best = stop;
    }
  }
  return { semitone: best.semitone, octaveBoost: best.octaveBoost };
}

export function rgbToHsl(r: number, g: number, b: number): {
  h: number;
  s: number;
  l: number;
} {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: l * 100 };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case rn:
      h = (gn - bn) / d + (gn < bn ? 6 : 0);
      break;
    case gn:
      h = (bn - rn) / d + 2;
      break;
    case bn:
      h = (rn - gn) / d + 4;
      break;
  }
  h /= 6;
  return { h: h * 360, s: s * 100, l: l * 100 };
}

export function createDefaultMixState(suggestedBpm = 118): MixState {
  return {
    bpm: suggestedBpm,
    scale: "auto",
    transpose: 0,
    reverb: 0.35,
    delay: 0.28,
    channels: {
      melody: {
        id: "melody",
        label: "Lead / Arp",
        subtitle: "Colori vividi",
        color: "#fb7185",
        gain: 0.72,
        pan: 0.06,
        mute: false,
        solo: false,
        filterFreq: 7500,
        instrument: "piano",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 26,
          satMax: 100,
          lightMin: 30,
          lightMax: 86,
        },
      },
      harmony: {
        id: "harmony",
        label: "Stabs / Pad",
        subtitle: "Cluster medi",
        color: "#fbbf24",
        gain: 0.62,
        pan: -0.08,
        mute: false,
        solo: false,
        filterFreq: 4200,
        instrument: "rhodes",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 16,
          satMax: 95,
          lightMin: 24,
          lightMax: 74,
        },
      },
      strings: {
        id: "strings",
        label: "Bassline",
        subtitle: "Colori scuri + Neri",
        color: "#818cf8",
        gain: 0.88,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2200,
        instrument: "strings",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 100,
          lightMin: 0,
          lightMax: 42,
        },
      },
      rhythm: {
        id: "rhythm",
        label: "Cassa & Groove",
        subtitle: "Bianchi e alte luci",
        color: "#f8fafc",
        gain: 0.95,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 14000,
        instrument: "percussion",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 55,
          lightMin: 60,
          lightMax: 100,
        },
      },
      ambient: {
        id: "ambient",
        label: "Texture",
        subtitle: "Grigi e atmosfera",
        color: "#2dd4bf",
        gain: 0.48,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 1900,
        instrument: "pad",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 24,
          lightMin: 22,
          lightMax: 75,
        },
      },
    },
  };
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

export function extractImageGrid(img: HTMLImageElement): PixelGrid {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 600;
  const aspectRatio = Math.min(2.4, Math.max(0.45, natW / natH));

  const rows = 48;
  const cols = Math.min(144, Math.max(48, Math.round(72 * aspectRatio)));

  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }

  ctx.drawImage(img, 0, 0, cols, rows);
  const { data } = ctx.getImageData(0, 0, cols, rows);

  const pixels: HslPixel[] = new Array(cols * rows);
  const lightnessList: number[] = new Array(cols * rows);
  const hueBuckets = new Array(12).fill(0);
  let totalL = 0;
  let totalContrastAcc = 0;

  for (let i = 0; i < cols * rows; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    pixels[i] = { h, s, l, r, g, b };
    lightnessList[i] = l;
    totalL += l;

    if (s > 16 && l > 10 && l < 92) {
      const { semitone } = hueToSemitone(h);
      hueBuckets[semitone] += s;
    }

    if (i > 0) {
      totalContrastAcc += Math.abs(l - pixels[i - 1].l);
    }
  }

  const sortedL = [...lightnessList].sort((a, b) => a - b);
  const p25Lightness = sortedL[Math.floor(sortedL.length * 0.25)] ?? 25;
  const p75Lightness = sortedL[Math.floor(sortedL.length * 0.75)] ?? 65;

  let dominantSemitone = 0;
  let maxBucket = -1;
  let activeHues = 0;
  const totalHueWeight = hueBuckets.reduce((a, b) => a + b, 0) || 1;
  for (let s = 0; s < 12; s++) {
    if (hueBuckets[s] > maxBucket) {
      maxBucket = hueBuckets[s];
      dominantSemitone = s;
    }
    if (hueBuckets[s] / totalHueWeight > 0.04) {
      activeHues++;
    }
  }

  const avgLightness = totalL / (cols * rows);
  const avgContrast = totalContrastAcc / (cols * rows);

  // Duration algorithm: Aspect Ratio + Pixel Area + Color Entropy
  const ratioFactor = Math.pow(aspectRatio, 0.75);
  const pixelArea = natW * natH;
  const areaFactor = Math.min(
    1.18,
    Math.max(0.88, 1 + Math.log10(Math.max(100000, pixelArea) / 500000) * 0.14)
  );
  const colorEntropy = Math.min(
    1.22,
    Math.max(0.85, 0.84 + (activeHues / 12) * 0.25 + Math.min(0.15, avgContrast / 90))
  );

  const rawBars = 28 * ratioFactor * areaFactor * colorEntropy;
  const totalBars = Math.min(56, Math.max(16, Math.round(rawBars / 2) * 2));

  let suggestedScale: Exclude<MusicalScale, "auto"> = "minor";
  let electronicMood = "Melodic Techno";
  let suggestedBpm = 120;

  if (avgLightness > 56 && avgContrast > 10) {
    suggestedScale = "major";
    electronicMood = "Organic / Deep House";
    suggestedBpm = Math.round(Math.min(124, Math.max(114, 114 + avgContrast * 0.45)));
  } else if (avgContrast < 8) {
    suggestedScale = "pentatonic";
    electronicMood = "Hypnotic Electronica";
    suggestedBpm = Math.round(Math.min(112, Math.max(98, 98 + avgContrast * 1.1)));
  } else if (avgLightness >= 40 && avgLightness <= 56) {
    suggestedScale = "dorian";
    electronicMood = "Progressive Electronica";
    suggestedBpm = Math.round(Math.min(124, Math.max(112, 112 + avgContrast * 0.5)));
  } else {
    suggestedScale = "minor";
    electronicMood = "Melodic Techno";
    suggestedBpm = Math.round(Math.min(128, Math.max(118, 118 + avgContrast * 0.45)));
  }

  return {
    cols,
    rows,
    pixels,
    naturalWidth: natW,
    naturalHeight: natH,
    aspectRatio,
    colorEntropy,
    totalBars,
    dominantHue: dominantSemitone * 30,
    dominantSemitone,
    avgLightness,
    p75Lightness,
    p25Lightness,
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
  if (scale === "chromatic") return semitone;
  const intervals = SCALES[scale];
  const rel = ((semitone - root) % 12 + 12) % 12;

  let closest = intervals[0];
  let minDist = 99;
  for (const iv of intervals) {
    const d = Math.min(Math.abs(rel - iv), 12 - Math.abs(rel - iv));
    if (d < minDist) {
      minDist = d;
      closest = iv;
    }
  }
  return (root + closest) % 12;
}

function midiToNote(midi: number): string {
  const clamped = Math.max(24, Math.min(96, Math.round(midi)));
  const note = NOTE_NAMES[clamped % 12];
  const octave = Math.floor(clamped / 12) - 1;
  return `${note}${octave}`;
}

// 5 distinct Bassline groove styles selected per bar by the dark/color texture
const BASS_PATTERNS: Array<Array<{ trigger: boolean; dur: number; oct: number; accent: boolean }>> = [
  // 0: Driving Melodic Techno off-beat + syncopation
  [
    { trigger: true, dur: 2, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 1, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
  ],
  // 1: Funky Deep House dotted groove (0, 3, 6, 10, 12, 15)
  [
    { trigger: true, dur: 3, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 3, oct: 1, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: false },
  ],
  // 2: Rolling 16th Acid / Synthwave octave bounce
  [
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: true },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: true },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: true },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: true },
    { trigger: true, dur: 1, oct: 0, accent: false },
    { trigger: true, dur: 1, oct: 1, accent: true },
  ],
  // 3: Long Reese / Sub Glide movement (0, 6, 8, 14)
  [
    { trigger: true, dur: 6, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 1, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 6, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
  ],
  // 4: Minimal Broken-Beat / Electro pulse (0, 4, 7, 11, 14)
  [
    { trigger: true, dur: 2, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 3, oct: 1, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 0, accent: true },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
    { trigger: true, dur: 2, oct: 1, accent: false },
    { trigger: false, dur: 0, oct: 0, accent: false },
  ],
];

// 5 distinct Lead / Arp rhythmic & phrasing styles so it never sounds monotonous
const LEAD_STYLES: Array<{
  steps: number[];
  gateMult: number;
  octaveJumpSteps: Set<number>;
  direction: "up" | "down" | "pendulum" | "call_response" | "poly3";
}> = [
  // 0: Polyrhythmic 3-over-4 pluck (modern electronic signature)
  {
    steps: [0, 3, 6, 9, 12, 14],
    gateMult: 1.9,
    octaveJumpSteps: new Set([6, 14]),
    direction: "poly3",
  },
  // 1: Call & Response lyrical synth lead (breathing space in second half of bar)
  {
    steps: [0, 2, 4, 7, 12],
    gateMult: 3.4,
    octaveJumpSteps: new Set([4]),
    direction: "call_response",
  },
  // 2: Fast 16th hypnotic ascending arpeggio with rhythmic gaps
  {
    steps: [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 14],
    gateMult: 1.15,
    octaveJumpSteps: new Set([2, 6, 10, 14]),
    direction: "up",
  },
  // 3: Syncopated off-beat House/Techno stab melody
  {
    steps: [2, 5, 7, 10, 13, 15],
    gateMult: 1.6,
    octaveJumpSteps: new Set([7, 15]),
    direction: "down",
  },
  // 4: Sparse atmospheric crystalline bells / wide intervals
  {
    steps: [0, 6, 11],
    gateMult: 4.5,
    octaveJumpSteps: new Set([6, 11]),
    direction: "pendulum",
  },
];

export function compileScore(grid: PixelGrid, mix: MixState): CompiledScore {
  const activeScale: Exclude<MusicalScale, "auto"> =
    mix.scale === "auto" ? grid.suggestedScale : mix.scale;
  const root = ((grid.dominantSemitone + mix.transpose) % 12 + 12) % 12;
  const scaleIntervals = SCALES[activeScale];

  const stepsPerBar = 16;
  const totalSteps = grid.totalBars * stepsPerBar;
  const stepDurationSec = 60 / mix.bpm / 4; // 16th note
  const steps: StepEvent[] = [];

  for (let b = 0; b < grid.totalBars; b++) {
    const xStart = Math.floor((b / grid.totalBars) * grid.cols);
    const xEnd = Math.max(
      xStart + 1,
      Math.floor(((b + 1) / grid.totalBars) * grid.cols)
    );

    const harmonyBuckets = new Array(12).fill(0);
    let harmonyColor = "#fbbf24";
    let harmonyYAcc = 0;
    let harmonyCount = 0;

    let rhythmCount = 0;
    let rhythmRelativeBrightCount = 0;
    let rhythmYAcc = 0;
    let rhythmContrastEdges = 0;

    let ambientCount = 0;
    let ambientYAcc = 0;

    let melSatAcc = 0;
    let melLightAcc = 0;
    let melCount = 0;

    // Spatial sub-slices across this bar so Bassline & Lead evolve step-by-step from real colors!
    const bassCandidates: Array<{ semi: number; s: number; l: number; yNorm: number; color: string }> = [];
    const leadSpatialNotes: Array<{ semi: number; octBoost: number; s: number; l: number; yNorm: number; color: string }> = [];

    const regionCells = (xEnd - xStart) * grid.rows;

    for (let x = xStart; x < xEnd; x++) {
      let prevL = -1;
      // Pick best lead & bass pixel per vertical zone in this column so we get diverse notes!
      let colBestLead: { px: HslPixel; yNorm: number; score: number } | null = null;
      let colBestBass: { px: HslPixel; yNorm: number; score: number } | null = null;

      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + x];
        const yNorm = y / (grid.rows - 1);

        // 1. Lead / Arp candidates
        if (matchesHsl(px, mix.channels.melody.hsl)) {
          melSatAcc += px.s;
          melLightAcc += px.l;
          melCount++;
          // Vary vertical preference across bars so we read top, middle, and bottom motifs
          const zoneBias = 1 - Math.abs(yNorm - ((b % 3) * 0.35 + 0.15));
          const score = px.s * (0.7 + zoneBias * 0.6);
          if (!colBestLead || score > colBestLead.score) {
            colBestLead = { px, yNorm, score };
          }
        }

        // 2. Harmony cluster
        if (matchesHsl(px, mix.channels.harmony.hsl)) {
          const { semitone } = hueToSemitone(px.h);
          harmonyBuckets[semitone] += px.s;
          harmonyYAcc += yNorm;
          if (harmonyCount === 0) {
            harmonyColor = `rgb(${px.r},${px.g},${px.b})`;
          }
          harmonyCount++;
        }

        // 3. Bassline = Colors + Blacks!
        // Matches either user's Bassline HSL range OR dark colored pixels / shadows relative to painting
        const inBassHsl = matchesHsl(px, mix.channels.strings.hsl);
        const isDarkColor = px.l <= Math.max(mix.channels.strings.hsl.lightMax, grid.p25Lightness + 12);
        if (inBassHsl || isDarkColor) {
          // Score favors rich dark colors AND deep blacks
          const darknessWeight = 100 - px.l;
          const colorBonus = px.s * 0.65;
          const score = darknessWeight + colorBonus;
          if (!colBestBass || score > colBestBass.score) {
            colBestBass = { px, yNorm, score };
          }
        }

        // 4. Rhythm / Kick = Whites + Highlights + Relative bright peaks
        if (matchesHsl(px, mix.channels.rhythm.hsl)) {
          rhythmCount++;
          rhythmYAcc += yNorm;
        } else if (px.l >= grid.p75Lightness) {
          rhythmRelativeBrightCount++;
          rhythmYAcc += yNorm;
        }
        if (prevL >= 0 && Math.abs(px.l - prevL) > 18) {
          rhythmContrastEdges++;
        }
        prevL = px.l;

        // 5. Texture (Grays)
        if (matchesHsl(px, mix.channels.ambient.hsl)) {
          ambientCount++;
          ambientYAcc += yNorm;
        }
      }

      if (colBestLead) {
        const { semitone, octaveBoost } = hueToSemitone(colBestLead.px.h);
        const qSemi = quantizeSemitone(
          (semitone + mix.transpose + 12) % 12,
          root,
          activeScale
        );
        leadSpatialNotes.push({
          semi: qSemi,
          octBoost: octaveBoost,
          s: colBestLead.px.s,
          l: colBestLead.px.l,
          yNorm: colBestLead.yNorm,
          color: `rgb(${colBestLead.px.r},${colBestLead.px.g},${colBestLead.px.b})`,
        });
      }

      if (colBestBass) {
        const bPx = colBestBass.px;
        // Pure black/achromatic shadow -> anchor to root or 5th; Dark Color -> map its Hue to a scale bass note!
        let bassSemi = root;
        if (bPx.s >= 14) {
          const { semitone } = hueToSemitone(bPx.h);
          bassSemi = quantizeSemitone(
            (semitone + mix.transpose + 12) % 12,
            root,
            activeScale
          );
        }
        bassCandidates.push({
          semi: bassSemi,
          s: bPx.s,
          l: bPx.l,
          yNorm: colBestBass.yNorm,
          color:
            bPx.s >= 14
              ? `rgb(${bPx.r},${bPx.g},${bPx.b})`
              : mix.channels.strings.color,
        });
      }
    }

    // Bar chord root from dominant harmony color
    let domSemi = root;
    let maxW = -1;
    for (let s = 0; s < 12; s++) {
      if (harmonyBuckets[s] > maxW) {
        maxW = harmonyBuckets[s];
        domSemi = s;
      }
    }
    const barRoot =
      b === 0
        ? root
        : quantizeSemitone((domSemi + mix.transpose + 12) % 12, root, activeScale);

    const relIdx = scaleIntervals.indexOf(((barRoot - root) % 12 + 12) % 12);
    const idx = relIdx >= 0 ? relIdx : 0;
    const thirdSemi = (root + scaleIntervals[(idx + 2) % scaleIntervals.length]) % 12;
    const fifthSemi = (root + scaleIntervals[(idx + 4) % scaleIntervals.length]) % 12;
    const seventhSemi = (root + scaleIntervals[(idx + 6) % scaleIntervals.length]) % 12;

    const chordSemis = [barRoot, thirdSemi, fifthSemi, seventhSemi];
    const chordNotes = [
      midiToNote(48 + barRoot),
      midiToNote(52 + thirdSemi),
      midiToNote(48 + fifthSemi),
      midiToNote(60 + seventhSemi),
    ];

    // Effective rhythm energy combines strict white HSL matches + relative highlights + contrast edges
    const strictWhiteDensity = rhythmCount / regionCells;
    const relBrightDensity = rhythmRelativeBrightCount / regionCells;
    const edgeDensity = rhythmContrastEdges / regionCells;
    const kickEnergy = Math.min(
      1,
      strictWhiteDensity * 2.2 + relBrightDensity * 0.75 + edgeDensity * 0.9
    );
    const rhythmY =
      rhythmCount + rhythmRelativeBrightCount > 0
        ? rhythmYAcc / (rhythmCount + rhythmRelativeBrightCount)
        : 0.5;

    const ambientDensity = ambientCount / regionCells;
    const melodyDensity = melCount / regionCells;
    const avgMelSat = melCount > 0 ? melSatAcc / melCount : 45;
    const avgMelLight = melCount > 0 ? melLightAcc / melCount : 50;

    // Build a varied 4-note bass pitch sequence for this bar from dark colors + blacks
    // Step 0 anchors on barRoot (or first dark color), middle steps move through dark colors & 5th/octave!
    const distinctBassSemis: Array<{ semi: number; s: number; l: number; yNorm: number; color: string }> = [];
    for (const cand of bassCandidates) {
      if (
        distinctBassSemis.length === 0 ||
        distinctBassSemis[distinctBassSemis.length - 1].semi !== cand.semi
      ) {
        distinctBassSemis.push(cand);
      }
    }
    if (distinctBassSemis.length === 0) {
      distinctBassSemis.push({
        semi: barRoot,
        s: 20,
        l: 15,
        yNorm: 0.75,
        color: mix.channels.strings.color,
      });
    }
    // Ensure melodic motion even if slice has only 1 dark color by adding color-derived 5th / 3rd / 7th
    if (distinctBassSemis.length === 1) {
      const base = distinctBassSemis[0];
      distinctBassSemis.push(
        { ...base, semi: fifthSemi },
        { ...base, semi: thirdSemi },
        { ...base, semi: barRoot }
      );
    }

    // Choose Bass groove pattern dynamically from the slice's dark color saturation & contrast!
    const avgBassSat =
      bassCandidates.reduce((acc, c) => acc + c.s, 0) /
      Math.max(1, bassCandidates.length);
    const avgBassLight =
      bassCandidates.reduce((acc, c) => acc + c.l, 0) /
      Math.max(1, bassCandidates.length);
    const bassPatternIdx =
      Math.floor(avgBassSat / 18 + avgBassLight / 14 + edgeDensity * 10 + (b % 2)) %
      BASS_PATTERNS.length;
    const bassPattern = BASS_PATTERNS[bassPatternIdx];

    // Build rich, non-repetitive Lead/Arp pitch pool by combining spatial color notes + chord extensions
    const distinctLeadNotes = leadSpatialNotes.filter(
      (n, i, arr) => i === 0 || n.semi !== arr[i - 1].semi
    );
    // Weave chord intervals if a slice is monochrome so the arpeggiator still plays a musical arpeggio instead of 1 repeated note!
    if (distinctLeadNotes.length < 3 && leadSpatialNotes.length > 0) {
      const ref = leadSpatialNotes[0];
      for (const cs of chordSemis) {
        if (!distinctLeadNotes.some((d) => d.semi === cs)) {
          distinctLeadNotes.push({ ...ref, semi: cs });
        }
      }
    }

    // Select Lead/Arp style dynamically based on this slice's saturation, lightness, contrast, and bar phrasing
    const leadStyleIdx =
      Math.floor(
        avgMelSat / 22 + avgMelLight / 25 + edgeDensity * 12 + Math.floor(b / 2)
      ) % LEAD_STYLES.length;
    const leadStyle = LEAD_STYLES[leadStyleIdx];
    const leadStepSet = new Set(leadStyle.steps);

    let bassNoteCounter = 0;
    let leadNoteCounter = 0;

    for (let s = 0; s < stepsPerBar; s++) {
      const globalStep = b * stepsPerBar + s;
      const colNorm = (globalStep + 0.5) / totalSteps;
      const activePoints: StepEvent["activePoints"] = [];
      const event: StepEvent = { step: globalStep, colNorm, activePoints };

      // 1. CASSA & GROOVE (Punchy, audible, reactive to brights/whites/contrast)
      // - Very dark/calm slice (kickEnergy < 0.14): deep half-time pulse (beats 1 & 3-and)
      // - Medium slice (0.14..0.38): classic driving 4-on-the-floor kick (0, 4, 8, 12) + offbeat hat
      // - Bright/high-contrast slice (> 0.38): 4-on-the-floor + syncopated ghost kick (14 or 15) + clap + open hat + 16th shaker
      const isDriving4x4 = kickEnergy >= 0.14;
      const isHighEnergy = kickEnergy >= 0.38;
      const isTurnaroundBar = b % 4 === 3;

      const mainKick = isDriving4x4
        ? s % 4 === 0
        : s === 0 || s === 10;
      const fillKick =
        (isHighEnergy && s === 14) || (isTurnaroundBar && s === 15 && kickEnergy > 0.2);
      const kick = mainKick || fillKick;
      const kickAccent = s === 0 || s === 8;

      const clap = kickEnergy >= 0.24 && (s === 4 || s === 12 || (isTurnaroundBar && s === 15));
      const openHat = isDriving4x4 && s % 4 === 2;
      const hat = !openHat && kickEnergy >= 0.2 && s % 2 === 0;
      const shaker = isHighEnergy && s % 2 === 1;

      if (kick || clap || openHat || hat || shaker) {
        const vel = Math.min(1, 0.62 + kickEnergy * 0.38);
        event.rhythm = {
          kick,
          kickAccent,
          clap,
          hat,
          openHat,
          shaker,
          velocity: vel,
          yNorm: rhythmY,
        };
        if (kick || clap) {
          activePoints.push({
            channel: "rhythm",
            yNorm: rhythmY,
            color: "#ffffff",
            intensity: vel,
          });
        }
      }

      // 2. BASSLINE (Colors + Blacks -> Melodic & Rhythmic Electronic Bass)
      const bp = bassPattern[s];
      if (bp.trigger && distinctBassSemis.length > 0) {
        // Beat 1 grounds on barRoot or first dark color; subsequent steps walk through dark color pitches
        const cand =
          s === 0
            ? { ...distinctBassSemis[0], semi: barRoot }
            : distinctBassSemis[bassNoteCounter % distinctBassSemis.length];
        bassNoteCounter++;

        const baseMidi = 36 + cand.semi + bp.oct * 12; // C2..B3 punchy synth bass range
        const subMidi = 24 + cand.semi; // C1..B1 true sub layer
        // Darker blacks -> deeper warm filter; saturated dark colors -> brighter resonant acid/pluck growl!
        const cutoff = Math.min(
          2800,
          Math.max(260, 320 + cand.s * 18 + (bp.accent ? 450 : 0))
        );
        const vel = Math.min(0.95, 0.58 + (100 - cand.l) * 0.0035 + (bp.accent ? 0.12 : 0));

        event.strings = {
          note: midiToNote(baseMidi),
          subNote: midiToNote(subMidi),
          velocity: vel,
          cutoff,
          durationSteps: bp.dur,
          accent: bp.accent,
          color: cand.color,
        };
        activePoints.push({
          channel: "strings",
          yNorm: cand.yNorm,
          color: cand.color,
          intensity: vel,
        });
      }

      // 3. STABS / PAD (Harmony)
      const isStabMode = isHighEnergy && avgMelSat > 42;
      const triggerHarmony = isStabMode
        ? s === 0 || s === 3 || s === 6 || s === 11
        : s === 0 || (s === 8 && edgeDensity > 0.18);
      if (triggerHarmony && harmonyCount > 0) {
        event.harmony = {
          notes: isStabMode ? chordNotes.slice(0, 3) : chordNotes,
          velocity: isStabMode ? 0.62 : 0.68,
          yNorm: harmonyYAcc / harmonyCount,
          color: harmonyColor,
          isStab: isStabMode,
          cutoff: Math.min(4800, 1100 + avgMelSat * 34),
        };
        if (s === 0 || s === 6) {
          activePoints.push({
            channel: "harmony",
            yNorm: harmonyYAcc / harmonyCount,
            color: harmonyColor,
            intensity: 0.6,
          });
        }
      }

      // 4. LEAD / ARP (Dynamic phrasing, multi-directional contours, filter & stereo motion)
      if (distinctLeadNotes.length > 0 && melodyDensity > 0.015 && leadStepSet.has(s)) {
        const poolLen = distinctLeadNotes.length;
        let pickIdx = 0;
        if (leadStyle.direction === "up" || leadStyle.direction === "poly3") {
          pickIdx = leadNoteCounter % poolLen;
        } else if (leadStyle.direction === "down") {
          pickIdx = (poolLen - 1 - (leadNoteCounter % poolLen) + poolLen) % poolLen;
        } else if (leadStyle.direction === "pendulum") {
          const cycle = poolLen > 1 ? poolLen * 2 - 2 : 1;
          const pos = leadNoteCounter % cycle;
          pickIdx = pos < poolLen ? pos : cycle - pos;
        } else {
          // call_response: motif in first half, resolution to chord tone at step 12
          pickIdx = s === 12 ? 0 : (leadNoteCounter * 2) % poolLen;
        }
        leadNoteCounter++;

        const picked = distinctLeadNotes[pickIdx];
        const baseOct = picked.l > 68 ? 5 : 4;
        const jumpOct = leadStyle.octaveJumpSteps.has(s) ? 1 : 0;
        const midi = Math.max(
          55,
          Math.min(88, (baseOct + picked.octBoost + jumpOct + 1) * 12 + picked.semi)
        );

        // Modulate filter cutoff, resonance & stereo pan dynamically per note so it breathes like a real modular synth!
        const lfo = Math.sin((globalStep / 16) * Math.PI * 2);
        const cutoff = Math.min(
          8500,
          Math.max(700, 1400 + picked.s * 48 + lfo * 900 + (jumpOct ? 1100 : 0))
        );
        const resonance = 1.8 + (picked.s / 100) * 3.8;
        const panOffset = (picked.yNorm - 0.5) * 0.55;
        const vel = Math.min(0.88, Math.max(0.32, (picked.s / 100) * 0.9));

        event.melody = {
          note: midiToNote(midi),
          velocity: vel,
          yNorm: picked.yNorm,
          color: picked.color,
          durationSec: stepDurationSec * leadStyle.gateMult,
          cutoff,
          resonance,
          panOffset,
        };
        activePoints.push({
          channel: "melody",
          yNorm: picked.yNorm,
          color: picked.color,
          intensity: vel,
        });
      }

      // 5. TEXTURE (Grays)
      if (ambientDensity > 0.05 && b % 2 === 0 && s === 0) {
        event.ambient = {
          notes: [chordNotes[0], chordNotes[2]],
          velocity: Math.min(0.68, 0.25 + ambientDensity * 0.55),
          density: ambientDensity,
        };
        activePoints.push({
          channel: "ambient",
          yNorm: ambientYAcc / ambientCount,
          color: mix.channels.ambient.color,
          intensity: Math.min(1, ambientDensity * 1.4),
        });
      }

      steps.push(event);
    }
  }

  return {
    steps,
    stepDurationSec,
    totalDurationSec: totalSteps * stepDurationSec,
    rootNoteName: NOTE_NAMES[root],
    activeScale,
  };
}
