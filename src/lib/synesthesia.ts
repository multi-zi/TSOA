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
  melody?: { note: string; velocity: number; yNorm: number; color: string; durationSec?: number };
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

const SCALES: Record<Exclude<MusicalScale, "auto">, number[]> = {
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9],
  dorian: [0, 2, 3, 5, 7, 9, 10],
};

// Color -> Note centroids (Do = Red ... Si = Blue, Do+1 = Violet)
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

export function createDefaultMixState(suggestedBpm = 78): MixState {
  return {
    bpm: suggestedBpm,
    scale: "auto",
    transpose: 0,
    reverb: 0.35,
    delay: 0.2,
    channels: {
      melody: {
        id: "melody",
        label: "Melodia",
        subtitle: "Colori saturi",
        color: "#fb7185",
        gain: 0.8,
        pan: 0.08,
        mute: false,
        solo: false,
        filterFreq: 8500,
        instrument: "piano",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 30,
          satMax: 100,
          lightMin: 28,
          lightMax: 86,
        },
      },
      harmony: {
        id: "harmony",
        label: "Armonia",
        subtitle: "Accordi caldi",
        color: "#fbbf24",
        gain: 0.65,
        pan: -0.12,
        mute: false,
        solo: false,
        filterFreq: 4200,
        instrument: "rhodes",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 18,
          satMax: 100,
          lightMin: 20,
          lightMax: 75,
        },
      },
      strings: {
        id: "strings",
        label: "Archi",
        subtitle: "Neri e ombre",
        color: "#818cf8",
        gain: 0.7,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2400,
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
        gain: 0.6,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 10000,
        instrument: "percussion",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 30,
          lightMin: 78,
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
        filterFreq: 1800,
        instrument: "pad",
        hsl: {
          hueMin: 0,
          hueMax: 360,
          satMin: 0,
          satMax: 25,
          lightMin: 23,
          lightMax: 77,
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
  cols = 64,
  rows = 48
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

    if (s > 18 && l > 14 && l < 88) {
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

  let suggestedScale: Exclude<MusicalScale, "auto"> = "major";
  if (avgLightness < 36) suggestedScale = "minor";
  else if (avgLightness < 52) suggestedScale = "dorian";
  else if (avgContrast < 8) suggestedScale = "pentatonic";

  const suggestedBpm = Math.round(
    Math.min(104, Math.max(68, 72 + avgContrast * 1.6))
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

/**
 * Compiles the painting into a structured, musical 4-bar / 8-bar song:
 * - Divides the painting into 8-step musical bars (8 bars = 64 steps).
 * - Each bar derives a cohesive chord from that region's dominant colors (anchored to the painting's key).
 * - Melody plays phrased motifs (with breathing rests!) instead of random nonstop notes.
 * - Strings (blacks), Rhythm (whites), and Ambient (grays) lock into the bar groove.
 */
export function compileScore(grid: PixelGrid, mix: MixState): CompiledScore {
  const activeScale: Exclude<MusicalScale, "auto"> =
    mix.scale === "auto" ? grid.suggestedScale : mix.scale;
  const root = ((grid.dominantSemitone + mix.transpose) % 12 + 12) % 12;
  const scaleIntervals = SCALES[activeScale];
  const steps: StepEvent[] = [];

  // Musical rhythmic phrase mask (8 steps per bar: 1 = strong beat, 0 = rest for breathing)
  // Creates an expressive, song-like cadence rather than machine-gun beeps
  const MELODY_PHRASE_MASK = [1, 0, 1, 1, 0, 1, 0, 0];

  // Precompute bar chords (every 8 columns = 1 bar)
  const barSize = 8;
  const numBars = Math.ceil(grid.cols / barSize);
  const barChords: Array<{
    rootSemi: number;
    chordNotes: string[];
    bassNotes: string[];
    color: string;
    yNorm: number;
  }> = [];

  for (let b = 0; b < numBars; b++) {
    const startX = b * barSize;
    const endX = Math.min(grid.cols, startX + barSize);
    const buckets = new Array(12).fill(0);
    let color = "#fbbf24";
    let yAcc = 0;
    let count = 0;

    for (let x = startX; x < endX; x++) {
      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + x];
        if (matchesHsl(px, mix.channels.harmony.hsl)) {
          const { semitone } = hueToSemitone(px.h);
          buckets[semitone] += px.s;
          yAcc += y / (grid.rows - 1);
          if (count === 0) color = `rgb(${px.r},${px.g},${px.b})`;
          count++;
        }
      }
    }

    // Pick bar chord degree from dominant color in that section, quantized to scale
    let domSemi = root;
    let maxW = -1;
    for (let s = 0; s < 12; s++) {
      if (buckets[s] > maxW) {
        maxW = buckets[s];
        domSemi = s;
      }
    }
    // Always anchor bar 0 to tonic (root) so the song starts grounded
    const barRoot =
      b === 0
        ? root
        : quantizeSemitone((domSemi + mix.transpose + 12) % 12, root, activeScale);

    // Build diatonic triad (root, 3rd in scale, 5th in scale)
    const relIdx = scaleIntervals.indexOf(((barRoot - root) % 12 + 12) % 12);
    const idx = relIdx >= 0 ? relIdx : 0;
    const thirdIv = scaleIntervals[(idx + 2) % scaleIntervals.length];
    const fifthIv = scaleIntervals[(idx + 4) % scaleIntervals.length];

    const thirdSemi = (root + thirdIv) % 12;
    const fifthSemi = (root + fifthIv) % 12;

    barChords.push({
      rootSemi: barRoot,
      chordNotes: [
        midiToNote(48 + barRoot),
        midiToNote(48 + thirdSemi),
        midiToNote(48 + fifthSemi),
      ],
      bassNotes: [midiToNote(36 + barRoot), midiToNote(48 + fifthSemi)],
      color,
      yNorm: count > 0 ? yAcc / count : 0.5,
    });
  }

  let lastMelodyMidi = 60 + root;

  for (let x = 0; x < grid.cols; x++) {
    const barIdx = Math.floor(x / barSize);
    const stepInBar = x % barSize;
    const bar = barChords[barIdx];
    const activePoints: StepEvent["activePoints"] = [];

    let bestMelodyScore = -1;
    let bestMelodyPx: HslPixel | null = null;
    let bestMelodyY = 0.5;

    let stringsCount = 0;
    let stringsYAcc = 0;
    let rhythmCount = 0;
    let rhythmYAcc = 0;
    let ambientCount = 0;
    let ambientYAcc = 0;

    for (let y = 0; y < grid.rows; y++) {
      const px = grid.pixels[y * grid.cols + x];
      const yNorm = y / (grid.rows - 1);

      if (matchesHsl(px, mix.channels.melody.hsl)) {
        const score = px.s * (1.2 - yNorm * 0.4);
        if (score > bestMelodyScore) {
          bestMelodyScore = score;
          bestMelodyPx = px;
          bestMelodyY = yNorm;
        }
      }
      if (matchesHsl(px, mix.channels.strings.hsl)) {
        stringsCount++;
        stringsYAcc += yNorm;
      }
      if (matchesHsl(px, mix.channels.rhythm.hsl)) {
        rhythmCount++;
        rhythmYAcc += yNorm;
      }
      if (matchesHsl(px, mix.channels.ambient.hsl)) {
        ambientCount++;
        ambientYAcc += yNorm;
      }
    }

    const event: StepEvent = { step: x, activePoints };

    // 1. Melody: follow the phrasing mask + smooth melodic contour (avoid jarring jumps)
    if (bestMelodyPx && MELODY_PHRASE_MASK[stepInBar] === 1) {
      const { semitone, octaveBoost } = hueToSemitone(bestMelodyPx.h);
      const qSemi = quantizeSemitone(
        (semitone + mix.transpose + 12) % 12,
        root,
        activeScale
      );
      const targetOctave = bestMelodyPx.l < 42 ? 4 : bestMelodyPx.l > 70 ? 5 : 4;
      let midi = (targetOctave + octaveBoost + 1) * 12 + qSemi;

      // Smooth voice-leading: keep melody within ~7 semitones of previous note when possible
      while (midi - lastMelodyMidi > 8) midi -= 12;
      while (lastMelodyMidi - midi > 8) midi += 12;
      midi = Math.max(55, Math.min(84, midi));
      lastMelodyMidi = midi;

      const note = midiToNote(midi);
      const velocity = Math.min(0.85, Math.max(0.32, bestMelodyPx.s / 100));
      const color = `rgb(${bestMelodyPx.r},${bestMelodyPx.g},${bestMelodyPx.b})`;
      event.melody = {
        note,
        velocity,
        yNorm: bestMelodyY,
        color,
        durationSec: stepInBar === 5 ? 0.65 : 0.35,
      };
      activePoints.push({
        channel: "melody",
        yNorm: bestMelodyY,
        color,
        intensity: velocity,
      });
    }

    // 2. Harmony: trigger warm chord on beat 1 (and gentle arpeggio/revoice on beat 5) of each bar
    if (stepInBar === 0 || stepInBar === 4) {
      event.harmony = {
        notes:
          stepInBar === 0 ? bar.chordNotes : [bar.chordNotes[1], bar.chordNotes[2]],
        velocity: stepInBar === 0 ? 0.65 : 0.42,
        yNorm: bar.yNorm,
        color: bar.color,
      };
      activePoints.push({
        channel: "harmony",
        yNorm: bar.yNorm,
        color: bar.color,
        intensity: 0.55,
      });
    }

    // 3. Strings (Blacks): warm bass/cello root on beat 1 of each bar when dark areas are present
    const stringsDensity = stringsCount / grid.rows;
    if (stringsDensity > 0.08 && stepInBar === 0) {
      event.strings = {
        notes: bar.bassNotes,
        velocity: Math.min(0.8, 0.3 + stringsDensity * 0.65),
        density: stringsDensity,
      };
      activePoints.push({
        channel: "strings",
        yNorm: stringsYAcc / stringsCount,
        color: mix.channels.strings.color,
        intensity: Math.min(1, stringsDensity * 2),
      });
    }

    // 4. Rhythm (Whites): cohesive 8-step groove (kick on 0 & 4, shaker/hat on offbeats)
    const rhythmDensity = rhythmCount / grid.rows;
    if (rhythmDensity > 0.04) {
      const kick = stepInBar === 0 || (stepInBar === 4 && rhythmDensity > 0.14);
      const hat = stepInBar === 2 || stepInBar === 6;
      const shaker = rhythmDensity > 0.18 && stepInBar % 2 === 1;
      if (kick || hat || shaker) {
        const vel = Math.min(0.8, 0.25 + rhythmDensity * 0.9);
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

    // 5. Ambient (Grays): sustained atmospheric pad on beat 1 of every 2nd bar
    const ambientDensity = ambientCount / grid.rows;
    if (ambientDensity > 0.1 && barIdx % 2 === 0 && stepInBar === 0) {
      event.ambient = {
        notes: [bar.chordNotes[0], bar.chordNotes[2]],
        velocity: Math.min(0.7, 0.25 + ambientDensity * 0.55),
        density: ambientDensity,
      };
      activePoints.push({
        channel: "ambient",
        yNorm: ambientYAcc / ambientCount,
        color: mix.channels.ambient.color,
        intensity: Math.min(1, ambientDensity * 1.6),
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
