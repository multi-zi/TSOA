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
  totalBars: number; // 16 to 56 bars (16th-note bars)
  dominantHue: number;
  dominantSemitone: number;
  avgLightness: number;
  suggestedScale: Exclude<MusicalScale, "auto">;
  suggestedBpm: number;
  electronicMood: string;
}

export interface StepEvent {
  step: number;
  colNorm: number; // 0..1 across painting width
  melody?: {
    note: string;
    velocity: number;
    yNorm: number;
    color: string;
    durationSec: number;
    cutoff: number;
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
    notes: string[];
    velocity: number;
    density: number;
    isRolling: boolean;
  };
  rhythm?: {
    kick: boolean;
    clap: boolean;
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

export function createDefaultMixState(suggestedBpm = 114): MixState {
  return {
    bpm: suggestedBpm,
    scale: "auto",
    transpose: 0,
    reverb: 0.35,
    delay: 0.25,
    channels: {
      melody: {
        id: "melody",
        label: "Lead / Arp",
        subtitle: "Colori saturi",
        color: "#fb7185",
        gain: 0.78,
        pan: 0.08,
        mute: false,
        solo: false,
        filterFreq: 7200,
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
        label: "Stabs / Pad",
        subtitle: "Cluster cromatici",
        color: "#fbbf24",
        gain: 0.68,
        pan: -0.1,
        mute: false,
        solo: false,
        filterFreq: 4500,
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
        label: "Bassline",
        subtitle: "Neri e ombre",
        color: "#818cf8",
        gain: 0.75,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 1600,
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
        label: "Cassa & Groove",
        subtitle: "Bianchi e luci",
        color: "#e2e8f0",
        gain: 0.8,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 12000,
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
        label: "Texture",
        subtitle: "Grigi e respiro",
        color: "#2dd4bf",
        gain: 0.52,
        pan: 0,
        mute: false,
        solo: false,
        filterFreq: 2000,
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

/**
 * Extracts pixel grid and computes dynamic song duration based on:
 * 1) Aspect ratio (horizontal = longer, vertical = shorter)
 * 2) Pixel area (naturalWidth * naturalHeight, log-scaled)
 * 3) Color entropy (variety of active colors + contrast)
 */
export function extractImageGrid(img: HTMLImageElement): PixelGrid {
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 600;
  const aspectRatio = Math.min(2.4, Math.max(0.45, natW / natH));

  // Sample grid proportional to aspect ratio (fast < 5ms)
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

    if (s > 18 && l > 12 && l < 90) {
      const { semitone } = hueToSemitone(h);
      hueBuckets[semitone] += s;
    }

    if (i > 0) {
      totalContrastAcc += Math.abs(l - pixels[i - 1].l);
    }
  }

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
  // 1) Aspect ratio factor: vertical (~0.6) -> 0.68x, square (1.0) -> 1.0x, wide (2.0) -> 1.68x
  const ratioFactor = Math.pow(aspectRatio, 0.75);
  // 2) Pixel area factor (log10 relative to 500k px): ~0.9x to ~1.18x
  const pixelArea = natW * natH;
  const areaFactor = Math.min(
    1.18,
    Math.max(0.88, 1 + Math.log10(Math.max(100000, pixelArea) / 500000) * 0.14)
  );
  // 3) Color entropy factor: sparse monochrome -> 0.85x, rich multi-color -> 1.22x
  const colorEntropy = Math.min(
    1.22,
    Math.max(0.85, 0.84 + (activeHues / 12) * 0.25 + Math.min(0.15, avgContrast / 90))
  );

  // Target bars (16th-note 4/4 bars): 16 bars (~33s) to 56 bars (~115s)
  const rawBars = 28 * ratioFactor * areaFactor * colorEntropy;
  const totalBars = Math.min(56, Math.max(16, Math.round(rawBars / 2) * 2));

  // Electronic subgenre mood & BPM from painting character
  let suggestedScale: Exclude<MusicalScale, "auto"> = "minor";
  let electronicMood = "Melodic Techno";
  let suggestedBpm = 118;

  if (avgLightness > 56 && avgContrast > 10) {
    suggestedScale = "major";
    electronicMood = "Organic / Deep House";
    suggestedBpm = Math.round(Math.min(122, Math.max(110, 110 + avgContrast * 0.45)));
  } else if (avgContrast < 8.5) {
    suggestedScale = "pentatonic";
    electronicMood = "Ambient Electronica";
    suggestedBpm = Math.round(Math.min(102, Math.max(88, 88 + avgContrast * 1.1)));
  } else if (avgLightness >= 38 && avgLightness <= 56) {
    suggestedScale = "dorian";
    electronicMood = "Deep Electronica";
    suggestedBpm = Math.round(Math.min(120, Math.max(106, 106 + avgContrast * 0.55)));
  } else {
    suggestedScale = "minor";
    electronicMood = "Melodic Techno";
    suggestedBpm = Math.round(Math.min(126, Math.max(114, 114 + avgContrast * 0.45)));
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

/**
 * Compiles the painting into an organic Electronic Music composition:
 * - No artificial Intro/Drop template: every bar's arrangement (kick pattern,
 *   rolling bassline, chord stabs vs pad, arpeggiator density) emerges directly
 *   from the painting's colors in that horizontal slice!
 * - 16 sixteenth-note steps per bar.
 */
export function compileScore(grid: PixelGrid, mix: MixState): CompiledScore {
  const activeScale: Exclude<MusicalScale, "auto"> =
    mix.scale === "auto" ? grid.suggestedScale : mix.scale;
  const root = ((grid.dominantSemitone + mix.transpose) % 12 + 12) % 12;
  const scaleIntervals = SCALES[activeScale];

  const stepsPerBar = 16;
  const totalSteps = grid.totalBars * stepsPerBar;
  const stepDurationSec = 60 / mix.bpm / 4; // 16th note
  const steps: StepEvent[] = [];

  let lastMelodyMidi = 60 + root;

  for (let b = 0; b < grid.totalBars; b++) {
    const xStart = Math.floor((b / grid.totalBars) * grid.cols);
    const xEnd = Math.max(
      xStart + 1,
      Math.floor(((b + 1) / grid.totalBars) * grid.cols)
    );

    // Analyze this bar's region in the painting
    const harmonyBuckets = new Array(12).fill(0);
    let harmonyColor = "#fbbf24";
    let harmonyYAcc = 0;
    let harmonyCount = 0;

    let stringsCount = 0;
    let stringsYAcc = 0;
    let rhythmCount = 0;
    let rhythmYAcc = 0;
    let ambientCount = 0;
    let ambientYAcc = 0;

    let melSatAcc = 0;
    let melCount = 0;
    const barMelPixels: Array<{ px: HslPixel; yNorm: number }> = [];

    const regionCells = (xEnd - xStart) * grid.rows;

    for (let x = xStart; x < xEnd; x++) {
      for (let y = 0; y < grid.rows; y++) {
        const px = grid.pixels[y * grid.cols + x];
        const yNorm = y / (grid.rows - 1);

        if (matchesHsl(px, mix.channels.melody.hsl)) {
          melSatAcc += px.s;
          melCount++;
          barMelPixels.push({ px, yNorm });
        }
        if (matchesHsl(px, mix.channels.harmony.hsl)) {
          const { semitone } = hueToSemitone(px.h);
          harmonyBuckets[semitone] += px.s;
          harmonyYAcc += yNorm;
          if (harmonyCount === 0) {
            harmonyColor = `rgb(${px.r},${px.g},${px.b})`;
          }
          harmonyCount++;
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
    }

    // Derive bar chord from this slice's dominant color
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

    const chordNotes = [
      midiToNote(48 + barRoot),
      midiToNote(52 + thirdSemi),
      midiToNote(48 + fifthSemi),
      midiToNote(60 + seventhSemi),
    ];

    const rhythmDensity = rhythmCount / regionCells;
    const stringsDensity = stringsCount / regionCells;
    const ambientDensity = ambientCount / regionCells;
    const melodyDensity = melCount / regionCells;
    const avgMelSat = melCount > 0 ? melSatAcc / melCount : 40;

    // Sort top saturated pixels in this bar for arpeggio / lead motif
    barMelPixels.sort((a, b2) => b2.px.s - a.px.s);
    const motifPool = barMelPixels.slice(0, 6);

    for (let s = 0; s < stepsPerBar; s++) {
      const globalStep = b * stepsPerBar + s;
      const colNorm = (globalStep + 0.5) / totalSteps;
      const activePoints: StepEvent["activePoints"] = [];
      const event: StepEvent = { step: globalStep, colNorm, activePoints };

      // 1. Cassa & Groove (from Whites):
      // Low white density -> sparse half-time pulse; Medium -> 4/4 kick + offbeat hat; High -> 4/4 + clap + 16th shaker
      if (rhythmDensity > 0.015) {
        const isFourOnFloor = rhythmDensity > 0.06;
        const kick = isFourOnFloor
          ? s % 4 === 0
          : s === 0 || (s === 10 && rhythmDensity > 0.035);
        const clap = rhythmDensity > 0.11 && (s === 4 || s === 12);
        const hat = rhythmDensity > 0.04 && s % 4 === 2;
        const shaker = rhythmDensity > 0.16 && s % 2 === 1;

        if (kick || clap || hat || shaker) {
          const vel = Math.min(0.95, 0.35 + rhythmDensity * 1.4);
          event.rhythm = {
            kick,
            clap,
            hat,
            shaker,
            velocity: vel,
            yNorm: rhythmCount > 0 ? rhythmYAcc / rhythmCount : 0.5,
          };
          if (kick || clap) {
            activePoints.push({
              channel: "rhythm",
              yNorm: event.rhythm.yNorm,
              color: "#ffffff",
              intensity: vel,
            });
          }
        }
      }

      // 2. Bassline (from Blacks):
      // Dense dark areas -> rolling offbeat 16th/8th electronic bassline; lighter darks -> deep sub anchor on beat 1 & 3
      if (stringsDensity > 0.04) {
        const isRolling = stringsDensity > 0.18;
        const triggerBass = isRolling
          ? s % 4 === 2 || s === 0 || s === 8 // classic rolling off-beat psy/melodic techno bass
          : s === 0 || s === 8;

        if (triggerBass) {
          const bassNote =
            isRolling && s % 8 === 6
              ? midiToNote(36 + fifthSemi)
              : midiToNote(36 + barRoot);
          const vel = Math.min(0.9, 0.35 + stringsDensity * 1.1);
          event.strings = {
            notes: [bassNote],
            velocity: vel,
            density: stringsDensity,
            isRolling,
          };
          if (s % 4 === 0 || s % 4 === 2) {
            activePoints.push({
              channel: "strings",
              yNorm: stringsYAcc / stringsCount,
              color: mix.channels.strings.color,
              intensity: vel,
            });
          }
        }
      }

      // 3. Stabs / Pad (from Harmony):
      // High saturation/energy -> syncopated Deep House chord stabs; calmer -> lush sustained pad
      const isStabMode = rhythmDensity > 0.09 && avgMelSat > 45;
      const triggerHarmony = isStabMode
        ? s === 0 || s === 3 || s === 6 || s === 10
        : s === 0;
      if (triggerHarmony && harmonyCount > 0) {
        event.harmony = {
          notes: isStabMode ? chordNotes.slice(0, 3) : chordNotes,
          velocity: isStabMode ? 0.65 : 0.72,
          yNorm: harmonyYAcc / harmonyCount,
          color: harmonyColor,
          isStab: isStabMode,
          cutoff: Math.min(4800, 1200 + avgMelSat * 35),
        };
        if (s === 0 || s === 6) {
          activePoints.push({
            channel: "harmony",
            yNorm: harmonyYAcc / harmonyCount,
            color: harmonyColor,
            intensity: 0.65,
          });
        }
      }

      // 4. Lead / Arpeggiator (from Saturated Colors):
      // Syncopated 16th/8th electronic arp pattern driven by local color density
      if (motifPool.length > 0 && melodyDensity > 0.02) {
        const denseArp = melodyDensity > 0.25;
        const arpStep = denseArp
          ? s % 2 === 0 && s !== 14
          : s === 0 || s === 3 || s === 6 || s === 10 || s === 12;

        if (arpStep) {
          const picked = motifPool[(b + s) % motifPool.length];
          const { semitone, octaveBoost } = hueToSemitone(picked.px.h);
          const qSemi = quantizeSemitone(
            (semitone + mix.transpose + 12) % 12,
            root,
            activeScale
          );
          const oct = picked.px.l > 66 ? 5 : 4;
          let midi = (oct + octaveBoost + 1) * 12 + qSemi;
          while (midi - lastMelodyMidi > 9) midi -= 12;
          while (lastMelodyMidi - midi > 9) midi += 12;
          midi = Math.max(55, Math.min(86, midi));
          lastMelodyMidi = midi;

          const vel = Math.min(0.85, Math.max(0.32, picked.px.s / 100));
          const color = `rgb(${picked.px.r},${picked.px.g},${picked.px.b})`;
          event.melody = {
            note: midiToNote(midi),
            velocity: vel,
            yNorm: picked.yNorm,
            color,
            durationSec: denseArp ? stepDurationSec * 1.6 : stepDurationSec * 2.8,
            cutoff: Math.min(8000, 1800 + picked.px.s * 55),
          };
          activePoints.push({
            channel: "melody",
            yNorm: picked.yNorm,
            color,
            intensity: vel,
          });
        }
      }

      // 5. Texture (from Grays): atmospheric drone every 2 bars
      if (ambientDensity > 0.06 && b % 2 === 0 && s === 0) {
        event.ambient = {
          notes: [chordNotes[0], chordNotes[2]],
          velocity: Math.min(0.7, 0.28 + ambientDensity * 0.6),
          density: ambientDensity,
        };
        activePoints.push({
          channel: "ambient",
          yNorm: ambientYAcc / ambientCount,
          color: mix.channels.ambient.color,
          intensity: Math.min(1, ambientDensity * 1.5),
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
