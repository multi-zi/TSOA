"use client";

export type SampleInstrumentId =
  | "violin"
  | "cello"
  | "contrabass"
  | "bass-electric"
  | "flute"
  | "clarinet"
  | "french-horn"
  | "trumpet"
  | "trombone"
  | "tuba"
  | "saxophone"
  | "bassoon"
  | "guitar-acoustic"
  | "guitar-nylon"
  | "guitar-electric"
  | "harp"
  | "piano"
  | "xylophone"
  | "organ"
  | "harmonium";

export interface InstrumentPresetMeta {
  attack: number;
  release: number;
  hold: boolean;
  gainMul: number;
  maxCutoff: number;
}

export interface DecodedSampleEntry {
  note: string;
  midi: number;
  buffer: AudioBuffer;
  onsetOffset: number;
  normGain: number;
  holdStart: number;
  holdEnd: number;
}

const SAMPLE_CDN_BASE =
  "https://cdn.jsdelivr.net/gh/nbrosowsky/tonejs-instruments@master/samples";

const NOTE_SEMITONE: Record<string, number> = {
  C: 0,
  Cs: 1,
  D: 2,
  Ds: 3,
  E: 4,
  F: 5,
  Fs: 6,
  G: 7,
  Gs: 8,
  A: 9,
  As: 10,
  B: 11,
};

function sampleNameToMidi(name: string): number {
  const m = /^([A-G]s?)(-?\d)$/.exec(name);
  if (!m) return 60;
  const semi = NOTE_SEMITONE[m[1]] ?? 0;
  const oct = Number(m[2]);
  return (oct + 1) * 12 + semi;
}

export const INSTRUMENT_META: Record<SampleInstrumentId, InstrumentPresetMeta> = {
  violin: { attack: 0.09, release: 0.85, hold: true, gainMul: 0.88, maxCutoff: 11000 },
  cello: { attack: 0.09, release: 0.9, hold: true, gainMul: 0.92, maxCutoff: 9000 },
  contrabass: { attack: 0.08, release: 0.85, hold: true, gainMul: 1.05, maxCutoff: 4500 },
  "bass-electric": { attack: 0.012, release: 0.55, hold: false, gainMul: 1.05, maxCutoff: 5000 },
  flute: { attack: 0.06, release: 0.65, hold: true, gainMul: 0.85, maxCutoff: 10000 },
  clarinet: { attack: 0.06, release: 0.65, hold: true, gainMul: 0.88, maxCutoff: 9500 },
  "french-horn": { attack: 0.08, release: 0.72, hold: true, gainMul: 0.9, maxCutoff: 7500 },
  trumpet: { attack: 0.05, release: 0.58, hold: true, gainMul: 0.85, maxCutoff: 9500 },
  trombone: { attack: 0.06, release: 0.65, hold: true, gainMul: 0.9, maxCutoff: 7500 },
  tuba: { attack: 0.07, release: 0.7, hold: true, gainMul: 1.0, maxCutoff: 4800 },
  saxophone: { attack: 0.05, release: 0.6, hold: true, gainMul: 0.88, maxCutoff: 9000 },
  bassoon: { attack: 0.06, release: 0.65, hold: true, gainMul: 0.95, maxCutoff: 7000 },
  "guitar-acoustic": { attack: 0.014, release: 0.95, hold: false, gainMul: 1.0, maxCutoff: 10000 },
  "guitar-nylon": { attack: 0.014, release: 0.95, hold: false, gainMul: 1.0, maxCutoff: 9500 },
  "guitar-electric": { attack: 0.012, release: 0.85, hold: false, gainMul: 1.2, maxCutoff: 10000 },
  harp: { attack: 0.012, release: 1.35, hold: false, gainMul: 0.95, maxCutoff: 12000 },
  piano: { attack: 0.016, release: 1.05, hold: false, gainMul: 0.95, maxCutoff: 12000 },
  xylophone: { attack: 0.004, release: 0.75, hold: false, gainMul: 1.1, maxCutoff: 14000 },
  organ: { attack: 0.06, release: 0.85, hold: true, gainMul: 0.72, maxCutoff: 8500 },
  harmonium: { attack: 0.08, release: 0.9, hold: true, gainMul: 0.72, maxCutoff: 7500 },
};

