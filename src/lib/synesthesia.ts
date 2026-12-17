import {
  ArrangementArchetype,
  ChannelConfig,
  ChannelId,
  ChromaticChannelId,
  HslRange,
  LegacyChannelId,
  MappingMode,
  MixState,
  MusicalScale,
} from "@/types/artwork";
import { classifyPixelPigment } from "./pigmentClassifier";
import { computeWaveformColumnStats } from "./waveformMonitor";

export const LEGACY_CHANNEL_ORDER: LegacyChannelId[] = [
  "melody",
  "harmony",
  "rhythm",
  "ambient",
];

export const ORCHESTRAL_CHANNEL_ORDER: ChromaticChannelId[] = [
  "percussion",
  "bass",
  "strings",
  "synth",
  "woodwinds",
  "keyboards",
];

export const ALL_CHANNEL_IDS: ChannelId[] = [
  ...LEGACY_CHANNEL_ORDER,
  ...ORCHESTRAL_CHANNEL_ORDER,
];

export function getVisibleChannels(mode: MappingMode): ChannelId[] {
  return mode === "electronic-legacy"
    ? LEGACY_CHANNEL_ORDER
    : ORCHESTRAL_CHANNEL_ORDER;
}

export interface HslPixel {
  h: number; // 0-360
  s: number; // 0-100
  l: number; // 0-100
  r: number;
  g: number;
  b: number;
}

export interface ChromaticBandSummary {
  coverage: number; // 0..1
  avgSaturation: number;
  peakSaturation: number;
  avgLightness: number;
}

export interface DrumSignature {
  meter: "ternary" | "binary" | "panoramic";
  stepsPerBar: number;
  blackPct: number; // % of black pixels (l <= 30) across the painting -> cassa
  grayPct: number; // % of gray pixels (30 < l < 68, s <= 28) -> snare/rimshot/sideStick/toms
  whitePct: number; // % of white pixels (l >= 68) -> kick/hats/cymbals/tambourine
  asymmetry: number;
  cassaSteps: Set<number>;
  snareSteps: Set<number>;
  kickSteps: Set<number>;
  hatSteps: Set<number>;
}

export interface SectionBarProfile {
  coverage: number;
  avgY: number; // 0..1
  ySpread: number; // 0..1 vertical span in bar
  avgSat: number;
  avgLight: number;
}

export interface GlobalOrchestralBlueprint {
  barRoots: number[];
  motifSemis: number[][]; // 4-note shared melodic theme per bar across the whole painting
  sections: Record<"strings" | "synth" | "woodwinds" | "keyboards", SectionBarProfile[]>;
}

export interface ParametricMusicalConfig {
  archetype: ArrangementArchetype;
  scale: Exclude<MusicalScale, "auto">;
  rootSemitone: number;
  baseOctave: number;
  baseFilterCutoff: number;
  bpm: number;
  warmthRatio: number;
  avgSaturation: number;
  edgeDensity: number;
  rhythmThreshold: number;
  topColors: Array<{ hue: number; semitone: number; lightness: number }>;
  stepEnergy16: number[]; // 0..1 normalized contrast+lightness for 16 steps
  zoneWeights: { bottom: number; center: number; top: number };
  fourBarDegrees: number[]; // 4 scale-degree indices for the 4-bar loop
  motifA: Array<{ step: number; degreeOffset: number }>; // 1-bar 4-note motif
  motifB: Array<{ step: number; degreeOffset: number }>; // inverted/varied B bar
}

export interface PixelGrid {
  cols: number;
  rows: number;
  pixels: HslPixel[]; // row-major: y * cols + x
  naturalWidth: number;
  naturalHeight: number;
  aspectRatio: number;
  colorEntropy: number; // 0.8 to 1.25
  totalBars: number; // 16 bars (4 cycles x 4 bars)
  dominantHue: number;
  dominantSemitone: number;
  avgLightness: number;
  p75Lightness: number; // 75th percentile lightness so kick adapts to dark paintings too
  p25Lightness: number; // 25th percentile lightness for bassline sensitivity
  chromaticProfile: Record<ChromaticChannelId, ChromaticBandSummary>;
  drumSignature: DrumSignature;
  blueprint: GlobalOrchestralBlueprint;
  parametricConfig: ParametricMusicalConfig;
  suggestedMappingMode: MappingMode;
  suggestedScale: Exclude<MusicalScale, "auto">;
  suggestedBpm: number;
  electronicMood: string;
}

export interface DrumParts {
  kick?: boolean;
  cassa?: boolean;
  kickAccent?: boolean;
  snare?: boolean;
  rimshot?: boolean;
  sideStick?: boolean;
  hat?: boolean;
  openHat?: boolean;
  pedalHat?: boolean;
  tomHigh?: boolean;
  tomMid?: boolean;
  tomFloor?: boolean;
  crash?: boolean;
  ride?: boolean;
  rideBell?: boolean;
  splash?: boolean;
  cowbell?: boolean;
  tambourine?: boolean;
}

export interface OrchestraStepEvent {
  channel: ChromaticChannelId;
  kind: "strings" | "synth" | "woodwinds" | "keyboards" | "bass" | "percussion";
  note?: string;
  subNote?: string;
  notes?: string[];
  velocity: number;
  durationSec: number;
  cutoff: number;
  resonance: number;
  panOffset: number;
  lightness: number;
  saturation: number;
  pitchedPerc?: boolean;
  synthStyle?: "pad" | "lead" | "pluck";
  drumParts?: DrumParts;
  stab?: boolean;
}

export interface StepEvent {
  step: number;
  colNorm: number;
  colAutoLpf?: number;
  colWaveformBands?: {
    low: number;
    mid: number;
    high: number;
    spread: number;
    mean: number;
  };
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
  orchestra?: OrchestraStepEvent[];
  activePoints: Array<{
    channel: ChannelId;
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
  lydian: [0, 2, 4, 6, 7, 9, 11],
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

export function createDefaultMixState(
  suggestedBpm = 118,
  mappingMode: MappingMode = "spatial-staff",
  chromaticProfile?: Record<ChromaticChannelId, ChromaticBandSummary>
): MixState {
  const gainFromCoverage = (id: ChromaticChannelId, fallback: number): number => {
    if (!chromaticProfile) return fallback;
    const cov = chromaticProfile[id]?.coverage ?? 0;
    if (cov < 0.002) return 0;
    return Number(Math.min(1.15, Math.max(0.18, 0.12 + Math.sqrt(cov) * 1.45)).toFixed(2));
  };

  return {
    bpm: suggestedBpm,
    scale: "auto",
    transpose: 0,
    reverb: 0.35,
    delay: 0.28,
    mappingMode,
    drumMode: "kit",
    sidechainDepth: mappingMode === "electronic-legacy" ? 0.65 : 0.3,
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
      // 6 Orchestra Family Lines (Achromatic Percussions + Electric Bass Shadows + 4 Chromatic Families)
      percussion: {
        id: "percussion",
        label: "Percussioni",
        subtitle: "Bianchi / Grigi / Neri (Batteria + Mallet)",
        color: "#f8fafc",
        gain: Math.min(0.65, Number((gainFromCoverage("percussion", 0.68) * 0.68).toFixed(2))),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 14000,
        instrument: "percussion",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 12,
          lightMin: 0,
          lightMax: 100,
        },
      },
      bass: {
        id: "bass",
        label: "Basso Elettrico",
        subtitle: "Ombre & Colori scuri (L ≤ 34%)",
        color: "#60a5fa",
        gain: gainFromCoverage("bass", 0.84),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2400,
        instrument: "bass",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 8,
          satMax: 100,
          lightMin: 0,
          lightMax: 34,
        },
      },
      strings: {
        id: "strings",
        label: "Chitarre",
        subtitle: "Verdi / Smeraldo (Chitarra elettrica & acustica)",
        color: "#4ade80",
        gain: gainFromCoverage("strings", 0.74),
        pan: 0.16,
        mute: false,
        solo: false,
        filterFreq: 6200,
        instrument: "strings",
        hsl: {
          hueMin: 105,
          hueMax: 172,
          satMin: 8,
          satMax: 100,
          lightMin: 10,
          lightMax: 92,
        },
      },
      synth: {
        id: "synth",
        label: "Sintetizzatori",
        subtitle: "Rossi / Arancioni / Magenta (Pad, Lead, Pluck)",
        color: "#f87171",
        gain: gainFromCoverage("synth", 0.72),
        pan: -0.2,
        mute: false,
        solo: false,
        filterFreq: 5200,
        instrument: "synth",
        hsl: {
          hueMin: 320,
          hueMax: 45,
          satMin: 8,
          satMax: 100,
          lightMin: 10,
          lightMax: 92,
        },
      },
      woodwinds: {
        id: "woodwinds",
        label: "Piano & Organo",
        subtitle: "Ciani / Azzurri / Blu (Piano elettrico & Organo)",
        color: "#38bdf8",
        gain: gainFromCoverage("woodwinds", 0.72),
        pan: -0.12,
        mute: false,
        solo: false,
        filterFreq: 5800,
        instrument: "woodwinds",
        hsl: {
          hueMin: 172,
          hueMax: 320,
          satMin: 6,
          satMax: 100,
          lightMin: 10,
          lightMax: 94,
        },
      },
      keyboards: {
        id: "keyboards",
        label: "Violini",
        subtitle: "Gialli / Ori / Ocre (Violino)",
        color: "#facc15",
        gain: gainFromCoverage("keyboards", 0.72),
        pan: 0.18,
        mute: false,
        solo: false,
        filterFreq: 7600,
        instrument: "keyboards",
        hsl: {
          hueMin: 45,
          hueMax: 105,
          satMin: 8,
          satMax: 100,
          lightMin: 12,
          lightMax: 95,
        },
      },
    },
  };
}

