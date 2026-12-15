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

export const LEGACY_CHANNEL_ORDER: LegacyChannelId[] = [
  "melody",
  "harmony",
  "strings",
  "rhythm",
  "ambient",
];

export const ORCHESTRAL_CHANNEL_ORDER: ChromaticChannelId[] = [
  "drums",
  "cyan",
  "green",
  "red",
  "blue",
  "yellow",
  "violet",
  "neutral",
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
  bottomWeight: number;
  centerWeight: number;
  topAirWeight: number;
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
  sections: Record<"green" | "red" | "yellow", SectionBarProfile[]>;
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

export interface OrchestraStepEvent {
  channel: ChromaticChannelId;
  kind:
    | "drums"
    | "winds"
    | "orchestral_strings"
    | "guitar"
    | "bass"
    | "keys"
    | "choir_pad"
    | "pad";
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
  kick?: boolean;
  cassa?: boolean;
  kickAccent?: boolean;
  snare?: boolean;
  tom?: boolean;
  clap?: boolean;
  hat?: boolean;
  openHat?: boolean;
  shaker?: boolean;
  stab?: boolean;
}

export interface StepEvent {
  step: number;
  colNorm: number;
  colAutoLpf?: number;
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
      // 7 Chromatic & Achromatic Orchestral Families
      drums: {
        id: "drums",
        label: "Batteria",
        subtitle: "Bianchi / Grigi / Neri",
        color: "#f8fafc",
        gain: gainFromCoverage("drums", 0.92),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 14000,
        instrument: "drums",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 24,
          lightMin: 0,
          lightMax: 100,
        },
      },
      cyan: {
        id: "cyan",
        label: "Fiati",
        subtitle: "Azzurri (Legni/Ottoni)",
        color: "#22d3ee",
        gain: gainFromCoverage("cyan", 0.7),
        pan: -0.18,
        mute: false,
        solo: false,
        filterFreq: 5400,
        instrument: "winds",
        hsl: {
          hueMin: 165,
          hueMax: 210,
          satMin: 15,
          satMax: 100,
          lightMin: 15,
          lightMax: 94,
        },
      },
      green: {
        id: "green",
        label: "Archi",
        subtitle: "Verdi (Violini/Celli)",
        color: "#4ade80",
        gain: gainFromCoverage("green", 0.7),
        pan: 0.16,
        mute: false,
        solo: false,
        filterFreq: 5800,
        instrument: "orchestral_strings",
        hsl: {
          hueMin: 75,
          hueMax: 165,
          satMin: 14,
          satMax: 100,
          lightMin: 12,
          lightMax: 92,
        },
      },
      red: {
        id: "red",
        label: "Chitarre",
        subtitle: "Rossi (Arpeggi/Riff)",
        color: "#f87171",
        gain: gainFromCoverage("red", 0.74),
        pan: -0.22,
        mute: false,
        solo: false,
        filterFreq: 6400,
        instrument: "guitar",
        hsl: {
          hueMin: 345,
          hueMax: 25,
          satMin: 18,
          satMax: 100,
          lightMin: 12,
          lightMax: 90,
        },
      },
      blue: {
        id: "blue",
        label: "Bassi",
        subtitle: "Blu + Bianchi/Grigi/Neri",
        color: "#60a5fa",
        gain: gainFromCoverage("blue", 0.86),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2400,
        instrument: "bass",
        hsl: {
          hueMin: 210,
          hueMax: 260,
          satMin: 16,
          satMax: 100,
          lightMin: 10,
          lightMax: 90,
        },
      },
      yellow: {
        id: "yellow",
        label: "Tastiere",
        subtitle: "Gialli (Piano/Arpa)",
        color: "#facc15",
        gain: gainFromCoverage("yellow", 0.72),
        pan: 0.2,
        mute: false,
        solo: false,
        filterFreq: 7800,
        instrument: "keys",
        hsl: {
          hueMin: 35,
          hueMax: 75,
          satMin: 18,
          satMax: 100,
          lightMin: 15,
          lightMax: 95,
        },
      },
      violet: {
        id: "violet",
        label: "Synth / Cori",
        subtitle: "Viola ampi (Pad/Accordi)",
        color: "#c084fc",
        gain: gainFromCoverage("violet", 0.64),
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 4400,
        instrument: "choir_pad",
        hsl: {
          hueMin: 260,
          hueMax: 345,
          satMin: 12,
          satMax: 100,
          lightMin: 10,
          lightMax: 94,
        },
      },
      neutral: {
        id: "neutral",
        label: "Neutri",
        subtitle: "Grigi & Texture",
        color: "#94a3b8",
        gain: gainFromCoverage("neutral", 0.46),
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
          lightMin: 15,
          lightMax: 85,
        },
      },
    },
  };
}