const INSTRUMENT_NOTES: Record<SampleInstrumentId, string[]> = {
  violin: ["G3", "A3", "C4", "E4", "G4", "A4", "C5", "E5", "G5", "A5", "C6", "E6", "G6", "A6", "C7"],
  cello: ["C2", "E2", "G2", "A2", "C3", "E3", "G3", "A3", "C4", "E4", "G4", "A4", "C5"],
  contrabass: ["Fs1", "G1", "As1", "C2", "D2", "E2", "Fs2", "Gs2", "A2", "Cs3", "E3", "Gs3", "B3"],
  "bass-electric": ["Cs1", "E1", "G1", "As1", "Cs2", "E2", "G2", "As2", "Cs3", "E3", "G3", "As3", "Cs4", "E4", "G4", "As4", "Cs5"],
  flute: ["C4", "E4", "A4", "C5", "E5", "A5", "C6", "E6", "A6", "C7"],
  clarinet: ["D3", "F3", "As3", "D4", "F4", "As4", "D5", "F5", "As5", "D6", "Fs6"],
  "french-horn": ["A1", "C2", "Ds2", "G2", "D3", "F3", "A3", "C4", "D5", "F5"],
  trumpet: ["F3", "A3", "C4", "Ds4", "F4", "G4", "As4", "D5", "F5", "A5", "C6"],
  trombone: ["As1", "Cs2", "Ds2", "F2", "Gs2", "As2", "C3", "D3", "Ds3", "F3", "Gs3", "As3", "C4", "Cs4", "D4", "Ds4", "F4"],
  tuba: ["F1", "As1", "Ds2", "F2", "As2", "D3", "F3", "As3", "D4"],
  saxophone: ["Cs3", "E3", "G3", "As3", "Cs4", "E4", "G4", "As4", "Cs5", "E5", "G5", "A5"],
  bassoon: ["G2", "A2", "C3", "G3", "A3", "C4", "E4", "G4", "A4", "C5"],
  "guitar-acoustic": ["E2", "G2", "A2", "B2", "D3", "E3", "G3", "A3", "B3", "D4", "E4", "G4", "A4", "C5"],
  "guitar-nylon": ["B1", "D2", "E2", "Gs2", "A2", "B2", "D3", "E3", "Fs3", "A3", "B3", "E4", "Gs4", "A4", "B4", "D5", "E5"],
  "guitar-electric": ["Cs2", "E2", "Fs2", "A2", "C3", "Ds3", "Fs3", "A3", "C4", "Ds4", "Fs4", "A4", "C5", "Ds5", "Fs5", "A5", "C6"],
  harp: ["E1", "G1", "B1", "D2", "F2", "A2", "C3", "E3", "G3", "B3", "D4", "F4", "A4", "C5", "E5", "G5", "B5", "D6", "F6", "A6", "B6", "D7", "F7"],
  piano: ["C1", "Ds1", "Fs1", "A1", "C2", "Ds2", "Fs2", "A2", "C3", "Ds3", "Fs3", "A3", "C4", "Ds4", "Fs4", "A4", "C5", "Ds5", "Fs5", "A5", "C6", "Ds6", "Fs6", "A6", "C7"],
  xylophone: ["G4", "C5", "G5", "C6", "G6", "C7", "G7", "C8"],
  organ: ["C1", "Fs1", "A1", "C2", "Fs2", "A2", "C3", "Ds3", "Fs3", "A3", "C4", "Ds4", "Fs4", "A4", "C5", "Ds5", "Fs5", "A5", "C6"],
  harmonium: ["C2", "Ds2", "Fs2", "A2", "C3", "Ds3", "Fs3", "A3", "C4", "Ds4", "A4", "C5", "D5"],
};