const DEFAULT_HSL_RANGES: Record<ChromaticChannelId, HslRange> = {
  percussion: { hueMin: 0, hueMax: 360, satMin: 0, satMax: 12, lightMin: 0, lightMax: 100 },
  bass: { hueMin: 0, hueMax: 360, satMin: 8, satMax: 100, lightMin: 0, lightMax: 34 },
  strings: { hueMin: 105, hueMax: 172, satMin: 8, satMax: 100, lightMin: 10, lightMax: 92 },
  synth: { hueMin: 320, hueMax: 45, satMin: 8, satMax: 100, lightMin: 10, lightMax: 92 },
  woodwinds: { hueMin: 172, hueMax: 320, satMin: 6, satMax: 100, lightMin: 10, lightMax: 94 },
  keyboards: { hueMin: 45, hueMax: 105, satMin: 8, satMax: 100, lightMin: 12, lightMax: 95 },
};

function hasCustomHsl(id: ChromaticChannelId, range: HslRange): boolean {
  const def = DEFAULT_HSL_RANGES[id];
  return (
    range.hueMin !== def.hueMin ||
    range.hueMax !== def.hueMax ||
    range.satMin !== def.satMin ||
    range.satMax !== def.satMax ||
    range.lightMin !== def.lightMin ||
    range.lightMax !== def.lightMax
  );
}

