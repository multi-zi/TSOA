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
  dominantHue: number;
  dominantSemitone: number;
  avgLightness: number;
  suggestedScale: Exclude<MusicalScale, "auto">;
  suggestedBpm: number;
}

export interface StepEvent {
  step: number;
  melody?: { note: string; velocity: number; yNorm: number; color: string };
  harmony?: { notes: string[]; velocity: number; yNorm: number; color: string };
  strings?: { notes: string[]; velocity: number; density: number };
  rhythm?: {
    kick: boolean;
    hat: boolean;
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

// Scale intervals in semitones
const SCALES: Record<Exclude<MusicalScale, "auto">, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

// Hue centroids aligned to the user's Color -> Note specification:
// Do = Red (0/360), Do# = Vermilion (18), Re = Orange (34), Re# = Amber (48),
// Mi = Yellow (60), Fa = Light Green (110), Fa# = Emerald (145), Sol = Dark Green (165),
// Sol# = Turquoise (185), La = Cyan/Light Blue (205), La# = Indigo (235),
// Si = Blue (255), Do(+1 octave) = Violet (295)
const HUE_STOPS: Array<{ hue: number; semitone: number; octaveBoost: number }> = [
  { hue: 0, semitone: 0, octaveBoost: 0 }, // Do (Red)
  { hue: 18, semitone: 1, octaveBoost: 0 }, // Do# (Vermilion)
  { hue: 34, semitone: 2, octaveBoost: 0 }, // Re (Orange)
  { hue: 48, semitone: 3, octaveBoost: 0 }, // Re# (Amber)
  { hue: 62, semitone: 4, octaveBoost: 0 }, // Mi (Yellow)
  { hue: 112, semitone: 5, octaveBoost: 0 }, // Fa (Light Green)
  { hue: 145, semitone: 6, octaveBoost: 0 }, // Fa# (Emerald)
  { hue: 165, semitone: 7, octaveBoost: 0 }, // Sol (Dark Green)
  { hue: 185, semitone: 8, octaveBoost: 0 }, // Sol# (Turquoise)
  { hue: 208, semitone: 9, octaveBoost: 0 }, // La (Light Blue)
  { hue: 235, semitone: 10, octaveBoost: 0 }, // La# (Indigo)
  { hue: 256, semitone: 11, octaveBoost: 0 }, // Si (Blue)
  { hue: 295, semitone: 0, octaveBoost: 1 }, // Do octave up (Violet)
  { hue: 342, semitone: 0, octaveBoost: 0 }, // Back to Red (Do)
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

export function createDefaultMixState(suggestedBpm = 84): MixState {
  return {
    bpm: suggestedBpm,
    scale: "auto",
    transpose: 0,
    reverb: 0.38,
    delay: 0.22,
    channels: {
      melody: {
        id: "melody",
        label: "Melodia",
        subtitle: "Colori saturi",
        color: "#fb7185",
        gain: 0.85,
        pan: 0.1,
        mute: false,
        solo: false,
        filterFreq: 12000,
        instrument: "piano",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 34,
          satMax: 100,
          lightMin: 32,
          lightMax: 84,
        },
      },
      harmony: {
        id: "harmony",
        label: "Armonia",
        subtitle: "Cluster cromatici",
        color: "#fbbf24",
        gain: 0.68,
        pan: -0.15,
        mute: false,
        solo: false,
        filterFreq: 6500,
        instrument: "rhodes",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 20,
          satMax: 100,
          lightMin: 22,
          lightMax: 72,
        },
      },
      strings: {
        id: "strings",
        label: "Archi",
        subtitle: "Neri e ombre",
        color: "#818cf8",
        gain: 0.72,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 4200,
        instrument: "strings",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 100,
          lightMin: 0,
          lightMax: 22,
        },
      },
      rhythm: {
        id: "rhythm",
        label: "Ritmica",
        subtitle: "Bianchi e luci",
        color: "#e2e8f0",
        gain: 0.65,
        pan: 0.05,
        mute: false,
        solo: false,
        filterFreq: 14000,
        instrument: "percussion",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 28,
          lightMin: 80,
          lightMax: 100,
        },
      },
      ambient: {
        id: "ambient",
        label: "Ambient",
        subtitle: "Grigi e tappeto",
        color: "#2dd4bf",
        gain: 0.55,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2800,
        instrument: "pad",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 24,
          lightMin: 23,
          lightMax: 79,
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

export function extractImageGrid(
  img: HTMLImageElement,
  cols = 96,
  rows = 64
): PixelGrid {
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
    totalL += l;

    if (s > 20 && l > 15 && l < 88) {
      const { semitone } = hueToSemitone(h);
      hueBuckets[semitone] += s;
    }

    if (i > 0) {
      totalContrastAcc += Math.abs(l - pixels[i - 1].l);
    }
  }

  let dominantSemitone = 0;
  let maxBucket = -1;
  for (let s = 0; s < 12; s++) {
    if (hueBuckets[s] > maxBucket) {
      maxBucket = hueBuckets[s];
      dominantSemitone = s;
    }
  }

  const avgLightness = totalL / (cols * rows);
  const avgContrast = totalContrastAcc / (cols * rows);

  // Choose scale & BPM naturally from the painting's mood
  let suggestedScale: Exclude<MusicalScale, "auto"> = "major";
  if (avgLightness < 36) suggestedScale = "minor";
  else if (avgLightness < 50) suggestedScale = "dorian";
  else if (avgContrast < 8) suggestedScale = "pentatonic";

  const suggestedBpm = Math.round(
    Math.min(118, Math.max(66, 70 + avgContrast * 2.2))
  );

  return {
    cols,
    rows,
    pixels,
    dominantHue: dominantSemitone * 30,
    dominantSemitone,
    avgLightness,
    suggestedScale,
    suggestedBpm,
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

export function compileScore(grid: PixelGrid, mix: MixState): CompiledScore {
  const activeScale: Exclude<MusicalScale, "auto"> =
    mix.scale === "auto" ? grid.suggestedScale : mix.scale;
  const root = ((grid.dominantSemitone + mix.transpose) % 12 + 12) % 12;
  const steps: StepEvent[] = [];

  let prevMelodyNote = "";
  let prevHarmonySig = "";

  for (let x = 0; x < grid.cols; x++) {
    const activePoints: StepEvent["activePoints"] = [];

    // Accumulators per channel for this column
    let bestMelodyScore = -1;
    let bestMelodyPx: HslPixel | null = null;
    let bestMelodyY = 0.5;

    let harmonyCount = 0;
    let harmonySatSum = 0;
    let harmonyYAcc = 0;
    const harmonyBuckets = new Array(12).fill(0);
    let harmonyColor = "#fbbf24";

    let stringsCount = 0;
    let stringsYAcc = 0;

    let rhythmCount = 0;
    let rhythmEdge = 0;
    let rhythmYAcc = 0;

    let ambientCount = 0;
    let ambientYAcc = 0;

    let prevColL = -1;

    for (let y = 0; y < grid.rows; y++) {
      const px = grid.pixels[y * grid.cols + x];
      const yNorm = y / (grid.rows - 1);

      // 1. Melody
      if (matchesHsl(px, mix.channels.melody.hsl)) {
        // Prefer upper-middle focal points with high saturation
        const score = px.s * (1.2 - yNorm * 0.4);
        if (score > bestMelodyScore) {
          bestMelodyScore = score;
          bestMelodyPx = px;
          bestMelodyY = yNorm;
        }
      }

      // 2. Harmony
      if (matchesHsl(px, mix.channels.harmony.hsl)) {
        harmonyCount++;
        harmonySatSum += px.s;
        harmonyYAcc += yNorm;
        const { semitone } = hueToSemitone(px.h);
        harmonyBuckets[semitone] += px.s;
        if (harmonyCount === 1) {
          harmonyColor = `rgb(${px.r},${px.g},${px.b})`;
        }
      }

      // 3. Strings (Blacks)
      if (matchesHsl(px, mix.channels.strings.hsl)) {
        stringsCount++;
        stringsYAcc += yNorm;
      }

      // 4. Rhythm (Whites)
      if (matchesHsl(px, mix.channels.rhythm.hsl)) {
        rhythmCount++;
        rhythmYAcc += yNorm;
        if (prevColL >= 0 && Math.abs(px.l - prevColL) > 22) {
          rhythmEdge++;
        }
      }

      // 5. Ambient (Grays)
      if (matchesHsl(px, mix.channels.ambient.hsl)) {
        ambientCount++;
        ambientYAcc += yNorm;
      }

      prevColL = px.l;
    }

    const event: StepEvent = { step: x, activePoints };

    // Compile Melody (trigger on change or rhythmic accent every 2 steps)
    if (bestMelodyPx) {
      const { semitone, octaveBoost } = hueToSemitone(bestMelodyPx.h);
      const qSemi = quantizeSemitone(
        (semitone + mix.transpose + 12) % 12,
        root,
        activeScale
      );
      // Lightness -> Octave (C3 to C5)
      const baseOctave = bestMelodyPx.l < 42 ? 3 : bestMelodyPx.l > 68 ? 5 : 4;
      const midi = (baseOctave + octaveBoost + 1) * 12 + qSemi;
      const note = midiToNote(midi);
      const velocity = Math.min(0.95, Math.max(0.25, bestMelodyPx.s / 100));
      const color = `rgb(${bestMelodyPx.r},${bestMelodyPx.g},${bestMelodyPx.b})`;

      if (note !== prevMelodyNote || x % 4 === 0) {
        event.melody = { note, velocity, yNorm: bestMelodyY, color };
        prevMelodyNote = note;
      }
      activePoints.push({
        channel: "melody",
        yNorm: bestMelodyY,
        color,
        intensity: velocity,
      });
    } else {
      prevMelodyNote = "";
    }

    // Compile Harmony (every 4 steps if cluster is significant)
    const harmonyDensity = harmonyCount / grid.rows;
    if (harmonyDensity > 0.12 && x % 4 === 0) {
      let topSemi = root;
      let topWeight = -1;
      for (let s = 0; s < 12; s++) {
        if (harmonyBuckets[s] > topWeight) {
          topWeight = harmonyBuckets[s];
          topSemi = s;
        }
      }
      const baseSemi = quantizeSemitone(
        (topSemi + mix.transpose + 12) % 12,
        root,
        activeScale
      );
      const thirdSemi = quantizeSemitone((baseSemi + 4) % 12, root, activeScale);
      const fifthSemi = quantizeSemitone((baseSemi + 7) % 12, root, activeScale);
      const notes = [
        midiToNote(48 + baseSemi),
        midiToNote(48 + thirdSemi),
        midiToNote(48 + fifthSemi),
      ];
      const sig = notes.join(",");
      if (sig !== prevHarmonySig || x % 8 === 0) {
        const vel = Math.min(0.85, Math.max(0.22, harmonySatSum / harmonyCount / 100));
        event.harmony = {
          notes,
          velocity: vel,
          yNorm: harmonyYAcc / harmonyCount,
          color: harmonyColor,
        };
        prevHarmonySig = sig;
      }
      activePoints.push({
        channel: "harmony",
        yNorm: harmonyYAcc / harmonyCount,
        color: harmonyColor,
        intensity: Math.min(1, harmonyDensity * 2),
      });
    }

    // Compile Strings from Blacks (sustained low/mid ensemble every 4 steps)
    const stringsDensity = stringsCount / grid.rows;
    if (stringsDensity > 0.1 && x % 4 === 0) {
      const lowRoot = midiToNote(36 + root); // C2 range
      const fifth = midiToNote(36 + ((root + 7) % 12));
      const octave = midiToNote(48 + root);
      const notes = stringsDensity > 0.35 ? [lowRoot, fifth, octave] : [lowRoot, fifth];
      event.strings = {
        notes,
        velocity: Math.min(0.9, 0.25 + stringsDensity * 0.8),
        density: stringsDensity,
      };
      activePoints.push({
        channel: "strings",
        yNorm: stringsYAcc / stringsCount,
        color: mix.channels.strings.color,
        intensity: Math.min(1, stringsDensity * 2.2),
      });
    }

    // Compile Rhythm from Whites
    const rhythmDensity = rhythmCount / grid.rows;
    if (rhythmDensity > 0.05 || (rhythmEdge > 1 && x % 2 === 0)) {
      const kick = x % 4 === 0 && rhythmDensity > 0.16;
      const hat = x % 2 === 0 && rhythmDensity > 0.05;
      const shaker = rhythmEdge > 1 && x % 2 === 1;
      if (kick || hat || shaker) {
        const vel = Math.min(0.9, 0.2 + rhythmDensity * 1.1);
        event.rhythm = {
          kick,
          hat,
          shaker,
          velocity: vel,
          yNorm: rhythmCount > 0 ? rhythmYAcc / rhythmCount : 0.5,
        };
        activePoints.push({
          channel: "rhythm",
          yNorm: event.rhythm.yNorm,
          color: "#ffffff",
          intensity: vel,
        });
      }
    }

    // Compile Ambient Pad from Grays (every 8 steps)
    const ambientDensity = ambientCount / grid.rows;
    if (ambientDensity > 0.14 && x % 8 === 0) {
      const padNotes = [
        midiToNote(48 + root),
        midiToNote(55 + root), // +7
        midiToNote(60 + root), // +12
      ];
      event.ambient = {
        notes: padNotes,
        velocity: Math.min(0.75, 0.2 + ambientDensity * 0.65),
        density: ambientDensity,
      };
      activePoints.push({
        channel: "ambient",
        yNorm: ambientYAcc / ambientCount,
        color: mix.channels.ambient.color,
        intensity: Math.min(1, ambientDensity * 1.8),
      });
    }

    steps.push(event);
  }

  return {
    steps,
    rootNoteName: NOTE_NAMES[root],
    activeScale,
  };
}