export function resolveChannelForPixel(px: HslPixel, mix: MixState): ChannelId {
  for (const id of ORCHESTRAL_CHANNEL_ORDER) {
    if (id !== "neutral" && matchesHsl(px, mix.channels[id].hsl)) {
      return id;
    }
  }
  return "neutral";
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

  // Aggregate global 7-band chromatic profile + neutrals
  const defaultCh = createDefaultMixState(120, "spatial-staff").channels;
  const chromaticProfile = {} as Record<ChromaticChannelId, ChromaticBandSummary>;
  for (const chId of ORCHESTRAL_CHANNEL_ORDER) {
    const range = defaultCh[chId].hsl;
    let cnt = 0;
    let satAcc = 0;
    let peakSat = 0;
    let lAcc = 0;
    for (const px of pixels) {
      if (matchesHsl(px, range)) {
        cnt++;
        satAcc += px.s;
        if (px.s > peakSat) peakSat = px.s;
        lAcc += px.l;
      }
    }
    chromaticProfile[chId] = {
      coverage: cnt / pixels.length,
      avgSaturation: cnt > 0 ? satAcc / cnt : 0,
      peakSaturation: peakSat,
      avgLightness: cnt > 0 ? lAcc / cnt : 50,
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
  const chromaticBands: ChromaticChannelId[] = ["cyan", "green", "red", "blue", "yellow", "violet"];
  const activeChromaticBands = chromaticBands.filter(
    (id) => chromaticProfile[id].coverage > 0.04
  ).length;
  const maxChromaticCov = Math.max(
    ...chromaticBands.map((id) => chromaticProfile[id].coverage)
  );
  const achromaticCov = chromaticProfile.drums.coverage;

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
    suggestedScale,
    defaultCh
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
      bottom: drumSignature.bottomWeight,
      center: drumSignature.centerWeight,
      top: drumSignature.topAirWeight,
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
  suggestedScale: Exclude<MusicalScale, "auto">,
  defaultCh: Record<ChannelId, ChannelConfig>
): GlobalOrchestralBlueprint {
  const barRoots: number[] = [];
  const motifSemis: number[][] = [];
  const sections: Record<"green" | "red" | "yellow", SectionBarProfile[]> = {
    green: [],
    red: [],
    yellow: [],
  };
  const trackedIds: Array<"green" | "red" | "yellow"> = ["green", "red", "yellow"];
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
      "green" | "red" | "yellow",
      { count: number; yAcc: number; minY: number; maxY: number; satAcc: number; lAcc: number }
    > = {
      green: { count: 0, yAcc: 0, minY: 1, maxY: 0, satAcc: 0, lAcc: 0 },
      red: { count: 0, yAcc: 0, minY: 1, maxY: 0, satAcc: 0, lAcc: 0 },
      yellow: { count: 0, yAcc: 0, minY: 1, maxY: 0, satAcc: 0, lAcc: 0 },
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
        for (const id of trackedIds) {
          if (matchesHsl(px, defaultCh[id].hsl)) {
            const st = acc[id];
            st.count++;
            st.yAcc += yNorm;
            if (yNorm < st.minY) st.minY = yNorm;
            if (yNorm > st.maxY) st.maxY = yNorm;
            st.satAcc += px.s;
            st.lAcc += px.l;
          }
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

  // Vertical zone weights across the entire painting
  let bottomDark = 0;
  let bottomTotal = 0;
  let centerGray = 0;
  let centerTotal = 0;
  let topBright = 0;
  let topTotal = 0;

  // Horizontal asymmetry (left vs right + 4 quarters)
  const quarterDark = [0, 0, 0, 0];
  const quarterBright = [0, 0, 0, 0];
  const quarterCells = [0, 0, 0, 0];

  for (let y = 0; y < rows; y++) {
    const yNorm = y / Math.max(1, rows - 1);
    for (let x = 0; x < cols; x++) {
      const px = pixels[y * cols + x];
      const q = Math.min(3, Math.floor((x / cols) * 4));
      quarterCells[q]++;
      if (px.l <= 34) quarterDark[q]++;
      if (px.l >= 66) quarterBright[q]++;

      if (yNorm >= 0.66) {
        bottomTotal++;
        if (px.l <= 35) bottomDark++;
      } else if (yNorm >= 0.33) {
        centerTotal++;
        if (px.s <= 26 && px.l > 26 && px.l <= 72) centerGray++;
      } else {
        topTotal++;
        if (px.l >= 65) topBright++;
      }
    }
  }

  const bottomWeight = bottomDark / Math.max(1, bottomTotal);
  const centerWeight = centerGray / Math.max(1, centerTotal);
  const topAirWeight = topBright / Math.max(1, topTotal);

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
    if (bottomWeight > 0.04) cassaSteps.add(0);
    if (bottomWeight > 0.16) cassaSteps.add(asymmetry > 0.3 ? 8 : 6);
    if (bottomWeight > 0.32) cassaSteps.add(asymmetry > 0.25 ? 10 : 9);

    if (centerWeight > 0.06) snareSteps.add(6);
    if (centerWeight > 0.22) snareSteps.add(asymmetry > 0.3 ? 10 : 3);

    if (topAirWeight > 0.08) kickSteps.add(asymmetry > 0.28 ? 4 : 3);
    if (topAirWeight > 0.24) kickSteps.add(9);

    if (topAirWeight > 0.06) {
      for (const st of [0, 3, 6, 9]) hatSteps.add(st);
      if (topAirWeight > 0.3) {
        hatSteps.add(2);
        hatSteps.add(8);
      }
    }
  } else if (meter === "binary") {
    // Square painting: 16-step balanced binary pulse
    if (bottomWeight > 0.04) cassaSteps.add(0);
    if (bottomWeight > 0.14) cassaSteps.add(8);
    if (bottomWeight > 0.28) cassaSteps.add(asymmetry > 0.28 ? 10 : 4);
    if (bottomWeight > 0.42) cassaSteps.add(12);

    if (centerWeight > 0.06) {
      snareSteps.add(4);
      snareSteps.add(12);
    }
    if (centerWeight > 0.26 && asymmetry > 0.28) {
      snareSteps.add(14);
    }

    if (topAirWeight > 0.08) kickSteps.add(asymmetry > 0.28 ? 6 : 2);
    if (topAirWeight > 0.22) kickSteps.add(14);

    if (topAirWeight > 0.06) {
      for (const st of [0, 4, 8, 12]) hatSteps.add(st);
      if (topAirWeight > 0.24) {
        for (const st of [2, 6, 10, 14]) hatSteps.add(st);
      }
    }
  } else {
    // Horizontal / Panoramic painting: 16-step flowing forward pulse
    if (bottomWeight > 0.04) cassaSteps.add(0);
    if (bottomWeight > 0.12) cassaSteps.add(8);
    if (bottomWeight > 0.22) cassaSteps.add(asymmetry > 0.25 ? 6 : 4);
    if (bottomWeight > 0.34) cassaSteps.add(12);
    if (bottomWeight > 0.48) cassaSteps.add(14);

    if (centerWeight > 0.06) {
      snareSteps.add(4);
      snareSteps.add(12);
    }
    if (centerWeight > 0.2) snareSteps.add(asymmetry > 0.25 ? 11 : 10);

    if (topAirWeight > 0.08) kickSteps.add(2);
    if (topAirWeight > 0.18) kickSteps.add(asymmetry > 0.25 ? 10 : 6);
    if (topAirWeight > 0.3) kickSteps.add(14);

    if (topAirWeight > 0.06) {
      for (const st of [0, 2, 4, 6, 8, 10, 12, 14]) hatSteps.add(st);
    }
  }

  return {
    meter,
    stepsPerBar,
    bottomWeight,
    centerWeight,
    topAirWeight,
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
  allowGuitar: boolean;
  allowPad: boolean;
  leadProtagonist: "none" | "keys" | "winds" | "strings";
  leadResponder: "none" | "keys" | "winds" | "strings";
  isBreakdown: boolean;
  nextIsImpact: boolean;
}

function getCycleArrangement(
  archetype: ArrangementArchetype,
  cycle: number,
  totalCycles: number,
  isBridgeCycle: boolean,
  isOutroCycle: boolean
): CycleArrangement {
  const protagonists: Array<"keys" | "winds" | "strings"> = ["keys", "winds", "strings"];
  const primary = protagonists[cycle % protagonists.length];
  const responder = protagonists[(cycle + 1) % protagonists.length];

  if (isOutroCycle) {
    return {
      drumsMode: archetype === "ambient" ? "off" : "light",
      bassMode: "sparse",
      allowGuitar: false,
      allowPad: true,
      leadProtagonist: primary,
      leadResponder: "none",
      isBreakdown: true,
      nextIsImpact: false,
    };
  }

  if (archetype === "ambient") {
    return {
      drumsMode: cycle >= 2 && !isBridgeCycle ? "light" : "off",
      bassMode: isBridgeCycle ? "walking" : "sparse",
      allowGuitar: cycle % 2 === 1,
      allowPad: true,
      leadProtagonist: cycle === 0 ? "none" : primary,
      leadResponder: responder,
      isBreakdown: cycle === 0,
      nextIsImpact: false,
    };
  }

  if (archetype === "impact") {
    const isBreak = cycle === 2;
    return {
      drumsMode: isBreak ? "off" : isBridgeCycle ? "halftime" : "full",
      bassMode: isBreak ? "sparse" : isBridgeCycle ? "walking" : "active",
      allowGuitar: !isBreak,
      allowPad: true,
      leadProtagonist: isBreak ? "none" : primary,
      leadResponder: isBreak ? "none" : responder,
      isBreakdown: isBreak,
      nextIsImpact: isBreak, // bar 3 of breakdown builds into full impact return
    };
  }

  if (archetype === "alternating") {
    const isVerse = cycle % 2 === 1 && !isBridgeCycle;
    return {
      drumsMode: isVerse ? "light" : isBridgeCycle ? "halftime" : "full",
      bassMode: isVerse ? "sparse" : isBridgeCycle ? "walking" : "active",
      allowGuitar: !isVerse,
      allowPad: true,
      leadProtagonist: primary,
      leadResponder: isVerse ? "none" : responder,
      isBreakdown: isVerse,
      nextIsImpact: isVerse && cycle + 1 < totalCycles - 1,
    };
  }

  // Default: "crescendo" (keep light drums in cycle 0 so drums never disappear)
  if (cycle === 0) {
    return {
      drumsMode: "light",
      bassMode: "sparse",
      allowGuitar: false,
      allowPad: true,
      leadProtagonist: "none",
      leadResponder: "none",
      isBreakdown: false,
      nextIsImpact: false,
    };
  }
  if (cycle === 1) {
    return {
      drumsMode: "light",
      bassMode: "active",
      allowGuitar: true,
      allowPad: true,
      leadProtagonist: "none",
      leadResponder: "none",
      isBreakdown: false,
      nextIsImpact: true,
    };
  }
  return {
    drumsMode: isBridgeCycle ? "halftime" : "full",
    bassMode: isBridgeCycle ? "walking" : "active",
    allowGuitar: true,
    allowPad: true,
    leadProtagonist: primary,
    leadResponder: responder,
    isBreakdown: false,
    nextIsImpact: false,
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
  const totalBars = grid.totalBars; // 32 to 56 bars (8..14 cycles x 4-bar A-A-B-A loop)
  const totalCycles = Math.max(4, Math.floor(totalBars / 4));
  const midCycleStart = Math.floor(totalCycles / 2);
  const totalSteps = totalBars * stepsPerBar;
  const stepDurationSec = 60 / mix.bpm / 4;
  const steps: StepEvent[] = [];

  const degreeToSemi = (degOffset: number): number => {
    const len = scaleIntervals.length;
    const norm = ((degOffset % len) + len) % len;
    return scaleIntervals[norm];
  };

  for (let b = 0; b < totalBars; b++) {
    const b4 = b % 4;
    const cycle = Math.floor(b / 4);
    const isBridgeCycle = cycle === midCycleStart || cycle === midCycleStart + 1;
    const isOutroCycle = cycle === totalCycles - 1;
    const arr = getCycleArrangement(cfg.archetype, cycle, totalCycles, isBridgeCycle, isOutroCycle);
    const xStart = Math.floor((b / totalBars) * grid.cols);
    const xEnd = Math.max(xStart + 1, Math.floor(((b + 1) / totalBars) * grid.cols));
    const sliceWidth = Math.max(1, xEnd - xStart);

    // 1. Harmony from Top 4 colors 4-bar progression, colored by local slice root in bridge/odd cycles
    const chordDeg = cfg.fourBarDegrees[b4] ?? 0;
    const localBarRoot = grid.blueprint.barRoots[b] ?? root;
    const barRoot =
      isBridgeCycle && b4 === 0
        ? (localBarRoot + mix.transpose + 12) % 12
        : (root + degreeToSemi(chordDeg)) % 12;
    const thirdSemi = (barRoot + degreeToSemi(2)) % 12;
    const fifthSemi = (barRoot + degreeToSemi(4)) % 12;
    const seventhSemi = (barRoot + degreeToSemi(6)) % 12;

    // 2. Motif A-A-B-A for this bar (varied in bridge cycles by inverting/shifting)
    const baseMotif = b4 === 2 ? cfg.motifB : cfg.motifA;
    const activeMotif = isBridgeCycle
      ? baseMotif.map((m, idx) => ({
          step: m.step,
          degreeOffset: idx === 0 ? 0 : -m.degreeOffset + (cycle % 2 === 0 ? 1 : 0),
        }))
      : baseMotif;
    const motifMap = new Map<number, number>();
    for (const m of activeMotif) {
      motifMap.set(Math.min(stepsPerBar - 1, Math.max(0, m.step)), m.degreeOffset);
    }

    // Local bar achromatic energy for dynamics & turnaround fills
    let barWhite = 0;
    let barBlack = 0;
    let barGray = 0;
    let barCells = 0;
    for (let x = xStart; x < xEnd; x++) {
      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + x];
        barCells++;
        if (matchesHsl(px, mix.channels.drums.hsl)) {
          if (px.l > 68) barWhite++;
          else if (px.l <= 32) barBlack++;
          else barGray++;
        }
      }
    }
    const barWhiteR = barWhite / Math.max(1, barCells);
    const barBlackR = barBlack / Math.max(1, barCells);
    const barGrayR = barGray / Math.max(1, barCells);
    const isTurnaround = b4 === 3;
    const isOutroBar = b === totalBars - 1;

    // Track last melodic octave/degree for smooth stepwise clamping
    let lastLeadDegree = chordDeg;

    for (let s = 0; s < stepsPerBar; s++) {
      const globalStep = b * stepsPerBar + s;
      const colNorm = (globalStep + 0.5) / totalSteps;
      const activePoints: StepEvent["activePoints"] = [];
      const orchestra: OrchestraStepEvent[] = [];

      const colX = Math.min(grid.cols - 1, xStart + Math.floor((s / stepsPerBar) * sliceWidth));
      const bandSamples: Record<
        ChromaticChannelId,
        Array<{ px: HslPixel; yNorm: number; color: string; contrast: number }>
      > = {
        drums: [],
        cyan: [],
        green: [],
        red: [],
        blue: [],
        yellow: [],
        violet: [],
        neutral: [],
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

        for (const id of ORCHESTRAL_CHANNEL_ORDER) {
          if (matchesHsl(px, mix.channels[id].hsl)) {
            bandSamples[id].push({ px, yNorm, color, contrast });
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

      // 4th-bar Turnaround LPF automation: open filter before full re-entry, close gradually in Outro
      if (isTurnaround && arr.nextIsImpact && s >= halfBar) {
        const ramp = (s - halfBar) / Math.max(1, stepsPerBar - halfBar);
        colAutoLpf = Math.round(colAutoLpf + ramp * (8800 - colAutoLpf));
      } else if (isOutroCycle) {
        const outroProgress = (b4 * stepsPerBar + s) / (4 * stepsPerBar);
        colAutoLpf = Math.round(Math.max(360, colAutoLpf * (1 - outroProgress * 0.72)));
      }

      const pickRepresentative = (
        arr: Array<{ px: HslPixel; yNorm: number; color: string; contrast: number }>
      ) => {
        if (arr.length === 0) return null;
        const offset = (s * 5 + b * 3) % arr.length;
        let best = arr[offset];
        let bestScore = -1;
        for (let i = 0; i < arr.length; i++) {
          const item = arr[(offset + i) % arr.length];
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

      // Motif degree with harmonic gravity on Beat 1 & 3 + stepwise clamping (<= 2 scale degrees)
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

      const bridgeOctShift = isBridgeCycle ? 1 : 0;
      // 4th-bar Turnaround Drop-out (max last 2 steps before impact) & Launch Fill
      const isDropOutWindow = isTurnaround && arr.nextIsImpact && s >= stepsPerBar - 2;
      const isLaunchFillStep = isTurnaround && !isDropOutWindow && s >= stepsPerBar - 4;
      const isOutroDrop = isOutroCycle && b4 === 3 && s > halfBar;

      // 1. BATTERIA — Solid rhythmic backbone independent of rhythmThreshold; contrast drives embellishments
      if (arr.drumsMode !== "off" && !isDropOutWindow && !isOutroDrop) {
        const isLight = arr.drumsMode === "light";
        const isHalftime = arr.drumsMode === "halftime";

        // Fixed backbone: cassa on beat 1 (and beat 3 or cassaSteps), snare on 2 & 4 (or halfBar in halftime)
        const cassa =
          isLight || isHalftime
            ? s === 0 || (drumSig.bottomWeight > 0.14 && s === halfBar)
            : s === 0 || s === halfBar || drumSig.cassaSteps.has(s);
        const snare = isLight
          ? s === halfBar
          : isHalftime
          ? s === halfBar
          : s === beatStep ||
            s === beatStep * 3 ||
            drumSig.snareSteps.has(s) ||
            (isLaunchFillStep && s === stepsPerBar - 2);
        const tom = isLaunchFillStep && (s === stepsPerBar - 3 || s === stepsPerBar - 1);
        const kick = !isLight && drumSig.kickSteps.has(s) && isActiveGridStep;
        const hat =
          !kick &&
          (drumSig.hatSteps.has(s) || (s % 2 === 0 && isActiveGridStep));
        const shaker =
          arr.drumsMode === "full" &&
          s % 2 === 1 &&
          stepEnergy >= cfg.rhythmThreshold;

        if (cassa || kick || snare || tom || hat || shaker) {
          const localEnergy = Math.min(1, (barBlackR + barGrayR + barWhiteR) * 1.4);
          const vel = Math.min(1, (0.64 + localEnergy * 0.34) * velAccent);
          orchestra.push({
            channel: "drums",
            kind: "drums",
            note: midiToNote(36 + barRoot),
            velocity: vel,
            durationSec: stepDurationSec,
            cutoff: colAutoLpf,
            resonance: 1,
            panOffset: 0,
            lightness: colAvgLightness,
            saturation: 5,
            kick,
            cassa,
            kickAccent: isStrongBeat,
            snare,
            tom,
            hat,
            shaker,
          });
          if (cassa || kick || snare || tom) {
            activePoints.push({
              channel: "drums",
              yNorm: cassa ? 0.82 : snare ? 0.5 : 0.2,
              color: "#f8fafc",
              intensity: vel,
            });
          }
        }
      }

      // 2. BASSI — Evolution (sparse / active / walking in bridge) + turnaround pickup / drop-out
      const bassPool = bandSamples.blue.length > 0 ? bandSamples.blue : bandSamples.drums;
      const bassSample = pickRepresentative(bassPool);
      const bassTrigger =
        !isDropOutWindow &&
        !isOutroDrop &&
        (arr.bassMode === "sparse"
          ? s === 0
          : arr.bassMode === "walking"
          ? isOnBeat || (isLaunchFillStep && s % 2 === 0)
          : s === 0 ||
            (isActiveGridStep && (drumSig.cassaSteps.has(s) || (bandSamples.blue.length > 0 && isStrongBeat))) ||
            (isLaunchFillStep && s === stepsPerBar - 4));
      if (bassTrigger && bassSample) {
        const isBlue = bandSamples.blue.length > 0;
        const isBassChord = isBlue && s === 0 && arr.bassMode === "active";
        const walkSemis = [barRoot, thirdSemi, fifthSemi, motifSemi];
        const bassMidi =
          arr.bassMode === "walking"
            ? 36 + walkSemis[Math.floor(s / beatStep) % walkSemis.length]
            : isStrongBeat || !isBlue
            ? 36 + barRoot
            : 36 + motifSemi;
        const bassNotes = isBassChord
          ? [midiToNote(36 + barRoot), midiToNote(36 + fifthSemi + (fifthSemi < barRoot ? 12 : 0))]
          : undefined;
        const bassDur =
          arr.bassMode === "sparse"
            ? stepDurationSec * stepsPerBar * 0.9
            : stepDurationSec * beatStep * 0.88;
        const vel = Math.min(0.92, (0.56 + cfg.zoneWeights.bottom * 0.3) * velAccent);
        orchestra.push({
          channel: "blue",
          kind: "bass",
          note: midiToNote(bassMidi),
          notes: bassNotes,
          subNote: midiToNote(24 + (bassMidi % 12)),
          velocity: vel,
          durationSec: bassDur,
          cutoff: Math.min(2400, Math.max(220, Math.round(colAutoLpf * 0.42))),
          resonance: 2.4,
          panOffset: 0,
          lightness: bassSample.px.l,
          saturation: bassSample.px.s,
        });
        activePoints.push({
          channel: "blue",
          yNorm: bassSample.yNorm,
          color: isBlue ? bassSample.color : mix.channels.blue.color,
          intensity: vel,
        });
      }

      // 3. SYNTH / PAD / CORI (Harmonic glue)
      const violetSample = pickRepresentative(bandSamples.violet);
      const violetCov = bandSamples.violet.length / grid.rows;
      const isVioletStab =
        !arr.isBreakdown &&
        Boolean(violetSample && violetSample.px.s > 62 && violetSample.contrast > 16);
      const violetTrigger =
        arr.allowPad &&
        (violetCov > 0.02 || arr.isBreakdown) &&
        (isVioletStab ? drumSig.snareSteps.has(s) || s === 0 : s === 0);
      if (violetTrigger) {
        const baseOct = Math.max(3, Math.min(4, cfg.baseOctave)) * 12;
        const chordNotes = [
          midiToNote(baseOct + barRoot),
          midiToNote(baseOct + thirdSemi + 4),
          midiToNote(baseOct + fifthSemi),
          midiToNote(baseOct + 12 + seventhSemi),
        ];
        orchestra.push({
          channel: "violet",
          kind: "choir_pad",
          notes: isVioletStab ? chordNotes.slice(0, 3) : chordNotes,
          velocity: (isVioletStab ? 0.56 : 0.6) * velAccent,
          durationSec: stepDurationSec * (isVioletStab ? 2.4 : stepsPerBar * 1.08),
          cutoff: Math.min(5500, Math.max(320, Math.round(colAutoLpf * 0.72))),
          resonance: 1.8,
          panOffset: 0,
          lightness: violetSample?.px.l ?? 50,
          saturation: violetSample?.px.s ?? 30,
          stab: isVioletStab,
        });
        if (violetSample) {
          activePoints.push({
            channel: "violet",
            yNorm: violetSample.yNorm,
            color: violetSample.color,
            intensity: 0.58,
          });
        }
      }

      // Melodic Relay (Call & Response):
      // A bars (b4 !== 2) -> leadProtagonist plays theme; B bar (b4 === 2) -> leadResponder answers!
      const activeLeadNow = b4 === 2 ? arr.leadResponder : arr.leadProtagonist;

      // 4. ARCHI (Harmonic pad on beat 1, or Call & Response protagonist)
      const greenSample = pickRepresentative(bandSamples.green);
      const greenProfile = grid.blueprint.sections.green[b];
      const greenCov = Math.max(bandSamples.green.length / grid.rows, greenProfile?.coverage ?? 0);
      const greenIsLead = activeLeadNow === "strings";
      const greenTrigger =
        greenCov > 0.02 &&
        greenSample &&
        (greenIsLead
          ? s === 0 || (motifMap.has(s) && isActiveGridStep) || (isStrongBeat && isActiveGridStep)
          : s === 0 || (isStrongBeat && isActiveGridStep && !arr.isBreakdown));
      if (greenTrigger && greenSample) {
        const isHighViolin = (greenProfile?.avgLight ?? greenSample.px.l) > 52;
        const regBase = (isHighViolin ? cfg.baseOctave + 1 : cfg.baseOctave) * 12;
        const melodyMidi = regBase + motifSemi;
        const isDyad = s === 0 && (greenProfile?.ySpread ?? 0) > 0.34;
        const notes = isDyad
          ? [midiToNote(melodyMidi), midiToNote(regBase + fifthSemi)]
          : undefined;
        const durSteps = isStrongBeat ? halfBar * 1.1 : beatStep * 1.15;
        const vel =
          Math.min(0.84, (greenIsLead ? 0.44 : 0.34) + (greenSample.px.s / 100) * 0.32) * velAccent;
        orchestra.push({
          channel: "green",
          kind: "orchestral_strings",
          note: midiToNote(melodyMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * durSteps,
          cutoff: colAutoLpf,
          resonance: 1.4,
          panOffset: (greenSample.yNorm - 0.5) * 0.45,
          lightness: greenSample.px.l,
          saturation: greenSample.px.s,
        });
        activePoints.push({
          channel: "green",
          yNorm: greenSample.yNorm,
          color: greenSample.color,
          intensity: vel,
        });
      }

      // 5. CHITARRE (Arpeggios & strummed chords + turnaround pickup)
      const redSample = pickRepresentative(bandSamples.red);
      const redProfile = grid.blueprint.sections.red[b];
      const redCov = Math.max(bandSamples.red.length / grid.rows, redProfile?.coverage ?? 0);
      const redTrigger =
        arr.allowGuitar &&
        !isOutroDrop &&
        redCov > 0.02 &&
        redSample &&
        isActiveGridStep &&
        (isOffBeat || s === halfBar || motifMap.has(s) || (isLaunchFillStep && s % 2 === 0));
      if (redTrigger && redSample) {
        const guitarSemi = isStrongBeat ? barRoot : motifSemi;
        const baseMidi = 48 + guitarSemi + ((redProfile?.avgY ?? 0.5) < 0.45 ? 12 : 0);
        const isChord = s === halfBar && (redProfile?.ySpread ?? 0) > 0.24;
        const notes = isChord
          ? [
              midiToNote(48 + barRoot),
              midiToNote(48 + thirdSemi + (thirdSemi < barRoot ? 12 : 0)),
              midiToNote(60 + motifSemi),
            ]
          : undefined;
        const vel = Math.min(0.82, (0.38 + (redSample.px.s / 100) * 0.36) * velAccent);
        orchestra.push({
          channel: "red",
          kind: "guitar",
          note: midiToNote(baseMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * (isChord ? 4.2 : 2.8),
          cutoff: colAutoLpf,
          resonance: 2.0,
          panOffset: (redSample.yNorm - 0.5) * 0.45,
          lightness: redSample.px.l,
          saturation: redSample.px.s,
        });
        activePoints.push({
          channel: "red",
          yNorm: redSample.yNorm,
          color: redSample.color,
          intensity: vel,
        });
      }

      // 6. TASTIERE (Melodic Relay protagonist or gentle harmonic support + turnaround ascending pickup)
      const yellowSample = pickRepresentative(bandSamples.yellow);
      const yellowProfile = grid.blueprint.sections.yellow[b];
      const yellowCov = Math.max(bandSamples.yellow.length / grid.rows, yellowProfile?.coverage ?? 0);
      const yellowIsLead = activeLeadNow === "keys";
      const yellowTrigger =
        !isOutroDrop &&
        yellowCov > 0.02 &&
        yellowSample &&
        (yellowIsLead
          ? s === 0 || (motifMap.has(s) && isActiveGridStep) || (isOnBeat && stepEnergy >= cfg.rhythmThreshold) || isLaunchFillStep
          : activeLeadNow !== "none" && s === 0);
      if (yellowTrigger && yellowSample) {
        const regOct = Math.min(6, cfg.baseOctave + 1 + bridgeOctShift);
        const pickupSemi = isLaunchFillStep
          ? [barRoot, thirdSemi, fifthSemi, barRoot][s - (stepsPerBar - 4)] ?? motifSemi
          : motifSemi;
        const baseMidi = Math.min(86, Math.max(57, regOct * 12 + pickupSemi));
        const octBase = Math.floor(baseMidi / 12) * 12;
        const isChord = s === 0 && (yellowProfile?.ySpread ?? 0) > 0.24;
        const notes = isChord
          ? [
              midiToNote(octBase + barRoot),
              midiToNote(octBase + thirdSemi),
              midiToNote(baseMidi),
            ]
          : undefined;
        const vel = Math.min(
          0.86,
          ((yellowIsLead ? 0.44 : 0.3) + (yellowSample.px.s / 100) * 0.36) * velAccent
        );
        orchestra.push({
          channel: "yellow",
          kind: "keys",
          note: midiToNote(baseMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * (isChord ? beatStep * 1.18 : beatStep * 1.08),
          cutoff: colAutoLpf,
          resonance: 1.8 + (yellowSample.px.s / 100) * 2.0,
          panOffset: (yellowSample.yNorm - 0.5) * 0.5,
          lightness: yellowSample.px.l,
          saturation: yellowSample.px.s,
        });
        activePoints.push({
          channel: "yellow",
          yNorm: yellowSample.yNorm,
          color: yellowSample.color,
          intensity: vel,
        });
      }

      // 7. FIATI (Melodic Relay protagonist or lyrical response on B / snare)
      const cyanSample = pickRepresentative(bandSamples.cyan);
      const cyanCov = bandSamples.cyan.length / grid.rows;
      const cyanIsLead = activeLeadNow === "winds";
      const cyanTrigger =
        !isOutroDrop &&
        cyanCov > 0.02 &&
        cyanSample &&
        (cyanIsLead
          ? s === 0 || (motifMap.has(s) && isActiveGridStep) || ((s === halfBar || drumSig.snareSteps.has(s)) && isActiveGridStep)
          : activeLeadNow !== "none" && s === halfBar && isActiveGridStep);
      if (cyanTrigger && cyanSample) {
        const regOct = Math.min(6, cfg.baseOctave + (cyanSample.px.l > 58 ? 2 : 1));
        const melodyMidi = Math.min(84, Math.max(52, regOct * 12 + motifSemi));
        const octBase = Math.floor(melodyMidi / 12) * 12;
        const isDyad = s === 0 && cyanCov > 0.14;
        const notes = isDyad
          ? [midiToNote(melodyMidi), midiToNote(octBase + fifthSemi)]
          : undefined;
        const vel = Math.min(
          0.84,
          ((cyanIsLead ? 0.44 : 0.32) + (cyanSample.px.s / 100) * 0.34) * velAccent
        );
        orchestra.push({
          channel: "cyan",
          kind: "winds",
          note: midiToNote(melodyMidi),
          notes,
          velocity: vel,
          durationSec: stepDurationSec * beatStep * 1.25,
          cutoff: colAutoLpf,
          resonance: 1.6,
          panOffset: (cyanSample.yNorm - 0.5) * 0.45,
          lightness: cyanSample.px.l,
          saturation: cyanSample.px.s,
        });
        activePoints.push({
          channel: "cyan",
          yNorm: cyanSample.yNorm,
          color: cyanSample.color,
          intensity: vel,
        });
      }

      // 8. NEUTRI / TEXTURE — Atmospheric drone every 2 bars (legato)
      const neutralCov = bandSamples.neutral.length / grid.rows;
      if (neutralCov > 0.08 && b % 2 === 0 && s === 0) {
        const vel = Math.min(0.58, 0.22 + neutralCov * 0.42);
        orchestra.push({
          channel: "neutral",
          kind: "pad",
          notes: [midiToNote(48 + barRoot), midiToNote(48 + fifthSemi)],
          velocity: vel,
          durationSec: stepDurationSec * stepsPerBar * 1.9,
          cutoff: Math.min(3500, Math.max(300, Math.round(colAutoLpf * 0.55))),
          resonance: 1,
          panOffset: 0,
          lightness: 50,
          saturation: 10,
        });
        activePoints.push({
          channel: "neutral",
          yNorm: 0.5,
          color: mix.channels.neutral.color,
          intensity: Math.min(1, neutralCov * 1.4),
        });
      }

      steps.push({ step: globalStep, colNorm, colAutoLpf, orchestra, activePoints });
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