export function resolveChannelForPixel(px: HslPixel, mix: MixState): ChannelId {
  for (const id of ORCHESTRAL_CHANNEL_ORDER) {
    if (hasCustomHsl(id, mix.channels[id].hsl) && matchesHsl(px, mix.channels[id].hsl)) {
      return id;
    }
  }
  return classifyPixelPigment(px.r, px.g, px.b).channel;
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

  const rows = 96;
  const cols = Math.min(288, Math.max(96, Math.round(144 * aspectRatio)));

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
  const hueLightnessAcc = new Array(12).fill(0);
  const hueCountAcc = new Array(12).fill(0);
  let totalL = 0;
  let totalContrastAcc = 0;
  let blackCount = 0;

  for (let i = 0; i < cols * rows; i++) {
    const idx = i * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    pixels[i] = { h, s, l, r, g, b };
    lightnessList[i] = l;
    totalL += l;
    if (l <= 25) blackCount++;

    if (s > 16 && l > 10 && l < 92) {
      const { semitone } = hueToSemitone(h);
      hueBuckets[semitone] += s;
      hueLightnessAcc[semitone] += l;
      hueCountAcc[semitone]++;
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

  // Aggregate perceptual OKLab pigment profile across all 5 orchestral families
  const chromaticProfile = {} as Record<ChromaticChannelId, ChromaticBandSummary>;
  const bandAcc: Record<
    ChromaticChannelId,
    { weight: number; satAcc: number; peakSat: number; lAcc: number }
  > = {
    percussion: { weight: 0, satAcc: 0, peakSat: 0, lAcc: 0 },
    bass: { weight: 0, satAcc: 0, peakSat: 0, lAcc: 0 },
    strings: { weight: 0, satAcc: 0, peakSat: 0, lAcc: 0 },
    synth: { weight: 0, satAcc: 0, peakSat: 0, lAcc: 0 },
    woodwinds: { weight: 0, satAcc: 0, peakSat: 0, lAcc: 0 },
    keyboards: { weight: 0, satAcc: 0, peakSat: 0, lAcc: 0 },
  };
  for (const px of pixels) {
    const cls = classifyPixelPigment(px.r, px.g, px.b);
    const prim = bandAcc[cls.channel];
    prim.weight += 1;
    prim.satAcc += px.s;
    if (px.s > prim.peakSat) prim.peakSat = px.s;
    prim.lAcc += px.l;

    if (cls.secondaryChannel && cls.secondaryWeight > 0) {
      const sec = bandAcc[cls.secondaryChannel];
      sec.weight += cls.secondaryWeight;
      sec.satAcc += px.s * cls.secondaryWeight;
      sec.lAcc += px.l * cls.secondaryWeight;
    }
  }
  for (const chId of ORCHESTRAL_CHANNEL_ORDER) {
    const acc = bandAcc[chId];
    chromaticProfile[chId] = {
      coverage: acc.weight / Math.max(1, pixels.length),
      avgSaturation: acc.weight > 0 ? acc.satAcc / acc.weight : 0,
      peakSaturation: acc.peakSat,
      avgLightness: acc.weight > 0 ? acc.lAcc / acc.weight : 50,
    };
  }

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

  const rawBars = 40 * ratioFactor * areaFactor * colorEntropy;
  const numCycles = Math.min(14, Math.max(8, Math.round(rawBars / 4)));
  const totalBars = numCycles * 4; // 32 to 56 bars (8..14 cycles x 4-bar A-A-B-A loop)

  const avgSaturation =
    pixels.reduce((acc, p) => acc + p.s, 0) / Math.max(1, pixels.length);
  const edgeDensity = Math.min(1, avgContrast / 35);

  // Color temperature (warm vs cool) — exclude dark/achromatic pixels (L < 15 or S < 15)
  let warmWeight = 0;
  let coolWeight = 0;
  for (const px of pixels) {
    if (px.l >= 15 && px.s >= 15) {
      if (px.h <= 75 || px.h >= 315) warmWeight += px.s;
      else if (px.h >= 150 && px.h <= 290) coolWeight += px.s;
    }
  }
  const warmthRatio =
    warmWeight + coolWeight > 0 ? warmWeight / (warmWeight + coolWeight) : 0.5;

  // Normalize saturation on real-painting range [15..60%] -> 0..1
  const normSat = Math.min(1, Math.max(0, (avgSaturation - 15) / 45));

  let suggestedScale: Exclude<MusicalScale, "auto"> = "major";
  let electronicMood = "Equilibrata & Dinamica";
  if (warmthRatio >= 0.48) {
    suggestedScale = normSat > 0.55 ? "lydian" : "major";
    electronicMood = "Calda & Luminosa";
  } else if (warmthRatio < 0.4) {
    suggestedScale = avgLightness > 42 ? "dorian" : "minor";
    electronicMood = "Fredda & Introspettiva";
  } else if (edgeDensity < 0.12) {
    suggestedScale = "pentatonic";
    electronicMood = "Sospesa & Minimale";
  } else {
    suggestedScale = avgLightness >= 38 ? "major" : "minor";
  }

  // BPM driven by normalized real-painting saturation (15..60%), blackRatio & dominant lightness
  const blackRatio = blackCount / (cols * rows);
  const dominantLightness =
    hueCountAcc[dominantSemitone] > 0
      ? hueLightnessAcc[dominantSemitone] / hueCountAcc[dominantSemitone]
      : avgLightness;
  const speedScore = Math.max(
    0,
    Math.min(
      1,
      normSat * 0.45 +
        (1 - blackRatio) * 0.32 +
        (dominantLightness / 100) * 0.23
    )
  );
  const suggestedBpm = Math.round(78 + speedScore * 48);

  // Choose MappingMode automatically from the painting's chromatic dominance
  const chromaticBands: ChromaticChannelId[] = ["strings", "synth", "woodwinds", "keyboards"];
  const activeChromaticBands = chromaticBands.filter(
    (id) => chromaticProfile[id].coverage > 0.04
  ).length;
  const maxChromaticCov = Math.max(
    ...chromaticBands.map((id) => chromaticProfile[id].coverage)
  );
  const achromaticCov = chromaticProfile.percussion.coverage;

  let suggestedMappingMode: MappingMode = "spatial-staff";
  if (achromaticCov > 0.72 && activeChromaticBands <= 1) {
    suggestedMappingMode = "electronic-legacy";
  } else if (activeChromaticBands <= 2 && maxChromaticCov > 0.12) {
    suggestedMappingMode = "pure-synesthesia";
  } else if (maxChromaticCov > 0.34 && activeChromaticBands >= 3) {
    suggestedMappingMode = "hybrid-arrangement";
  }

  const drumSignature = buildDrumSignature(pixels, cols, rows, aspectRatio);
  const blueprint = buildGlobalHarmonicBlueprint(
    pixels,
    cols,
    rows,
    totalBars,
    dominantSemitone,
    suggestedScale
  );
  const parametricConfig = buildParametricConfig(
    pixels,
    cols,
    rows,
    hueBuckets,
    hueLightnessAcc,
    hueCountAcc,
    dominantSemitone,
    suggestedScale,
    suggestedBpm,
    avgLightness,
    avgSaturation,
    warmthRatio,
    edgeDensity,
    p75Lightness - p25Lightness,
    drumSignature
  );

  console.log("[TSOA ParametricConfig]", {
    scale: parametricConfig.scale,
    bpm: parametricConfig.bpm,
    archetype: parametricConfig.archetype,
    avgSaturation: Number(parametricConfig.avgSaturation.toFixed(1)),
    avgLightness: Number(avgLightness.toFixed(1)),
    warmRatio: Number(parametricConfig.warmthRatio.toFixed(2)),
  });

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
    chromaticProfile,
    drumSignature,
    blueprint,
    parametricConfig,
    suggestedMappingMode,
    suggestedScale,
    suggestedBpm,
    electronicMood,
  };
}

function buildParametricConfig(
  pixels: HslPixel[],
  cols: number,
  rows: number,
  hueBuckets: number[],
  hueLightnessAcc: number[],
  hueCountAcc: number[],
  dominantSemitone: number,
  scale: Exclude<MusicalScale, "auto">,
  bpm: number,
  avgLightness: number,
  avgSaturation: number,
  warmthRatio: number,
  edgeDensity: number,
  lightSpread: number,
  drumSignature: DrumSignature
): ParametricMusicalConfig {
  const normSat = Math.min(1, Math.max(0, (avgSaturation - 15) / 45));
  let archetype: ArrangementArchetype = "crescendo";
  if (edgeDensity < 0.11 && avgSaturation < 20) {
    archetype = "ambient";
  } else if (edgeDensity > 0.3 && normSat > 0.45) {
    archetype = "impact";
  } else if (lightSpread > 40 || drumSignature.asymmetry > 0.32) {
    archetype = "alternating";
  }
  const scaleLen = SCALES[scale].length;

  // 1. Top 4 colors from hueBuckets
  const rankedBins = hueBuckets
    .map((w, semi) => ({
      semi,
      weight: w,
      hue: semi * 30,
      lightness: hueCountAcc[semi] > 0 ? hueLightnessAcc[semi] / hueCountAcc[semi] : avgLightness,
    }))
    .sort((a, b) => b.weight - a.weight);

  const topColors = rankedBins.slice(0, 4).map((b) => ({
    hue: b.hue,
    semitone: b.semi,
    lightness: b.lightness,
  }));
  while (topColors.length < 4) {
    topColors.push({ hue: dominantSemitone * 30, semitone: dominantSemitone, lightness: avgLightness });
  }

  // 2. 4-bar chord progression from angular distance to Color #1 + bright monochrome fallback
  const primaryHue = topColors[0].hue;
  const isMajorFamily = scale === "major" || scale === "lydian";
  const fallbackProgression = isMajorFamily
    ? [0, Math.min(scaleLen - 1, 3), Math.min(scaleLen - 1, 4), 0]
    : [0, Math.min(scaleLen - 1, 5), Math.min(scaleLen - 1, 3), Math.min(scaleLen - 1, 4)];
  const minorDegrees = new Set([1, 2, 5]);
  const fourBarDegrees: number[] = [0];
  for (let i = 1; i < 4; i++) {
    const rawDist = Math.abs(topColors[i].hue - primaryHue);
    const dist = Math.min(rawDist, 360 - rawDist);
    let deg = 0;
    if (dist <= 45) {
      deg = i === 1 ? Math.min(scaleLen - 1, 5) : Math.min(scaleLen - 1, 2);
    } else if (dist <= 110) {
      deg = i === 2 ? Math.min(scaleLen - 1, 3) : Math.min(scaleLen - 1, 1);
    } else {
      deg = Math.min(scaleLen - 1, 4);
    }
    const prev = fourBarDegrees[i - 1];
    if (deg === prev || (isMajorFamily && minorDegrees.has(deg) && minorDegrees.has(prev))) {
      deg = fallbackProgression[i];
      if (deg === prev) {
        deg = (prev + 3) % scaleLen;
      }
    }
    fourBarDegrees.push(deg);
  }

  // 3. 16-step contrast/luminance energy across painting + rhythmThreshold for pauses
  const stepEnergy16: number[] = new Array(16).fill(0);
  for (let s = 0; s < 16; s++) {
    const xStart = Math.floor((s / 16) * cols);
    const xEnd = Math.max(xStart + 1, Math.floor(((s + 1) / 16) * cols));
    let acc = 0;
    let cnt = 0;
    for (let x = xStart; x < xEnd; x++) {
      let prevL = -1;
      for (let y = 0; y < rows; y++) {
        const px = pixels[y * cols + x];
        const c = prevL >= 0 ? Math.abs(px.l - prevL) : 0;
        prevL = px.l;
        acc += (c * 1.6 + px.s * 0.35) / 100;
        cnt++;
      }
    }
    stepEnergy16[s] = Math.min(1, acc / Math.max(1, cnt));
  }
  const avgStepE = stepEnergy16.reduce((a, b) => a + b, 0) / 16;
  // Minimal paintings (low edgeDensity) -> higher threshold -> more pauses & breathing space
  const rhythmThreshold = Math.max(0.06, avgStepE * (1.18 - edgeDensity * 0.45));

  // 4. 1-bar A-A-B-A motif (4 notes) seeded from accent peaks, clamped to stepwise motion (<= 2 degrees)
  const accentSeeds: Array<{ yNorm: number; weight: number }> = [];
  for (let q = 0; q < 4; q++) {
    const x0 = Math.floor((q / 4) * cols);
    const x1 = Math.max(x0 + 1, Math.floor(((q + 1) / 4) * cols));
    let bestY = 0.5;
    let bestW = -1;
    for (let x = x0; x < x1; x++) {
      for (let y = 0; y < rows; y++) {
        const px = pixels[y * cols + x];
        const w = px.s * 0.65 + px.l * 0.35;
        if (w > bestW) {
          bestW = w;
          bestY = y / Math.max(1, rows - 1);
        }
      }
    }
    accentSeeds.push({ yNorm: bestY, weight: bestW });
  }

  const beatStep = drumSignature.meter === "ternary" ? 3 : 4;
  const motifSteps = [0, beatStep - 1, beatStep * 2, Math.min(drumSignature.stepsPerBar - 1, beatStep * 3 - 1)];
  const motifA: Array<{ step: number; degreeOffset: number }> = [];
  let prevDeg = 0;
  for (let i = 0; i < 4; i++) {
    if (i === 0) {
      // Beat 1: chord root
      motifA.push({ step: motifSteps[0], degreeOffset: 0 });
      prevDeg = 0;
    } else if (i === 2) {
      // Beat 3: harmonic gravity onto chord 3rd (2) or 5th (4)
      const rawDeg = accentSeeds[i].yNorm < 0.5 ? 4 : 2;
      const clamped = Math.max(prevDeg - 2, Math.min(prevDeg + 2, rawDeg));
      const chordSnap = Math.abs(clamped - 4) <= Math.abs(clamped - 2) ? 4 : 2;
      motifA.push({ step: motifSteps[i], degreeOffset: chordSnap });
      prevDeg = chordSnap;
    } else {
      const targetDeg = Math.round((1 - accentSeeds[i].yNorm) * (scaleLen - 1));
      const delta = Math.max(-2, Math.min(2, targetDeg - prevDeg));
      const nextDeg = prevDeg + (delta === 0 ? 1 : delta);
      motifA.push({ step: motifSteps[i], degreeOffset: nextDeg });
      prevDeg = nextDeg;
    }
  }

  // Motif B: interval inversion + slight rhythmic shift for bar 3 of A-A-B-A
  const motifB = motifA.map((m, idx) => ({
    step: idx === 1 ? m.step + 1 : m.step,
    degreeOffset: idx === 0 ? 2 : idx === 2 ? 4 : -m.degreeOffset,
  }));

  return {
    archetype,
    scale,
    rootSemitone: dominantSemitone,
    baseOctave: avgLightness < 24 ? 3 : avgLightness > 68 ? 5 : 4,
    baseFilterCutoff: Math.round(1400 + (avgLightness / 100) * 6500),
    bpm,
    warmthRatio,
    avgSaturation,
    edgeDensity,
    rhythmThreshold,
    topColors,
    stepEnergy16,
    zoneWeights: {
      bottom: drumSignature.blackPct,
      center: drumSignature.grayPct,
      top: drumSignature.whitePct,
    },
    fourBarDegrees,
    motifA,
    motifB,
  };
}

function buildGlobalHarmonicBlueprint(
  pixels: HslPixel[],
  cols: number,
  rows: number,
  totalBars: number,
  dominantSemitone: number,
  suggestedScale: Exclude<MusicalScale, "auto">
): GlobalOrchestralBlueprint {
  const barRoots: number[] = [];
  const motifSemis: number[][] = [];
  const sections: Record<"strings" | "synth" | "woodwinds" | "keyboards", SectionBarProfile[]> = {
    strings: [],
    synth: [],
    woodwinds: [],
    keyboards: [],
  };
  const trackedIds: Array<"strings" | "synth" | "woodwinds" | "keyboards"> = [
    "strings",
    "synth",
    "woodwinds",
    "keyboards",
  ];
  const scaleIntervals = SCALES[suggestedScale];

  for (let b = 0; b < totalBars; b++) {
    const xStart = Math.floor((b / totalBars) * cols);
    const xEnd = Math.max(xStart + 1, Math.floor(((b + 1) / totalBars) * cols));
    const sliceW = Math.max(1, xEnd - xStart);
    const cells = sliceW * rows;

    const hueBuckets = new Array(12).fill(0);
    const subYAcc = new Array(8).fill(0);
    const subWAcc = new Array(8).fill(0);
    const acc: Record<
      "strings" | "synth" | "woodwinds" | "keyboards",
      { count: number; yAcc: number; minY: number; maxY: number; satAcc: number; lAcc: number }
    > = {
      strings: { count: 0, yAcc: 0, minY: 1, maxY: 0, satAcc: 0, lAcc: 0 },
      synth: { count: 0, yAcc: 0, minY: 1, maxY: 0, satAcc: 0, lAcc: 0 },
      woodwinds: { count: 0, yAcc: 0, minY: 1, maxY: 0, satAcc: 0, lAcc: 0 },
      keyboards: { count: 0, yAcc: 0, minY: 1, maxY: 0, satAcc: 0, lAcc: 0 },
    };

    for (let x = xStart; x < xEnd; x++) {
      const q = Math.min(7, Math.floor(((x - xStart) / sliceW) * 8));
      for (let y = 0; y < rows; y++) {
        const px = pixels[y * cols + x];
        const yNorm = y / Math.max(1, rows - 1);
        if (px.s > 16) {
          hueBuckets[hueToSemitone(px.h).semitone] += px.s;
          subYAcc[q] += yNorm * px.s;
          subWAcc[q] += px.s;
        }
        const cls = classifyPixelPigment(px.r, px.g, px.b);
        if (cls.channel !== "percussion" && cls.channel !== "bass") {
          const st = acc[cls.channel];
          st.count++;
          st.yAcc += yNorm;
          if (yNorm < st.minY) st.minY = yNorm;
          if (yNorm > st.maxY) st.maxY = yNorm;
          st.satAcc += px.s;
          st.lAcc += px.l;
        }
      }
    }

    let domSemi = dominantSemitone;
    let maxW = -1;
    for (let i = 0; i < 12; i++) {
      if (hueBuckets[i] > maxW) {
        maxW = hueBuckets[i];
        domSemi = i;
      }
    }
    const barRoot =
      b === 0
        ? dominantSemitone
        : quantizeSemitone(domSemi, dominantSemitone, suggestedScale);
    barRoots.push(barRoot);

    // Build an 8-note flowing melodic phrase for this bar from 8 horizontal slices, avoiding flat repeats
    const barMotif: number[] = [];
    for (let q = 0; q < 8; q++) {
      if (q === 0) {
        barMotif.push(barRoot);
      } else {
        const avgY = subWAcc[q] > 0 ? subYAcc[q] / subWAcc[q] : 0.5;
        let degIdx = Math.min(
          scaleIntervals.length - 1,
          Math.max(0, Math.round((1 - avgY) * (scaleIntervals.length - 1)))
        );
        let candidate = (barRoot + scaleIntervals[degIdx]) % 12;
        if (candidate === barMotif[q - 1]) {
          // Step smoothly along the scale so the phrase flows musically
          degIdx = (degIdx + (q % 2 === 0 ? 1 : 2)) % scaleIntervals.length;
          candidate = (barRoot + scaleIntervals[degIdx]) % 12;
        }
        barMotif.push(candidate);
      }
    }
    motifSemis.push(barMotif);

    for (const id of trackedIds) {
      const st = acc[id];
      sections[id].push({
        coverage: st.count / Math.max(1, cells),
        avgY: st.count > 0 ? st.yAcc / st.count : 0.5,
        ySpread: st.count > 0 ? Math.max(0, st.maxY - st.minY) : 0,
        avgSat: st.count > 0 ? st.satAcc / st.count : 0,
        avgLight: st.count > 0 ? st.lAcc / st.count : 50,
      });
    }
  }

  return { barRoots, motifSemis, sections };
}

function buildDrumSignature(
  pixels: HslPixel[],
  cols: number,
  rows: number,
  aspectRatio: number
): DrumSignature {
  const meter: DrumSignature["meter"] =
    aspectRatio < 0.9 ? "ternary" : aspectRatio <= 1.25 ? "binary" : "panoramic";
  const stepsPerBar = meter === "ternary" ? 12 : 16;

  // Global Black / Gray / White percentages across the entire painting (no vertical zones)
  let blackCount = 0;
  let grayCount = 0;
  let whiteCount = 0;
  const totalPixels = Math.max(1, rows * cols);

  // Horizontal asymmetry (left vs right + 4 quarters)
  const quarterDark = [0, 0, 0, 0];
  const quarterBright = [0, 0, 0, 0];
  const quarterCells = [0, 0, 0, 0];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const px = pixels[y * cols + x];
      const q = Math.min(3, Math.floor((x / cols) * 4));
      quarterCells[q]++;
      if (px.l <= 34) quarterDark[q]++;
      if (px.l >= 66) quarterBright[q]++;

      const cls = classifyPixelPigment(px.r, px.g, px.b);
      if (cls.achromaticRole === "black") {
        blackCount++;
      } else if (cls.achromaticRole === "white") {
        whiteCount++;
      } else if (cls.achromaticRole === "gray") {
        grayCount++;
      }
    }
  }

  const blackPct = blackCount / totalPixels;
  const grayPct = grayCount / totalPixels;
  const whitePct = whiteCount / totalPixels;

  const leftDark = (quarterDark[0] + quarterDark[1]) / Math.max(1, quarterCells[0] + quarterCells[1]);
  const rightDark = (quarterDark[2] + quarterDark[3]) / Math.max(1, quarterCells[2] + quarterCells[3]);
  const leftBright = (quarterBright[0] + quarterBright[1]) / Math.max(1, quarterCells[0] + quarterCells[1]);
  const rightBright = (quarterBright[2] + quarterBright[3]) / Math.max(1, quarterCells[2] + quarterCells[3]);
  const asymmetry = Math.min(
    1,
    Math.abs(leftDark - rightDark) * 2.2 + Math.abs(leftBright - rightBright) * 1.8
  );

  const cassaSteps = new Set<number>();
  const snareSteps = new Set<number>();
  const kickSteps = new Set<number>();
  const hatSteps = new Set<number>();

  if (meter === "ternary") {
    // Vertical painting: 12-step ternary pulse (3/4 or 6/8 feel)
    if (blackPct > 0.04) cassaSteps.add(0);
    if (blackPct > 0.14) cassaSteps.add(asymmetry > 0.3 ? 8 : 6);
    if (blackPct > 0.28) cassaSteps.add(asymmetry > 0.25 ? 10 : 9);

    if (grayPct > 0.05) snareSteps.add(6);
    if (grayPct > 0.18) snareSteps.add(asymmetry > 0.3 ? 10 : 3);

    if (whitePct > 0.06) kickSteps.add(asymmetry > 0.28 ? 4 : 3);
    if (whitePct > 0.22) kickSteps.add(9);

    if (whitePct > 0.05) {
      for (const st of [0, 3, 6, 9]) hatSteps.add(st);
      if (whitePct > 0.25) {
        hatSteps.add(2);
        hatSteps.add(8);
      }
    }
  } else if (meter === "binary") {
    // Square painting: 16-step balanced binary pulse
    if (blackPct > 0.04) cassaSteps.add(0);
    if (blackPct > 0.12) cassaSteps.add(8);
    if (blackPct > 0.24) cassaSteps.add(asymmetry > 0.28 ? 10 : 4);
    if (blackPct > 0.38) cassaSteps.add(12);

    if (grayPct > 0.05) {
      snareSteps.add(4);
      snareSteps.add(12);
    }
    if (grayPct > 0.22 && asymmetry > 0.28) {
      snareSteps.add(14);
    }

    if (whitePct > 0.06) kickSteps.add(asymmetry > 0.28 ? 6 : 2);
    if (whitePct > 0.2) kickSteps.add(14);

    if (whitePct > 0.05) {
      for (const st of [0, 4, 8, 12]) hatSteps.add(st);
      if (whitePct > 0.22) {
        for (const st of [2, 6, 10, 14]) hatSteps.add(st);
      }
    }
  } else {
    // Horizontal / Panoramic painting: 16-step flowing forward pulse
    if (blackPct > 0.04) cassaSteps.add(0);
    if (blackPct > 0.1) cassaSteps.add(8);
    if (blackPct > 0.2) cassaSteps.add(asymmetry > 0.25 ? 6 : 4);
    if (blackPct > 0.32) cassaSteps.add(12);
    if (blackPct > 0.44) cassaSteps.add(14);

    if (grayPct > 0.05) {
      snareSteps.add(4);
      snareSteps.add(12);
    }
    if (grayPct > 0.18) snareSteps.add(asymmetry > 0.25 ? 11 : 10);

    if (whitePct > 0.06) kickSteps.add(2);
    if (whitePct > 0.16) kickSteps.add(asymmetry > 0.25 ? 10 : 6);
    if (whitePct > 0.28) kickSteps.add(14);

    if (whitePct > 0.05) {
      for (const st of [0, 2, 4, 6, 8, 10, 12, 14]) hatSteps.add(st);
    }
  }

  return {
    meter,
    stepsPerBar,
    blackPct,
    grayPct,
    whitePct,
    asymmetry,
    cassaSteps,
    snareSteps,
    kickSteps,
    hatSteps,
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
  return compileOrchestralScore(grid, mix);
}