function analyzeDecodedBuffer(buffer: AudioBuffer, isHold: boolean): {
  onsetOffset: number;
  normGain: number;
  holdStart: number;
  holdEnd: number;
} {
  const sr = buffer.sampleRate;
  const ch = buffer.getChannelData(0);
  const frameLen = Math.max(64, Math.floor(sr * 0.01)); // 10ms RMS windows
  const numFrames = Math.floor(ch.length / frameLen);

  let peakRms = 0;
  const frameRms = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    let sumSq = 0;
    const base = f * frameLen;
    for (let i = 0; i < frameLen; i++) {
      const s = ch[base + i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / frameLen);
    frameRms[f] = rms;
    if (rms > peakRms) peakRms = rms;
  }

  // 1. Trim leading silence (onset detection)
  let onsetFrame = 0;
  const onsetThresh = peakRms * 0.04;
  for (let f = 0; f < Math.min(numFrames, 40); f++) {
    if (frameRms[f] >= onsetThresh) {
      onsetFrame = Math.max(0, f - 1);
      break;
    }
  }
  const onsetOffset = Math.min(0.25, onsetFrame * 0.01);

  // 2. Per-sample loudness normalization toward -18 dBFS
  let activeSum = 0;
  let activeCount = 0;
  const bodyEndFrame = Math.min(numFrames, onsetFrame + 120);
  for (let f = onsetFrame; f < bodyEndFrame; f++) {
    if (frameRms[f] > peakRms * 0.1) {
      activeSum += frameRms[f];
      activeCount++;
    }
  }
  const avgRms = activeCount > 0 ? activeSum / activeCount : peakRms * 0.5;
  const dbfs = 20 * Math.log10(Math.max(1e-5, avgRms));
  const rawGain = Math.pow(10, (-18 - dbfs) / 20);
  const normGain = Math.min(2.2, Math.max(0.45, rawGain));

  // 3. Steady-state sustain loop region for bowed/wind/organ instruments
  let holdStart = Math.min(buffer.duration * 0.35, onsetOffset + 0.32);
  let holdEnd = Math.max(holdStart + 0.25, buffer.duration - 0.18);
  if (isHold && numFrames > 40) {
    const startF = Math.min(numFrames - 10, onsetFrame + 32);
    const refRms = frameRms[startF] || peakRms * 0.5;
    let endF = startF + 25;
    for (let f = startF + 10; f < numFrames - 8; f++) {
      if (frameRms[f] < refRms * 0.45) break;
      endF = f;
    }
    holdStart = startF * 0.01;
    holdEnd = Math.max(holdStart + 0.26, Math.min(buffer.duration - 0.12, endF * 0.01));
  }

  return { onsetOffset, normGain, holdStart, holdEnd };
}

class ToneJsSampleBank {
  private bank = new Map<SampleInstrumentId, DecodedSampleEntry[]>();
  private loading = new Map<SampleInstrumentId, Promise<void>>();
  private preferredExt: "ogg" | "mp3" | null = null;

  private detectExt(): "ogg" | "mp3" {
    if (this.preferredExt) return this.preferredExt;
    try {
      const a = document.createElement("audio");
      this.preferredExt = a.canPlayType('audio/ogg; codecs="vorbis"') ? "ogg" : "mp3";
    } catch {
      this.preferredExt = "mp3";
    }
    return this.preferredExt;
  }

  private async fetchAndDecode(
    ctx: AudioContext,
    inst: SampleInstrumentId,
    note: string
  ): Promise<DecodedSampleEntry | null> {
    const primaryExt = this.detectExt();
    const exts: Array<"ogg" | "mp3"> = primaryExt === "ogg" ? ["ogg", "mp3"] : ["mp3"];

    for (const ext of exts) {
      try {
        const url = `${SAMPLE_CDN_BASE}/${inst}/${note}.${ext}`;
        const res = await fetch(url);
        if (!res.ok) continue;
        const arrBuf = await res.arrayBuffer();
        const buffer = await ctx.decodeAudioData(arrBuf);
        const meta = INSTRUMENT_META[inst];
        const analyzed = analyzeDecodedBuffer(buffer, meta.hold);
        return {
          note,
          midi: sampleNameToMidi(note),
          buffer,
          ...analyzed,
        };
      } catch {
        // Retry with .mp3 fallback if ogg decode fails
      }
    }
    return null;
  }