function compileLegacyScore(grid: PixelGrid, mix: MixState): CompiledScore {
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

function pickPitchByMode(
  mode: MappingMode,
  px: HslPixel,
  yNorm: number,
  barRoot: number,
  chordSemis: number[],
  stepOrderIdx: number,
  root: number,
  activeScale: Exclude<MusicalScale, "auto">,
  transpose: number,
  minMidi: number,
  maxMidi: number
): number {
  const span = Math.max(12, maxMidi - minMidi);
  let targetMidi: number;

  if (mode === "pure-synesthesia") {
    const { semitone, octaveBoost } = hueToSemitone(px.h);
    const qSemi = quantizeSemitone((semitone + transpose + 12) % 12, root, activeScale);
    const oct = Math.floor(minMidi / 12) + (px.l > 65 ? 1 : 0) + octaveBoost;
    targetMidi = oct * 12 + qSemi;
  } else if (mode === "hybrid-arrangement") {
    const semi = chordSemis[stepOrderIdx % chordSemis.length];
    const registerShift = px.l > 62 ? 12 : 0;
    targetMidi = Math.floor(minMidi / 12) * 12 + semi + registerShift;
  } else {
    // "spatial-staff": Y position (top = high) + lightness mapped across instrument range
    const heightRatio = Math.min(1, Math.max(0, (1 - yNorm) * 0.72 + (px.l / 100) * 0.28));
    const approxMidi = minMidi + Math.round(heightRatio * span);
    const qSemi = quantizeSemitone(approxMidi % 12, root, activeScale);
    const oct = Math.floor(approxMidi / 12);
    targetMidi = oct * 12 + qSemi;
  }

  while (targetMidi < minMidi) targetMidi += 12;
  while (targetMidi > maxMidi) targetMidi -= 12;
  return targetMidi;
}

interface CycleArrangement {
  drumsMode: "off" | "light" | "halftime" | "full";
  bassMode: "sparse" | "active" | "walking";
  allowChords: boolean;
  leadProtagonist: "none" | "strings" | "synth" | "woodwinds" | "keyboards";
  leadResponder: "none" | "strings" | "synth" | "woodwinds" | "keyboards";
  isBreakdown: boolean;
  nextIsImpact: boolean;
}

interface CycleVisualProfile {
  blackR: number;
  whiteR: number;
  contrastR: number;
  satAvg: number;
  energy: number;
}

function computeCycleVisualProfiles(
  grid: PixelGrid,
  totalCycles: number
): CycleVisualProfile[] {
  const profiles: CycleVisualProfile[] = [];
  for (let c = 0; c < totalCycles; c++) {
    const xStart = Math.floor((c / totalCycles) * grid.cols);
    const xEnd = Math.max(xStart + 1, Math.floor(((c + 1) / totalCycles) * grid.cols));
    let black = 0;
    let white = 0;
    let contrast = 0;
    let satAcc = 0;
    let cells = 0;

    for (let x = xStart; x < xEnd; x++) {
      let prevL = -1;
      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + x];
        cells++;
        satAcc += px.s;
        if (px.l <= 30) black++;
        else if (px.l >= 68) white++;
        if (prevL >= 0 && Math.abs(px.l - prevL) > 16) contrast++;
        prevL = px.l;
      }
    }

    const blackR = black / Math.max(1, cells);
    const whiteR = white / Math.max(1, cells);
    const contrastR = contrast / Math.max(1, cells);
    const satAvg = satAcc / Math.max(1, cells);
    const energy = blackR * 1.1 + whiteR * 1.0 + contrastR * 1.4 + (satAvg / 100) * 0.4;
    profiles.push({ blackR, whiteR, contrastR, satAvg, energy });
  }
  return profiles;
}

function getCycleArrangement(
  archetype: ArrangementArchetype,
  cycle: number,
  cur: CycleVisualProfile,
  next: CycleVisualProfile | undefined,
  avgEnergy: number
): CycleArrangement {
  const protagonists: Array<"keyboards" | "woodwinds" | "strings" | "synth"> = [
    "keyboards",
    "woodwinds",
    "strings",
    "synth",
  ];
  const primary = protagonists[cycle % protagonists.length];
  const responder = protagonists[(cycle + 1) % protagonists.length];

  const relEnergy = cur.energy / Math.max(0.05, avgEnergy);
  const nextRelEnergy = next ? next.energy / Math.max(0.05, avgEnergy) : relEnergy;
  const nextIsImpact = nextRelEnergy > relEnergy * 1.22;

  if (archetype === "ambient") {
    const hasPulse = relEnergy >= 1.08 || cur.contrastR > 0.22;
    return {
      drumsMode: hasPulse ? "light" : "off",
      bassMode: cur.blackR > 0.26 ? "walking" : "sparse",
      allowChords: true,
      leadProtagonist: primary,
      leadResponder: relEnergy >= 0.85 ? responder : "none",
      isBreakdown: !hasPulse,
      nextIsImpact,
    };
  }

  let drumsMode: CycleArrangement["drumsMode"] = "full";
  if (cur.blackR > 0.3 && cur.whiteR < 0.06) {
    drumsMode = "halftime";
  } else if (relEnergy < 0.82) {
    drumsMode = "light";
  } else if (archetype === "crescendo" && cycle === 0 && relEnergy < 1.05) {
    drumsMode = "light";
  } else if (archetype === "alternating" && relEnergy < 0.98 && cycle % 2 === 1) {
    drumsMode = "light";
  }

  const bassMode: CycleArrangement["bassMode"] =
    drumsMode === "halftime"
      ? "walking"
      : drumsMode === "light"
      ? "sparse"
      : "active";

  return {
    drumsMode,
    bassMode,
    allowChords: relEnergy >= 0.72 || cur.satAvg > 20,
    leadProtagonist: primary,
    leadResponder: drumsMode === "light" && relEnergy < 0.8 ? "none" : responder,
    isBreakdown: drumsMode === "light",
    nextIsImpact,
  };
}