  loadInstrument(ctx: AudioContext, inst: SampleInstrumentId): Promise<void> {
    const existing = this.loading.get(inst);
    if (existing) return existing;

    const promise = (async () => {
      const notes = INSTRUMENT_NOTES[inst] || [];
      if (notes.length === 0) return;

      const list: DecodedSampleEntry[] = [];
      this.bank.set(inst, list);

      // Load center note first so sound upgrades immediately, then the rest in small batches
      const midIdx = Math.floor(notes.length / 2);
      const ordered = [
        notes[midIdx],
        ...notes.slice(0, midIdx),
        ...notes.slice(midIdx + 1),
      ];

      const centerEntry = await this.fetchAndDecode(ctx, inst, ordered[0]);
      if (centerEntry) {
        list.push(centerEntry);
      }

      const rest = ordered.slice(1);
      const batchSize = 4;
      for (let i = 0; i < rest.length; i += batchSize) {
        const batch = rest.slice(i, i + batchSize);
        const decoded = await Promise.all(
          batch.map((n) => this.fetchAndDecode(ctx, inst, n))
        );
        for (const entry of decoded) {
          if (entry) list.push(entry);
        }
      }
    })();

    this.loading.set(inst, promise);
    return promise;
  }

  preloadInstruments(ctx: AudioContext, instruments: SampleInstrumentId[]): void {
    for (const inst of instruments) {
      void this.loadInstrument(ctx, inst);
    }
  }

  getNearestSample(
    inst: SampleInstrumentId,
    midi: number
  ): { entry: DecodedSampleEntry; playbackRate: number } | null {
    const entries = this.bank.get(inst);
    if (!entries || entries.length === 0) return null;

    let best = entries[0];
    let bestDist = Math.abs(midi - best.midi);
    for (let i = 1; i < entries.length; i++) {
      const d = Math.abs(midi - entries[i].midi);
      if (d < bestDist) {
        bestDist = d;
        best = entries[i];
      }
    }

    const playbackRate = Math.pow(2, (midi - best.midi) / 12);
    return { entry: best, playbackRate };
  }
}

export const sampleBank = new ToneJsSampleBank();

export type DrumSampleId =
  | "kick"
  | "snare"
  | "rimshot"
  | "sideStick"
  | "hat"
  | "openHat"
  | "pedalHat"
  | "tomHigh"
  | "tomMid"
  | "tomFloor"
  | "crash"
  | "ride"
  | "rideBell"
  | "splash"
  | "cowbell"
  | "tambourine";

const DRUM_SAMPLE_PATHS: Record<DrumSampleId, string> = {
  kick: "Kicks/Black Kick 22 v4.wav",
  snare: "Snares/Black Snare v4.wav",
  rimshot: "Snares/Black Snare Rim v4.wav",
  sideStick: "Snares/Sidestick v4.wav",
  hat: "Hi-Hats/Hat Closed v4.wav",
  openHat: "Hi-Hats/Hat Semi Open v4.wav",
  pedalHat: "Hi-Hats/Hat Pedal v4.wav",
  tomHigh: "Toms/Black Tom 12 v4.wav",
  tomMid: "Toms/Black Tom 13 v4.wav",
  tomFloor: "Toms/Black Floor Tom 16 v4.wav",
  crash: "Cymbals/Crash 16 v4.wav",
  ride: "Cymbals/Ride 20 v3.wav",
  rideBell: "Cymbals/Ride 20 Bell v4.wav",
  splash: "Cymbals/Splash 10 v4.wav",
  cowbell: "Percussion/Cowbell v4.wav",
  tambourine: "Percussion/Tambourine v4.wav",
};

class AvlDrumSampleBank {
  private buffers = new Map<DrumSampleId, AudioBuffer>();
  private loading = new Map<DrumSampleId, Promise<void>>();
  private preloaded = false;

  async loadDrum(ctx: AudioContext, id: DrumSampleId): Promise<void> {
    if (this.buffers.has(id)) return;
    const inflight = this.loading.get(id);
    if (inflight) return inflight;

    const p = (async () => {
      try {
        const url = `/api/drum-sample?path=${encodeURIComponent(DRUM_SAMPLE_PATHS[id])}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.buffers.set(id, decoded);
      } catch {
        // Ignore network/decode error so synth fallback continues smoothly
      }
    })();

    this.loading.set(id, p);
    return p;
  }

  preloadDrums(ctx: AudioContext): void {
    if (this.preloaded) return;
    this.preloaded = true;
    const ids = Object.keys(DRUM_SAMPLE_PATHS) as DrumSampleId[];
    ids.forEach((id, idx) => {
      window.setTimeout(() => {
        void this.loadDrum(ctx, id);
      }, idx * 45);
    });
  }

  getBuffer(id: DrumSampleId): AudioBuffer | null {
    return this.buffers.get(id) ?? null;
  }
}

export const drumSampleBank = new AvlDrumSampleBank();