function compileOrchestralScore(grid: PixelGrid, mix: MixState): CompiledScore {
  const activeScale: Exclude<MusicalScale, "auto"> =
    mix.scale === "auto" ? grid.suggestedScale : mix.scale;
  const root = ((grid.dominantSemitone + mix.transpose) % 12 + 12) % 12;
  const scaleIntervals = SCALES[activeScale];
  const cfg = grid.parametricConfig;

  const drumSig = grid.drumSignature;
  const stepsPerBar = drumSig.stepsPerBar;
  const beatStep = drumSig.meter === "ternary" ? 3 : 4;
  const halfBar = Math.floor(stepsPerBar / 2);
  const totalBars = grid.totalBars;
  const totalCycles = Math.max(4, Math.floor(totalBars / 4));
  const cycleProfiles = computeCycleVisualProfiles(grid, totalCycles);
  const avgCycleEnergy =
    cycleProfiles.reduce((acc, p) => acc + p.energy, 0) / Math.max(1, cycleProfiles.length);
  const totalSteps = totalBars * stepsPerBar;
  const stepDurationSec = 60 / mix.bpm / 4;
  const waveformCols = computeWaveformColumnStats(grid.pixels, grid.cols, grid.rows);
  const steps: StepEvent[] = [];

  const degreeToSemi = (degOffset: number): number => {
    const len = scaleIntervals.length;
    const norm = ((degOffset % len) + len) % len;
    return scaleIntervals[norm];
  };

  for (let b = 0; b < totalBars; b++) {
    const b4 = b % 4;
    const cycle = Math.floor(b / 4);
    const curProf = cycleProfiles[cycle] ?? cycleProfiles[0];
    const nextProf = cycleProfiles[cycle + 1];
    const isHighContrastSlice = curProf.energy > avgCycleEnergy * 1.15;
    const isFinalBar = b === totalBars - 1;
    const arr = getCycleArrangement(cfg.archetype, cycle, curProf, nextProf, avgCycleEnergy);
    const xStart = Math.floor((b / totalBars) * grid.cols);
    const xEnd = Math.max(xStart + 1, Math.floor(((b + 1) / totalBars) * grid.cols));
    const sliceWidth = Math.max(1, xEnd - xStart);

    // 1. Harmony from Top 4 colors 4-bar progression
    const chordDeg = cfg.fourBarDegrees[b4] ?? 0;
    const localBarRoot = grid.blueprint.barRoots[b] ?? root;
    const barRoot =
      isHighContrastSlice && b4 === 0
        ? (localBarRoot + mix.transpose + 12) % 12
        : (root + degreeToSemi(chordDeg)) % 12;
    const thirdSemi = (barRoot + degreeToSemi(2)) % 12;
    const fifthSemi = (barRoot + degreeToSemi(4)) % 12;
    const seventhSemi = (barRoot + degreeToSemi(6)) % 12;

    // 2. Motif A-A-B-A for this bar
    const baseMotif = b4 === 2 ? cfg.motifB : cfg.motifA;
    const activeMotif = isHighContrastSlice
      ? baseMotif.map((m, idx) => ({
          step: m.step,
          degreeOffset: idx === 0 ? 0 : -m.degreeOffset + (cycle % 2 === 0 ? 1 : 0),
        }))
      : baseMotif;
    const motifMap = new Map<number, number>();
    for (const m of activeMotif) {
      motifMap.set(Math.min(stepsPerBar - 1, Math.max(0, m.step)), m.degreeOffset);
    }

    // Local bar Black / Gray / White ratios (perceptual OKLab achromatic pixels only)
    let barWhite = 0;
    let barBlack = 0;
    let barGray = 0;
    let barCells = 0;
    const useCustomPerc = hasCustomHsl("percussion", mix.channels.percussion.hsl);
    for (let x = xStart; x < xEnd; x++) {
      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + x];
        barCells++;
        if (useCustomPerc) {
          if (matchesHsl(px, mix.channels.percussion.hsl)) {
            if (px.l >= 72) barWhite++;
            else if (px.l <= 24) barBlack++;
            else barGray++;
          }
        } else {
          const cls = classifyPixelPigment(px.r, px.g, px.b);
          if (cls.achromaticRole === "white") barWhite++;
          else if (cls.achromaticRole === "black") barBlack++;
          else if (cls.achromaticRole === "gray") barGray++;
        }
      }
    }
    const barWhiteR = barWhite / Math.max(1, barCells);
    const barBlackR = barBlack / Math.max(1, barCells);
    const barGrayR = barGray / Math.max(1, barCells);
    // Gate on real local presence so drums don't fire where there's no black/gray/white,
    // while using global percentages to scale density when present.
    const effBlack = barBlackR >= 0.03 ? barBlackR * 0.7 + drumSig.blackPct * 0.3 : 0;
    const effGray = barGrayR >= 0.03 ? barGrayR * 0.7 + drumSig.grayPct * 0.3 : 0;
    const effWhite = barWhiteR >= 0.03 ? barWhiteR * 0.7 + drumSig.whitePct * 0.3 : 0;
    const barDrumTotal = effBlack + effGray + effWhite;

    const isTurnaround = b4 === 3;
    let lastLeadDegree = chordDeg;

    for (let s = 0; s < stepsPerBar; s++) {
      const globalStep = b * stepsPerBar + s;
      const colNorm = (globalStep + 0.5) / totalSteps;
      const activePoints: StepEvent["activePoints"] = [];
      const orchestra: OrchestraStepEvent[] = [];

      const colX = Math.min(grid.cols - 1, xStart + Math.floor((s / stepsPerBar) * sliceWidth));
      const wf = waveformCols[colX] ?? {
        meanIre: 0.5,
        lowIreEnergy: 0.2,
        midIreEnergy: 0.5,
        highIreEnergy: 0.2,
        ireSpread: 0.4,
        transient: 0,
      };
      const bandSamples: Record<
        ChromaticChannelId,
        Array<{ px: HslPixel; yNorm: number; color: string; contrast: number }>
      > = {
        percussion: [],
        bass: [],
        strings: [],
        synth: [],
        woodwinds: [],
        keyboards: [],
      };

      let colLAcc = 0;
      let prevL = -1;
      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + colX];
        const yNorm = y / (grid.rows - 1);
        const color = `rgb(${px.r},${px.g},${px.b})`;
        const contrast = prevL >= 0 ? Math.abs(px.l - prevL) : 0;
        prevL = px.l;
        colLAcc += px.l;

        const cls = classifyPixelPigment(px.r, px.g, px.b);
        let matchedCustom = false;
        for (const id of ORCHESTRAL_CHANNEL_ORDER) {
          if (hasCustomHsl(id, mix.channels[id].hsl) && matchesHsl(px, mix.channels[id].hsl)) {
            bandSamples[id].push({ px, yNorm, color, contrast });
            matchedCustom = true;
          }
        }
        if (!matchedCustom) {
          if (!hasCustomHsl(cls.channel, mix.channels[cls.channel].hsl)) {
            bandSamples[cls.channel].push({ px, yNorm, color, contrast });
          }
          if (
            cls.secondaryChannel &&
            cls.secondaryWeight >= 0.18 &&
            !hasCustomHsl(cls.secondaryChannel, mix.channels[cls.secondaryChannel].hsl)
          ) {
            bandSamples[cls.secondaryChannel].push({ px, yNorm, color, contrast });
          }
        }
      }

      const colAvgLightness = colLAcc / grid.rows;
      let colAutoLpf = Math.round(
        Math.max(
          1100,
          Math.min(
            11000,
            cfg.baseFilterCutoff * 0.45 +
              Math.pow(Math.min(1, Math.max(0, colAvgLightness / 100)), 1.2) * 6800
          )
        )
      );

      if (isTurnaround && arr.nextIsImpact && s >= halfBar) {
        const ramp = (s - halfBar) / Math.max(1, stepsPerBar - halfBar);
        colAutoLpf = Math.round(colAutoLpf + ramp * (8800 - colAutoLpf));
      } else if (isFinalBar) {
        const outroProgress = s / stepsPerBar;
        colAutoLpf = Math.round(Math.max(480, colAutoLpf * (1 - outroProgress * 0.6)));
      }

      const pickRepresentative = (
        items: Array<{ px: HslPixel; yNorm: number; color: string; contrast: number }>
      ) => {
        if (items.length === 0) return null;
        const offset = (s * 5 + b * 3) % items.length;
        let best = items[offset];
        let bestScore = -1;
        for (let i = 0; i < items.length; i++) {
          const item = items[(offset + i) % items.length];
          const sc = item.px.s + item.contrast * 1.4;
          if (sc > bestScore) {
            bestScore = sc;
            best = item;
          }
        }
        return best;
      };

      const s16 = Math.min(15, Math.floor((s / stepsPerBar) * 16));
      const stepEnergy = cfg.stepEnergy16[s16] ?? 0.2;
      const isActiveGridStep = stepEnergy >= cfg.rhythmThreshold || s === 0 || s === halfBar;
      const isStrongBeat = s === 0 || s === halfBar;
      const isOnBeat = s % beatStep === 0;
      const isOffBeat = s % beatStep === 2;
      const velAccent = isStrongBeat ? 1.0 : isOnBeat ? 0.88 : 0.72;

      const motifOffset = motifMap.get(s);
      let motifSemi = barRoot;
      if (isStrongBeat) {
        motifSemi = s === 0 ? barRoot : thirdSemi;
        lastLeadDegree = chordDeg + (s === 0 ? 0 : 2);
      } else if (motifOffset !== undefined) {
        const targetDeg = chordDeg + motifOffset;
        const clampedDeg = Math.max(lastLeadDegree - 2, Math.min(lastLeadDegree + 2, targetDeg));
        lastLeadDegree = clampedDeg;
        motifSemi = (root + degreeToSemi(clampedDeg)) % 12;
      } else {
        motifSemi = (root + degreeToSemi(lastLeadDegree)) % 12;
      }

      const bridgeOctShift = isHighContrastSlice ? 1 : 0;
      const isDropOutWindow = isTurnaround && arr.nextIsImpact && s >= stepsPerBar - 2;
      const isLaunchFillStep = isTurnaround && !isDropOutWindow && s >= stepsPerBar - 4;
      const isOutroDrop = isFinalBar && s > halfBar;

      // 1. PERCUSSION — OKLab chooses sound type (black/gray/white); Waveform IRE bands decide WHERE, WHEN, and HOW MUCH
      const percPool = bandSamples.percussion;
      const percSample = pickRepresentative(percPool);
      const hasWaveformTransient = wf.transient >= 0.14;
      const wfDrumEnergy = Math.min(
        1,
        wf.lowIreEnergy * 0.45 +
          wf.midIreEnergy * 0.25 +
          wf.highIreEnergy * 0.5 +
          wf.ireSpread * 0.35 +
          wf.transient * 0.45
      );
      const hasEnoughDrumMass = (barDrumTotal >= 0.05 || hasWaveformTransient) && percPool.length > 0;
      const unleashDrums = barWhiteR + barGrayR >= 0.16 || wf.highIreEnergy >= 0.32 || wf.ireSpread >= 0.62;
      if (hasEnoughDrumMass && (arr.drumsMode !== "off" || unleashDrums) && !isDropOutWindow && !isOutroDrop) {
        const effectiveMode = unleashDrums ? "full" : arr.drumsMode;
        const isLight = effectiveMode === "light";
        const isHalftime = effectiveMode === "halftime";

        // Cassa (Black + Waveform 0..25 IRE), Snare/Toms (Gray + Waveform 25..70 IRE), Kick/Hats/Cymbals (White + Waveform 70..100 IRE)
        const cassa =
          (effBlack >= 0.04 || wf.lowIreEnergy >= 0.24) &&
          (isLight || isHalftime
            ? s === 0 || ((effBlack > 0.15 || wf.lowIreEnergy > 0.36) && s === halfBar)
            : s === 0 || s === halfBar || drumSig.cassaSteps.has(s) || (hasWaveformTransient && isOnBeat));

        const kick =
          (effWhite >= 0.04 || wf.highIreEnergy >= 0.22) &&
          !isLight &&
          (drumSig.kickSteps.has(s) || (unleashDrums && s % beatStep === 2));

        const isBackbeat = s === beatStep || s === beatStep * 3;
        const snare =
          (effGray >= 0.04 || wf.midIreEnergy >= 0.26) &&
          (isLight || isHalftime
            ? s === halfBar
            : isBackbeat || drumSig.snareSteps.has(s) || (isLaunchFillStep && s === stepsPerBar - 2));

        const rimshot =
          effGray >= 0.1 &&
          !isLight &&
          ((isOffBeat && wf.ireSpread > 0.45) || (hasWaveformTransient && isOffBeat));
        const sideStick = effGray >= 0.05 && isLight && isBackbeat;

        const tomHigh = effGray >= 0.06 && isLaunchFillStep && s === stepsPerBar - 4;
        const tomMid = effGray >= 0.06 && isLaunchFillStep && s === stepsPerBar - 3;
        const tomFloor = (effBlack >= 0.08 || wf.lowIreEnergy >= 0.32) && isLaunchFillStep && s === stepsPerBar - 1;

        const hat =
          (effWhite >= 0.03 || wf.highIreEnergy >= 0.16) &&
          !isLaunchFillStep &&
          (drumSig.hatSteps.has(s) || (s % 2 === 0 && (isActiveGridStep || wf.highIreEnergy >= 0.25)));
        const openHat =
          (effWhite >= 0.14 || wf.highIreEnergy >= 0.36) &&
          !isLight &&
          (s === stepsPerBar - 2 || (hasWaveformTransient && s % beatStep === 2));
        const pedalHat = effWhite >= 0.08 && isLight && (s === beatStep || s === beatStep * 3);

        const crash = (effWhite >= 0.1 || wf.highIreEnergy >= 0.3) && ((b4 === 0 && s === 0) || wf.transient >= 0.26) && !isLight;
        const ride = effWhite >= 0.12 && isHalftime && s % beatStep === 0;
        const rideBell = effWhite >= 0.22 && !isLight && s === halfBar && isHighContrastSlice;
        const splash = (effWhite >= 0.18 || wf.highIreEnergy >= 0.42) && isTurnaround && s === 0;
        const cowbell = effGray >= 0.18 && !isLight && s === halfBar + 2 && wf.ireSpread > 0.48;
        const tambourine =
          (effWhite >= 0.06 || wf.highIreEnergy >= 0.26) &&
          effectiveMode === "full" &&
          s % 2 === 1 &&
          (stepEnergy >= cfg.rhythmThreshold || wf.ireSpread > 0.5);

        const drumParts: DrumParts = {
          cassa,
          kick,
          kickAccent: isStrongBeat || hasWaveformTransient,
          snare,
          rimshot,
          sideStick,
          tomHigh,
          tomMid,
          tomFloor,
          hat,
          openHat,
          pedalHat,
          crash,
          ride,
          rideBell,
          splash,
          cowbell,
          tambourine,
        };

        const hasDrumHit = Object.values(drumParts).some(Boolean);
        if (hasDrumHit) {
          const localEnergy = Math.min(1, Math.max(barDrumTotal * 1.4, wfDrumEnergy));
          const vel = Math.min(1, (0.46 + localEnergy * 0.52) * velAccent);
          orchestra.push({
            channel: "percussion",
            kind: "percussion",
            note: midiToNote(36 + barRoot),
            velocity: vel,
            durationSec: stepDurationSec,
            cutoff: colAutoLpf,
            resonance: 1,
            panOffset: 0,
            lightness: colAvgLightness,
            saturation: 5,
            drumParts,
          });
          if (percSample && (cassa || kick || snare || tomHigh || tomMid || tomFloor || crash)) {
            activePoints.push({
              channel: "percussion",
              label: mix.channels.percussion.label,
              yNorm: percSample.yNorm,
              color: mix.channels.percussion.color,
              intensity: vel,
            });
          }
        }
      }

      // Pitched Percussion (Xylophone, Marimba, Vibraphone, Glockenspiel, Music Box, Tongue Drum, Timpani)
      const percCov = percPool.length / grid.rows;
      if (!isOutroDrop && percSample && percCov > 0.08 && (s === 0 || (motifMap.has(s) && isActiveGridStep))) {
        const regOct = percSample.px.l < 32 ? 2 : percSample.px.l > 68 ? 5 : 4;
        const pitchedMidi = Math.min(88, Math.max(36, regOct * 12 + motifSemi));
        orchestra.push({
          channel: "percussion",
          kind: "percussion",
          note: midiToNote(pitchedMidi),
          velocity: Math.min(0.66, 0.26 + percCov * 0.45) * velAccent,
          durationSec: stepDurationSec * (percSample.px.l < 32 ? 4.0 : 2.2),
          cutoff: colAutoLpf,
          resonance: 1.2,
          panOffset: (percSample.yNorm - 0.5) * 0.35,
          lightness: percSample.px.l,
          saturation: percSample.px.s,
          pitchedPerc: true,
        });
      }

      // 1b. BASSO ELETTRICO — Ombre & Colori scuri (sparse / active / walking)
      const minChromaticCov = cfg.avgSaturation < 16 ? 0.05 : 0.02;
      const bassPool = bandSamples.bass;
      const bassSample = pickRepresentative(bassPool);
      const bassCov = bassPool.length / grid.rows;
      const bassTrigger =
        !isDropOutWindow &&
        !isOutroDrop &&
        bassCov >= minChromaticCov &&
        bassSample &&
        (arr.bassMode === "sparse"
          ? s === 0
          : arr.bassMode === "walking"
          ? isOnBeat || (isLaunchFillStep && s % 2 === 0)
          : s === 0 ||
            (isActiveGridStep && (drumSig.cassaSteps.has(s) || isStrongBeat)) ||
            (isLaunchFillStep && s === stepsPerBar - 4));
      if (bassTrigger && bassSample) {
        const walkSemis = [barRoot, thirdSemi, fifthSemi, motifSemi];
        const bassSemi =
          arr.bassMode === "walking"
            ? walkSemis[Math.floor(s / beatStep) % walkSemis.length]
            : isStrongBeat
            ? barRoot
            : motifSemi;
        const bassMidi = Math.min(48, Math.max(28, 36 + bassSemi));
        const bassDur =
          arr.bassMode === "sparse"
            ? stepDurationSec * stepsPerBar * 0.92
            : stepDurationSec * beatStep * 1.08;
        const vel = Math.min(
          0.95,
          (0.36 + wf.lowIreEnergy * 0.55 + wf.ireSpread * 0.2 + bassCov * 0.15) * velAccent
        );
        orchestra.push({
          channel: "bass",
          kind: "bass",
          note: midiToNote(bassMidi),
          velocity: vel,
          durationSec: bassDur,
          cutoff: Math.min(2400, Math.max(260, Math.round(colAutoLpf * 0.45))),
          resonance: 2.0,
          panOffset: 0,
          lightness: bassSample.px.l,
          saturation: bassSample.px.s,
        });
        activePoints.push({
          channel: "bass",
          label: mix.channels.bass.label,
          yNorm: bassSample.yNorm,
          color: mix.channels.bass.color,
          intensity: vel,
        });
      }

      // Melodic Relay (Call & Response) across the 4 chromatic orchestra families
      const activeLeadNow = b4 === 2 ? arr.leadResponder : arr.leadProtagonist;

      // 2. STRINGS (Archi: Violin, Viola, Cello, Contrabass, Harp, Mandolin, Banjo, Electric Guitar)
      // 2. STRINGS (Archi / Chitarre)
      const strSample = pickRepresentative(bandSamples.strings);
      const strProfile = grid.blueprint.sections.strings[b];
      const strCov = Math.max(bandSamples.strings.length / grid.rows, strProfile?.coverage ?? 0);
      const strIsLead = activeLeadNow === "strings";
      const strTrigger =
        strCov > minChromaticCov &&
        strSample &&
        (strIsLead
          ? s === 0 || (motifMap.has(s) && isActiveGridStep) || (isStrongBeat && isActiveGridStep)
          : s === 0 || (isStrongBeat && isActiveGridStep && !arr.isBreakdown));
      if (strTrigger && strSample) {
        const avgL = strProfile?.avgLight ?? strSample.px.l;
        const regBase = (avgL < 32 ? 2 : avgL > 56 ? cfg.baseOctave + 1 : cfg.baseOctave) * 12;
        const melodyMidi = Math.min(84, Math.max(36, regBase + motifSemi));
        const isDyad = s === 0 && (strProfile?.ySpread ?? 0) > 0.3;
        const notes = isDyad
          ? [midiToNote(melodyMidi), midiToNote(Math.min(84, regBase + fifthSemi))]
          : undefined;
        const durSteps = isStrongBeat ? halfBar * 1.45 : beatStep * 1.65;
        const vel =
          Math.min(
            0.9,
            (strIsLead ? 0.34 : 0.26) +
              wf.midIreEnergy * 0.42 +
              wf.ireSpread * 0.18 +
              (strSample.px.s / 100) * 0.14
          ) * velAccent;
        orchestra.push({
          channel: "strings",
          kind: "strings",
          note: midiToNote(melodyMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * durSteps,
          cutoff: colAutoLpf,
          resonance: 1.4,
          panOffset: (strSample.yNorm - 0.5) * 0.45,
          lightness: strSample.px.l,
          saturation: strSample.px.s,
        });
        activePoints.push({
          channel: "strings",
          label: mix.channels.strings.label,
          yNorm: strSample.yNorm,
          color: mix.channels.strings.color,
          intensity: vel,
        });
      }

      // 3. SYNTHETIZERS (Rossi/Arancioni: Synth Pad, Lead, Pluck) + Ottoni su alcune tonalità di Viola/Magenta
      const synthSample = pickRepresentative(bandSamples.synth);
      const synthProfile = grid.blueprint.sections.synth[b];
      const synthCov = Math.max(bandSamples.synth.length / grid.rows, synthProfile?.coverage ?? 0);
      const synthIsLead = activeLeadNow === "synth";
      const synthTrigger =
        arr.allowChords &&
        !isOutroDrop &&
        synthCov > minChromaticCov &&
        synthSample &&
        (synthIsLead
          ? s === 0 || (motifMap.has(s) && isActiveGridStep) || (isOffBeat && isActiveGridStep)
          : s === 0 || (s === halfBar && isActiveGridStep));
      if (synthTrigger && synthSample) {
        const avgL = synthProfile?.avgLight ?? synthSample.px.l;
        const regBase = (avgL < 34 ? 2 : avgL > 58 ? 4 : 3) * 12;
        const synthMidi = Math.min(80, Math.max(36, regBase + (isStrongBeat ? barRoot : motifSemi)));
        const isChord = (s === 0 || s === halfBar) && ((synthProfile?.ySpread ?? 0) > 0.22 || synthCov > 0.14);
        const notes = isChord
          ? [
              midiToNote(regBase + barRoot),
              midiToNote(regBase + thirdSemi + (thirdSemi < barRoot ? 12 : 0)),
              midiToNote(regBase + 12 + fifthSemi),
            ]
          : undefined;
        const synthStyle: "pad" | "lead" | "pluck" =
          synthSample.px.l > 62 ? "pluck" : synthSample.px.s > 58 && !isChord ? "lead" : "pad";
        const vel =
          Math.min(
            0.9,
            (synthIsLead ? 0.34 : 0.26) +
              wf.midIreEnergy * 0.28 +
              wf.highIreEnergy * 0.28 +
              wf.transient * 0.2 +
              (synthSample.px.s / 100) * 0.12
          ) * velAccent;
        orchestra.push({
          channel: "synth",
          kind: "synth",
          note: midiToNote(synthMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * (isChord ? Math.max(6.2, halfBar * 1.35) : beatStep * 1.65),
          cutoff: colAutoLpf,
          resonance: 1.8,
          panOffset: (synthSample.yNorm - 0.5) * 0.45,
          lightness: synthSample.px.l,
          saturation: synthSample.px.s,
          synthStyle,
        });
        activePoints.push({
          channel: "synth",
          label: mix.channels.synth.label,
          yNorm: synthSample.yNorm,
          color: mix.channels.synth.color,
          intensity: vel,
        });
      }

      // 4. WOODWINDS (Legni: Flauti, Oboe, Clarinetto, Sax, Fagotto) — Ottoni solo su tonalità Viola/Magenta (285..320°)
      const windSample = pickRepresentative(bandSamples.woodwinds);
      const windProfile = grid.blueprint.sections.woodwinds[b];
      const windCov = Math.max(bandSamples.woodwinds.length / grid.rows, windProfile?.coverage ?? 0);
      const windIsLead = activeLeadNow === "woodwinds";
      const windTrigger =
        !isOutroDrop &&
        windCov > minChromaticCov &&
        windSample &&
        (windIsLead
          ? s === 0 || (motifMap.has(s) && isActiveGridStep) || ((s === halfBar || drumSig.snareSteps.has(s)) && isActiveGridStep)
          : activeLeadNow !== "none" && s === halfBar && isActiveGridStep);
      if (windTrigger && windSample) {
        const avgL = windProfile?.avgLight ?? windSample.px.l;
        const regOct = avgL < 30 ? 3 : Math.min(6, cfg.baseOctave + (avgL > 60 ? 2 : 1));
        const melodyMidi = Math.min(86, Math.max(40, regOct * 12 + motifSemi));
        const octBase = Math.floor(melodyMidi / 12) * 12;
        const isDyad = s === 0 && windCov > 0.14;
        const notes = isDyad
          ? [midiToNote(melodyMidi), midiToNote(Math.min(86, octBase + fifthSemi))]
          : undefined;
        const vel =
          Math.min(
            0.88,
            (windIsLead ? 0.34 : 0.24) +
              wf.midIreEnergy * 0.36 +
              wf.meanIre * 0.24 +
              (windSample.px.s / 100) * 0.14
          ) * velAccent;
        orchestra.push({
          channel: "woodwinds",
          kind: "woodwinds",
          note: midiToNote(melodyMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * beatStep * 1.75,
          cutoff: colAutoLpf,
          resonance: 1.6,
          panOffset: (windSample.yNorm - 0.5) * 0.45,
          lightness: windSample.px.l,
          saturation: windSample.px.s,
        });
        activePoints.push({
          channel: "woodwinds",
          label: mix.channels.woodwinds.label,
          yNorm: windSample.yNorm,
          color: mix.channels.woodwinds.color,
          intensity: vel,
        });
      }

      // 5. KEYBOARDS & FREE-REED (Tastiere & Ance: Harpsichord, Celesta, Electric Piano, Organ, Harmonium, Harmonica, Melodica)
      const keySample = pickRepresentative(bandSamples.keyboards);
      const keyProfile = grid.blueprint.sections.keyboards[b];
      const keyCov = Math.max(bandSamples.keyboards.length / grid.rows, keyProfile?.coverage ?? 0);
      const keyIsLead = activeLeadNow === "keyboards";
      const keyTrigger =
        !isOutroDrop &&
        keyCov > minChromaticCov &&
        keySample &&
        (keyIsLead
          ? s === 0 || (motifMap.has(s) && isActiveGridStep) || (isOnBeat && stepEnergy >= cfg.rhythmThreshold) || isLaunchFillStep
          : activeLeadNow !== "none" && s === 0);
      if (keyTrigger && keySample) {
        const regOct = Math.min(6, cfg.baseOctave + 1 + bridgeOctShift);
        const pickupSemi = isLaunchFillStep
          ? [barRoot, thirdSemi, fifthSemi, barRoot][s - (stepsPerBar - 4)] ?? motifSemi
          : motifSemi;
        const baseMidi = Math.min(86, Math.max(52, regOct * 12 + pickupSemi));
        const octBase = Math.floor(baseMidi / 12) * 12;
        const isChord = s === 0 && ((keyProfile?.ySpread ?? 0) > 0.22 || keyCov > 0.12);
        const notes = isChord
          ? [
              midiToNote(octBase + barRoot),
              midiToNote(octBase + thirdSemi),
              midiToNote(octBase + seventhSemi),
              midiToNote(baseMidi),
            ]
          : undefined;
        const vel =
          Math.min(
            0.9,
            (keyIsLead ? 0.34 : 0.24) +
              wf.highIreEnergy * 0.48 +
              wf.meanIre * 0.2 +
              (keySample.px.s / 100) * 0.14
          ) * velAccent;
        orchestra.push({
          channel: "keyboards",
          kind: "keyboards",
          note: midiToNote(baseMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * (isChord ? beatStep * 1.85 : beatStep * 1.6),
          cutoff: colAutoLpf,
          resonance: 1.8 + (keySample.px.s / 100) * 2.0,
          panOffset: (keySample.yNorm - 0.5) * 0.5,
          lightness: keySample.px.l,
          saturation: keySample.px.s,
        });
        activePoints.push({
          channel: "keyboards",
          label: mix.channels.keyboards.label,
          yNorm: keySample.yNorm,
          color: mix.channels.keyboards.color,
          intensity: vel,
        });
      }

      steps.push({
        step: globalStep,
        colNorm,
        colAutoLpf,
        colWaveformBands: {
          low: wf.lowIreEnergy,
          mid: wf.midIreEnergy,
          high: wf.highIreEnergy,
          spread: wf.ireSpread,
          mean: wf.meanIre,
        },
        orchestra,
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
  };
}
