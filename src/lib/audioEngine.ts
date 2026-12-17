"use client";

import { ChannelId, InstrumentPreset, MixState } from "@/types/artwork";
import {
  ALL_CHANNEL_IDS,
  CompiledScore,
  OrchestraStepEvent,
  StepEvent,
} from "./synesthesia";
import {
  drumSampleBank,
  DrumSampleId,
  INSTRUMENT_META,
  sampleBank,
  SampleInstrumentId,
} from "./sampleBank";

const NOTE_OFFSET: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};

function noteToMidi(note: string): number {
  const match = /^([A-G][#b]?)(-?\d)$/.exec(note);
  if (!match) return 69;
  const semi = NOTE_OFFSET[match[1]] ?? 0;
  const oct = Number(match[2]);
  return (oct + 1) * 12 + semi;
}

function noteToFreq(note: string): number {
  return 440 * Math.pow(2, (noteToMidi(note) - 69) / 12);
}

const MAX_VOICES = 28;
const MIN_NOTE_SEC = 0.08;
const HOLD_FADE_SEC = 0.22;

const FADE_IN_CURVE = new Float32Array(9).map((_, i) =>
  Math.sin((i / 8) * (Math.PI / 2))
);
const FADE_OUT_CURVE = new Float32Array(9).map((_, i) =>
  Math.cos((i / 8) * (Math.PI / 2))
);

interface ActiveVoice {
  stop: (fadeSec?: number) => void;
  endTime: number;
}

interface ChannelBus {
  gain: GainNode;
  filter: BiquadFilterNode;
  panner: StereoPannerNode;
}

class ElectronicWebAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private sidechainDuckBus: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private buses: Partial<Record<ChannelId, ChannelBus>> = {};
  private meterPeaks: Record<ChannelId, number> = Object.fromEntries(
    ALL_CHANNEL_IDS.map((id) => [id, 0])
  ) as Record<ChannelId, number>;
  private liveLpf: Record<ChannelId, number> = Object.fromEntries(
    ALL_CHANNEL_IDS.map((id) => [id, 5000])
  ) as Record<ChannelId, number>;
  private liveGain: Record<ChannelId, number> = Object.fromEntries(
    ALL_CHANNEL_IDS.map((id) => [id, 0.7])
  ) as Record<ChannelId, number>;

  private currentScore: CompiledScore | null = null;
  private currentMix: MixState | null = null;
  private onStepCallback: ((step: number, event: StepEvent) => void) | null =
    null;

  private isPlayingState = false;
  private stepCursor = 0;
  private nextStepTime = 0;
  private timerId: number | null = null;
  private activeVoices: ActiveVoice[] = [];
  private lastSynthFreq: number | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: "playback" });
    }
    return this.ctx;
  }

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
  }

  async init(lightMode: boolean, mix: MixState): Promise<void> {
    this.currentMix = mix;
    const ctx = this.ensureContext();
    await this.unlock();

    if (this.masterGain) {
      if (this.analyser) {
        const targetFft = lightMode ? 1024 : 2048;
        if (this.analyser.fftSize !== targetFft) {
          this.analyser.fftSize = targetFft;
        }
      }
      this.applyMixState(mix);
      return;
    }

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.16;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.5;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Parallel non-destructive tap after master compressor/gain for real-time spectrogram
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = lightMode ? 1024 : 2048;
    this.analyser.smoothingTimeConstant = 0.78;
    this.analyser.minDecibels = -90;
    this.analyser.maxDecibels = -10;
    this.masterGain.connect(this.analyser);

    // Sidechain ducking bus: non-drum channels route through here so every Kick punches cleanly through!
    this.sidechainDuckBus = ctx.createGain();
    this.sidechainDuckBus.gain.value = 1.0;
    this.sidechainDuckBus.connect(this.compressor);

    // Tempo-synced dotted-eighth stereo echo + real stereo room/hall ConvolverNode reverb
    if (!lightMode) {
      this.delayNode = ctx.createDelay(1.0);
      this.delayNode.delayTime.value = (60 / mix.bpm) * 0.75;
      this.delayFeedback = ctx.createGain();
      this.delayFeedback.gain.value = 0.28;
      this.delaySend = ctx.createGain();
      this.delaySend.gain.value = mix.delay * 0.38;

      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = "lowpass";
      delayFilter.frequency.value = 1800;

      this.delaySend.connect(this.delayNode);
      this.delayNode.connect(delayFilter);
      delayFilter.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      delayFilter.connect(this.sidechainDuckBus);

      // Stereo acoustic room/hall impulse response (1.2s warm decay, normalized to prevent clipping)
      const irLen = Math.floor(ctx.sampleRate * 1.2);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const chData = irBuf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const decay = Math.pow(1 - i / irLen, 2.8);
          const white = Math.random() * 2 - 1;
          lp = lp * 0.72 + white * 0.28; // warm air damping
          chData[i] = lp * decay * 0.14;
        }
      }
      this.reverbNode = ctx.createConvolver();
      this.reverbNode.buffer = irBuf;

      const reverbFilter = ctx.createBiquadFilter();
      reverbFilter.type = "lowpass";
      reverbFilter.frequency.value = 3200;

      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = mix.reverb * 0.26;

      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(reverbFilter);
      reverbFilter.connect(this.compressor);
    }

    const bufLen = Math.floor(ctx.sampleRate * 0.25);
    this.noiseBuffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const delayTargets = new Set<ChannelId>([
      "melody",
      "harmony",
      "synth",
      "woodwinds",
      "keyboards",
    ]);

    for (const id of ALL_CHANNEL_IDS) {
      const cfg = mix.channels[id];
      if (!cfg) continue;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = cfg.filterFreq;

      const panner = ctx.createStereoPanner();
      panner.pan.value = cfg.pan;

      const gain = ctx.createGain();
      gain.gain.value = cfg.mute ? 0 : cfg.gain;

      filter.connect(panner);
      panner.connect(gain);

      // Rhythm/Percussion go straight to master compressor; melodic orchestra goes through sidechain duck bus!
      if (id === "rhythm" || id === "percussion") {
        gain.connect(this.compressor);
      } else {
        gain.connect(this.sidechainDuckBus);
      }

      if (this.delaySend && delayTargets.has(id)) {
        gain.connect(this.delaySend);
      }
      if (this.reverbSend && id !== "rhythm" && id !== "percussion") {
        gain.connect(this.reverbSend);
      }

      this.buses[id] = { gain, filter, panner };
    }

    this.applyMixState(mix);
    this.preloadActiveInstruments(mix);
  }

  private preloadActiveInstruments(mix: MixState): void {
    if (!this.ctx) return;
    const toLoad = new Set<SampleInstrumentId>(["piano", "violin", "guitar-acoustic", "organ", "bass-electric"]);
    const mapByChannel: Partial<Record<ChannelId, SampleInstrumentId[]>> = {
      bass: ["bass-electric"],
      strings: ["guitar-electric", "guitar-acoustic"],
      synth: [],
      woodwinds: ["piano", "organ"],
      keyboards: ["violin"],
      percussion: ["xylophone", "harp", "contrabass"],
    };
    for (const [chId, list] of Object.entries(mapByChannel) as Array<
      [ChannelId, SampleInstrumentId[]]
    >) {
      const cfg = mix.channels[chId];
      if (cfg && !cfg.mute && cfg.gain > 0.02 && list) {
        for (const inst of list) toLoad.add(inst);
      }
    }
    sampleBank.preloadInstruments(this.ctx, Array.from(toLoad));
    if (!mix.channels.percussion?.mute) {
      drumSampleBank.preloadDrums(this.ctx);
    }
  }

  applyMixState(mix: MixState): void {
    this.currentMix = mix;
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    if (this.delayNode && this.delaySend) {
      this.delayNode.delayTime.setTargetAtTime(
        Math.min(0.9, (60 / mix.bpm) * 0.75),
        now,
        0.05
      );
      this.delaySend.gain.setTargetAtTime(
        Math.min(0.45, mix.delay * 0.38),
        now,
        0.05
      );
    }
    if (this.reverbSend) {
      this.reverbSend.gain.setTargetAtTime(
        Math.min(0.35, mix.reverb * 0.26),
        now,
        0.05
      );
    }

    const anySolo = Object.values(mix.channels).some((c) => c.solo);
    for (const id of Object.keys(mix.channels) as ChannelId[]) {
      const cfg = mix.channels[id];
      const bus = this.buses[id];
      if (!bus) continue;
      const audible = anySolo ? cfg.solo : !cfg.mute;
      bus.gain.gain.setTargetAtTime(audible ? cfg.gain : 0, now, 0.04);
      bus.panner.pan.setTargetAtTime(cfg.pan, now, 0.04);
      bus.filter.frequency.setTargetAtTime(cfg.filterFreq, now, 0.05);
    }
  }

  setScore(
    score: CompiledScore,
    onStep: (step: number, event: StepEvent) => void
  ): void {
    this.currentScore = score;
    this.onStepCallback = onStep;
    if (this.ctx && this.currentMix) {
      this.preloadActiveInstruments(this.currentMix);
    }
  }

  seekToStep(stepIndex: number): void {
    if (!this.currentScore || this.currentScore.steps.length === 0) return;
    const total = this.currentScore.steps.length;
    this.stepCursor = Math.max(0, Math.min(total - 1, Math.floor(stepIndex)));
    const ev = this.currentScore.steps[this.stepCursor];
    if (ev) {
      this.onStepCallback?.(this.stepCursor, ev);
    }
  }

  async play(): Promise<void> {
    if (!this.ctx) return;
    await this.unlock();
    if (this.isPlayingState) return;

    this.isPlayingState = true;
    this.nextStepTime = this.ctx.currentTime + 0.04;
    this.timerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  pause(): void {
    this.isPlayingState = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.stopAllVoices(0.08);
  }

  stop(): void {
    this.pause();
    this.stepCursor = 0;
    this.lastSynthFreq = null;
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.analyser;
  }

  getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  getFrequencyBinCount(): number {
    return this.analyser?.frequencyBinCount ?? 0;
  }

  fillFrequencyData(target: Uint8Array<ArrayBuffer>): void {
    if (!this.analyser) {
      target.fill(0);
      return;
    }
    this.analyser.getByteFrequencyData(target);
  }

  dispose(): void {
    this.stop();
    try {
      this.analyser?.disconnect();
      this.masterGain?.disconnect();
      this.compressor?.disconnect();
      this.sidechainDuckBus?.disconnect();
      this.delaySend?.disconnect();
      this.delayNode?.disconnect();
      this.delayFeedback?.disconnect();
      this.reverbSend?.disconnect();
      this.reverbNode?.disconnect();
      for (const bus of Object.values(this.buses)) {
        bus?.filter.disconnect();
        bus?.panner.disconnect();
        bus?.gain.disconnect();
      }
    } catch {
      // ignore disconnect errors during teardown
    }
    this.analyser = null;
    this.masterGain = null;
    this.compressor = null;
    this.sidechainDuckBus = null;
    this.delaySend = null;
    this.delayNode = null;
    this.delayFeedback = null;
    this.reverbSend = null;
    this.reverbNode = null;
    this.buses = {};
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }

  private stopAllVoices(fadeSec = 0.06): void {
    for (const v of this.activeVoices) {
      v.stop(fadeSec);
    }
    this.activeVoices = [];
  }

  private schedulerTick(): void {
    if (!this.ctx || !this.isPlayingState || !this.currentScore) return;
    const steps = this.currentScore.steps;
    if (steps.length === 0) return;

    const bpm = this.currentMix?.bpm ?? 118;
    const stepSec = 60 / bpm / 4; // 16th-note electronic grid

    while (this.nextStepTime < this.ctx.currentTime + 0.1) {
      const idx = this.stepCursor % steps.length;
      const event = steps[idx];
      if (event) {
        this.triggerStep(event, this.nextStepTime, stepSec);
        const delayMs = Math.max(
          0,
          (this.nextStepTime - this.ctx.currentTime) * 1000
        );
        window.setTimeout(() => {
          if (this.isPlayingState) {
            this.onStepCallback?.(idx, event);
          }
        }, delayMs);
      }
      this.nextStepTime += stepSec;
      this.stepCursor = (idx + 1) % steps.length;
    }
  }

  private playSynthNote(
    busId: ChannelId,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
    attack = 0.008,
    filterSweepStart?: number,
    filterSweepEnd?: number,
    resonance = 1.8,
    detuneCents = 0,
    panOffset = 0,
    vibratoDepthCents = 0,
    vibratoRateHz = 5.2
  ): void {
    if (!this.ctx) return;
    const bus = this.buses[busId];
    if (!bus) return;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    if (detuneCents !== 0) {
      osc.detune.setValueAtTime(detuneCents, time);
    }

    let lfoOsc: OscillatorNode | null = null;
    let lfoGain: GainNode | null = null;
    if (vibratoDepthCents > 0 && duration > 0.16) {
      lfoOsc = this.ctx.createOscillator();
      lfoGain = this.ctx.createGain();
      lfoOsc.type = "sine";
      lfoOsc.frequency.setValueAtTime(vibratoRateHz, time);
      lfoGain.gain.setValueAtTime(0, time);
      lfoGain.gain.linearRampToValueAtTime(vibratoDepthCents, time + Math.min(0.18, duration * 0.35));
      lfoOsc.connect(lfoGain);
      lfoGain.connect(osc.detune);
      lfoOsc.start(time);
      lfoOsc.stop(time + duration + 0.06);
    }

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + attack);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, peakGain * 0.32), time + duration * 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.03);

    let lastNode: AudioNode = osc;
    let extraFilter: BiquadFilterNode | null = null;
    let extraPan: StereoPannerNode | null = null;

    if (filterSweepStart && filterSweepEnd) {
      extraFilter = this.ctx.createBiquadFilter();
      extraFilter.type = "lowpass";
      extraFilter.Q.value = resonance;
      extraFilter.frequency.setValueAtTime(filterSweepStart, time);
      extraFilter.frequency.exponentialRampToValueAtTime(
        Math.max(110, filterSweepEnd),
        time + Math.min(duration * 0.9, 0.38)
      );
      lastNode.connect(extraFilter);
      lastNode = extraFilter;
    }

    lastNode.connect(env);
    lastNode = env;

    if (panOffset !== 0) {
      extraPan = this.ctx.createStereoPanner();
      extraPan.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, panOffset)), time);
      lastNode.connect(extraPan);
      lastNode = extraPan;
    }

    lastNode.connect(bus.filter);
    osc.start(time);
    osc.stop(time + duration + 0.06);

    osc.onended = () => {
      osc.disconnect();
      lfoOsc?.disconnect();
      lfoGain?.disconnect();
      extraFilter?.disconnect();
      env.disconnect();
      extraPan?.disconnect();
    };

    this.meterPeaks[busId] = Math.min(1, peakGain * 2.6);
  }

  private triggerPunchyKick(
    time: number,
    velocity: number,
    accent: boolean,
    busId: "rhythm" | "percussion" = "rhythm"
  ): void {
    const bus = this.buses[busId];
    if (!this.ctx || !bus) return;
    const dest = bus.filter;
    const level = velocity * (accent ? 0.82 : 0.68);

    // 1. Sub & Chest Body (170Hz -> 48Hz sine)
    const bodyOsc = this.ctx.createOscillator();
    const bodyEnv = this.ctx.createGain();
    bodyOsc.type = "sine";
    bodyOsc.frequency.setValueAtTime(170, time);
    bodyOsc.frequency.exponentialRampToValueAtTime(62, time + 0.045);
    bodyOsc.frequency.exponentialRampToValueAtTime(46, time + 0.18);

    bodyEnv.gain.setValueAtTime(0.0001, time);
    bodyEnv.gain.linearRampToValueAtTime(level, time + 0.003);
    bodyEnv.gain.exponentialRampToValueAtTime(level * 0.55, time + 0.08);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);

    bodyOsc.connect(bodyEnv);
    bodyEnv.connect(dest);
    bodyOsc.start(time);
    bodyOsc.stop(time + 0.3);

    // 2. Mid-Punch Transient (triangle 520Hz -> 85Hz so kick cuts through laptop/phone speakers!)
    const punchOsc = this.ctx.createOscillator();
    const punchEnv = this.ctx.createGain();
    punchOsc.type = "triangle";
    punchOsc.frequency.setValueAtTime(520, time);
    punchOsc.frequency.exponentialRampToValueAtTime(85, time + 0.026);

    punchEnv.gain.setValueAtTime(0.0001, time);
    punchEnv.gain.linearRampToValueAtTime(level * 0.55, time + 0.002);
    punchEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    punchOsc.connect(punchEnv);
    punchEnv.connect(dest);
    punchOsc.start(time);
    punchOsc.stop(time + 0.055);

    bodyOsc.onended = () => {
      bodyOsc.disconnect();
      bodyEnv.disconnect();
    };
    punchOsc.onended = () => {
      punchOsc.disconnect();
      punchEnv.disconnect();
    };

    // 3. Real Electronic Sidechain Pump on synths/bass when kick hits!
    const anySolo = this.currentMix
      ? Object.values(this.currentMix.channels).some((c) => c.solo)
      : false;
    const rhythmCh = this.currentMix?.channels[busId];
    const rhythmAudible = rhythmCh
      ? anySolo
        ? rhythmCh.solo
        : !rhythmCh.mute && rhythmCh.gain > 0.05
      : true;

    const sidechainDepth = this.currentMix?.sidechainDepth ?? 0.58;
    const duckGain = Math.max(0.25, 1 - 0.58 * sidechainDepth);

    if (this.sidechainDuckBus && rhythmAudible && sidechainDepth > 0.02) {
      const g = this.sidechainDuckBus.gain;
      g.cancelScheduledValues(time);
      g.setValueAtTime(1.0, time);
      g.linearRampToValueAtTime(duckGain, time + 0.012);
      g.exponentialRampToValueAtTime(1.0, time + 0.19);
    }

    this.meterPeaks[busId] = Math.min(1, level * 1.2);
  }

  private triggerNoiseBurst(
    busId: ChannelId,
    time: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    peak: number,
    decay: number
  ): void {
    const bus = this.buses[busId];
    if (!this.ctx || !this.noiseBuffer || !bus) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.value = freq;
    flt.Q.value = q;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(peak, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    src.connect(flt);
    flt.connect(env);
    env.connect(bus.filter);
    src.start(time);
    src.stop(time + decay + 0.01);
    src.onended = () => {
      src.disconnect();
      flt.disconnect();
      env.disconnect();
    };
  }

  private resolveSampleInstrument(
    kind: OrchestraStepEvent["kind"],
    lightness: number,
    saturation: number
  ): SampleInstrumentId {
    switch (kind) {
      case "bass":
        return "bass-electric";
      case "strings":
        // Verdi/Smeraldo -> solo Chitarra elettrica o acustica
        return saturation > 56 || lightness > 55 ? "guitar-electric" : "guitar-acoustic";
      case "woodwinds":
        // Ciani/Azzurri/Blu -> Piano elettrico e Organo
        return lightness < 42 || saturation < 38 ? "organ" : "piano";
      case "keyboards":
        // Gialli -> Violino
        return "violin";
      case "percussion":
        if (lightness < 34) return "contrabass";
        if (lightness > 66) return "xylophone";
        return "harp";
      default:
        return "piano";
    }
  }

  private playKarplusStrongNote(
    busId: ChannelId,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
    bright: boolean,
    panOffset = 0
  ): void {
    if (!this.ctx) return;
    const bus = this.buses[busId];
    if (!bus) return;

    const sr = this.ctx.sampleRate;
    const len = Math.max(256, Math.floor(sr * Math.min(2.4, Math.max(0.25, duration))));
    const delaySamples = Math.max(2, Math.round(sr / Math.max(30, freq)));
    const buf = this.ctx.createBuffer(1, len, sr);
    const out = buf.getChannelData(0);

    // Seed delay line with filtered noise burst
    const ring = new Float32Array(delaySamples);
    let lp = 0;
    for (let i = 0; i < delaySamples; i++) {
      const white = Math.random() * 2 - 1;
      lp = lp * (bright ? 0.35 : 0.65) + white * (bright ? 0.65 : 0.35);
      ring[i] = lp;
    }

    const damp = bright ? 0.996 : 0.992;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const idx = i % delaySamples;
      const cur = ring[idx];
      out[i] = cur;
      const nextVal = ((cur + prev) * 0.5) * damp;
      prev = cur;
      ring[idx] = nextVal;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(peakGain, time);
    env.gain.setTargetAtTime(0.0001, time + Math.max(0.08, duration * 0.8), 0.14);

    if (panOffset !== 0) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, panOffset)), time);
      src.connect(env);
      env.connect(panner);
      panner.connect(bus.filter);
      src.onended = () => {
        src.disconnect();
        env.disconnect();
        panner.disconnect();
      };
    } else {
      src.connect(env);
      env.connect(bus.filter);
      src.onended = () => {
        src.disconnect();
        env.disconnect();
      };
    }

    src.start(time);
    src.stop(time + duration + 0.35);
    this.meterPeaks[busId] = Math.min(1, peakGain * 1.4);
  }

  private playSampledNote(
    busId: ChannelId,
    inst: SampleInstrumentId,
    note: string,
    time: number,
    duration: number,
    velocity: number,
    panOffset = 0,
    gainScale = 1
  ): boolean {
    if (!this.ctx) return false;
    const bus = this.buses[busId];
    if (!bus) return false;

    const midi = noteToMidi(note);
    const match = sampleBank.getNearestSample(inst, midi);
    if (!match) {
      void sampleBank.loadInstrument(this.ctx, inst);
      return false;
    }

    const { entry, playbackRate } = match;
    const meta = INSTRUMENT_META[inst];
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const startTime = Math.max(now, time);
    const holdDur = Math.max(MIN_NOTE_SEC, duration);
    const isPercBus = busId === "percussion" || busId === "rhythm";
    const releaseDur = isPercBus ? meta.release : Math.max(meta.release, 0.78);
    const attackDur = isPercBus ? meta.attack : Math.max(0.018, meta.attack);
    const stopTime = startTime + holdDur;
    const endTime = stopTime + releaseDur + 0.06;

    // Enforce 28-voice polyphony ceiling (like goons-piano-lite)
    this.activeVoices = this.activeVoices.filter((v) => v.endTime > now);
    while (this.activeVoices.length >= MAX_VOICES) {
      const oldest = this.activeVoices.shift();
      oldest?.stop(0.05);
    }

    const vel = Math.max(0.05, Math.min(1, velocity));
    const peakGain = Math.min(
      0.75,
      Math.pow(vel, 1.6) * entry.normGain * meta.gainMul * gainScale * 0.42
    );

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.4;
    filter.frequency.setValueAtTime(
      Math.min(meta.maxCutoff, 900 + 11000 * Math.pow(vel, 1.4)),
      startTime
    );

    const env = ctx.createGain();
    if (attackDur > 0.008) {
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peakGain, startTime + attackDur);
    } else {
      env.gain.setValueAtTime(peakGain, startTime);
    }
    env.gain.setTargetAtTime(0.0001, stopTime, releaseDur / 3.2);

    let lastNode: AudioNode = filter;
    filter.connect(env);
    lastNode = env;

    let panner: StereoPannerNode | null = null;
    if (panOffset !== 0) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, panOffset)), startTime);
      lastNode.connect(panner);
      lastNode = panner;
    }
    lastNode.connect(bus.filter);

    const sources: AudioBufferSourceNode[] = [];
    const loopGains: GainNode[] = [];
    let stopped = false;

    const spawnSegment = (
      segStart: number,
      offsetSec: number,
      isFirst: boolean,
      segEnd: number
    ) => {
      if (stopped || segStart >= stopTime + releaseDur) return;
      const src = ctx.createBufferSource();
      src.buffer = entry.buffer;
      src.playbackRate.setValueAtTime(playbackRate, segStart);

      const lg = ctx.createGain();
      const crossfadeDur = Math.min(HOLD_FADE_SEC, (segEnd - segStart) * 0.4);

      if (!isFirst && crossfadeDur > 0.02) {
        lg.gain.setValueCurveAtTime(FADE_IN_CURVE, segStart, crossfadeDur);
      } else {
        lg.gain.setValueAtTime(1, segStart);
      }

      if (meta.hold && segEnd < stopTime) {
        const fadeOutStart = Math.max(segStart + 0.01, segEnd - crossfadeDur);
        lg.gain.setValueCurveAtTime(FADE_OUT_CURVE, fadeOutStart, crossfadeDur);
      }

      src.connect(lg);
      lg.connect(filter);
      src.start(segStart, Math.min(entry.buffer.duration - 0.05, Math.max(0, offsetSec)));
      const srcStop = Math.min(endTime, segEnd + (meta.hold && segEnd < stopTime ? 0.02 : releaseDur));
      src.stop(srcStop);
      sources.push(src);
      loopGains.push(lg);
    };

    const bodyAvailable = (entry.holdEnd - entry.onsetOffset) / playbackRate;
    const loopAvailable = (entry.holdEnd - entry.holdStart) / playbackRate;

    if (meta.hold && holdDur > bodyAvailable && loopAvailable > 0.28) {
      let cursor = startTime + bodyAvailable;
      spawnSegment(startTime, entry.onsetOffset, true, cursor);
      let safety = 0;
      while (cursor < stopTime && safety < 16) {
        const segStart = Math.max(startTime, cursor - HOLD_FADE_SEC);
        const nextCursor = segStart + loopAvailable;
        spawnSegment(segStart, entry.holdStart, false, nextCursor);
        cursor = nextCursor;
        safety++;
      }
    } else {
      spawnSegment(startTime, entry.onsetOffset, true, stopTime);
    }

    const cleanupTimeout = window.setTimeout(() => {
      for (const s of sources) s.disconnect();
      for (const g of loopGains) g.disconnect();
      filter.disconnect();
      env.disconnect();
      panner?.disconnect();
    }, Math.max(100, (endTime - now + 0.15) * 1000));

    const voice: ActiveVoice = {
      endTime,
      stop: (fadeSec = 0.05) => {
        if (stopped) return;
        stopped = true;
        const t = ctx.currentTime;
        env.gain.cancelScheduledValues(t);
        env.gain.setTargetAtTime(0.0001, t, Math.max(0.01, fadeSec / 3));
        for (const s of sources) {
          try {
            s.stop(t + fadeSec + 0.04);
          } catch {
            // already stopped
          }
        }
        window.clearTimeout(cleanupTimeout);
      },
    };
    this.activeVoices.push(voice);
    this.meterPeaks[busId] = Math.min(1, vel * meta.gainMul * 0.9);
    return true;
  }

  private triggerOrchestraEvent(
    ev: OrchestraStepEvent,
    time: number,
    _stepDur: number
  ): void {
    const busId = ev.channel;
    const humanize = (rangeSec = 0.008) => (Math.random() - 0.5) * 2 * rangeSec;
    const velHuman = ev.velocity * (0.93 + Math.random() * 0.12);

    if (ev.kind === "percussion") {
      if (ev.pitchedPerc && ev.note) {
        const percInst = this.resolveSampleInstrument("percussion", ev.lightness, ev.saturation);
        if (!this.playSampledNote("percussion", percInst, ev.note, time, ev.durationSec, velHuman * 0.85, ev.panOffset)) {
          this.playSynthNote("percussion", noteToFreq(ev.note), time, ev.durationSec, velHuman * 0.2, "triangle", 0.004);
        }
        return;
      }

      const d = ev.drumParts;
      if (!d) return;

      const isDrumPad = this.currentMix?.drumMode === "drumpad";

      if (isDrumPad) {
        // DRUMPAD (Electronic 808/909 pads — balanced gain)
        if (d.cassa) {
          this.playSynthNote("percussion", 135, time, 0.34, velHuman * 0.52, "sine", 0.002, 2400, 36, 1.5);
          this.playSynthNote("percussion", 280, time, 0.035, velHuman * 0.25, "triangle", 0.001, 2200, 75, 1.2);
          this.meterPeaks.percussion = Math.min(1, velHuman * 0.85);
        }
        if (d.kick) {
          this.playSynthNote("percussion", 240, time, 0.06, velHuman * 0.34, "sine", 0.001, 2800, 68, 1.8);
        }
        if (d.snare) {
          const t = time + humanize(0.003);
          this.playSynthNote("percussion", 220, t, 0.08, velHuman * 0.24, "sine", 0.001, 1400, 120, 1.4);
          this.triggerNoiseBurst("percussion", t, "bandpass", 1600, 1.2, velHuman * 0.2, 0.14);
        }
        if (d.rimshot) {
          this.playSynthNote("percussion", 920, time, 0.025, velHuman * 0.26, "square", 0.001, 2800, 480, 1.8);
        }
        if (d.sideStick) {
          this.playSynthNote("percussion", 1180, time, 0.022, velHuman * 0.22, "triangle", 0.001, 3200, 820, 2.0);
        }
        if (d.tomHigh) {
          this.playSynthNote("percussion", 290, time, 0.16, velHuman * 0.3, "sine", 0.002, 900, 140, 1.6);
        }
        if (d.tomMid) {
          this.playSynthNote("percussion", 200, time, 0.18, velHuman * 0.32, "sine", 0.002, 720, 96, 1.6);
        }
        if (d.tomFloor) {
          this.playSynthNote("percussion", 130, time, 0.22, velHuman * 0.36, "sine", 0.002, 520, 58, 1.7);
        }
        if (d.hat || d.openHat || d.pedalHat) {
          const t = time + humanize(0.003);
          const freq = d.openHat ? 6200 : d.pedalHat ? 8200 : 7400;
          const decay = d.openHat ? 0.22 : d.pedalHat ? 0.025 : 0.038;
          const peak = velHuman * (d.openHat ? 0.095 : d.pedalHat ? 0.045 : 0.055);
          this.triggerNoiseBurst("percussion", t, "highpass", freq, 0.8, peak, decay);
        }
        if (d.crash) {
          this.triggerNoiseBurst("percussion", time, "highpass", 4200, 0.6, velHuman * 0.15, 0.52);
        }
        if (d.ride || d.rideBell) {
          this.playSynthNote("percussion", 1920, time, 0.18, velHuman * 0.1, "square", 0.001, 4800, 1920, 1.1);
        }
        if (d.splash) {
          this.triggerNoiseBurst("percussion", time, "highpass", 6200, 0.8, velHuman * 0.12, 0.2);
        }
        if (d.cowbell) {
          this.playSynthNote("percussion", 540, time, 0.14, velHuman * 0.16, "square", 0.001, 2200, 540, 1.4);
          this.playSynthNote("percussion", 800, time, 0.13, velHuman * 0.14, "square", 0.001);
        }
        if (d.tambourine) {
          this.triggerNoiseBurst("percussion", time, "bandpass", 6800, 1.4, velHuman * 0.075, 0.07);
        }
        return;
      }

      // BATTERIA (Acoustic AVL Drumkits .wav samples, with seamless synth fallback while loading)
      const playAcousticHit = (
        id: DrumSampleId,
        hitTime: number,
        gainLevel: number,
        playbackRate = 1
      ): boolean => {
        if (!this.ctx) return false;
        const bus = this.buses.percussion;
        if (!bus) return false;
        const buf = drumSampleBank.getBuffer(id);
        if (!buf) {
          void drumSampleBank.loadDrum(this.ctx, id);
          return false;
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        if (playbackRate !== 1) {
          src.playbackRate.setValueAtTime(playbackRate, hitTime);
        }
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(Math.min(1.1, Math.max(0.02, gainLevel)), hitTime);
        src.connect(g);
        g.connect(bus.filter);
        src.start(hitTime);
        src.onended = () => {
          src.disconnect();
          g.disconnect();
        };
        this.meterPeaks.percussion = Math.min(
          1,
          Math.max(this.meterPeaks.percussion, gainLevel * 0.9)
        );
        return true;
      };

      const triggerSidechainOnly = (hitTime: number) => {
        const anySolo = this.currentMix
          ? Object.values(this.currentMix.channels).some((c) => c.solo)
          : false;
        const percCh = this.currentMix?.channels.percussion;
        const audible = percCh
          ? anySolo
            ? percCh.solo
            : !percCh.mute && percCh.gain > 0.05
          : true;
        const sidechainDepth = this.currentMix?.sidechainDepth ?? 0.3;
        const duckGain = Math.max(0.25, 1 - 0.58 * sidechainDepth);
        if (this.sidechainDuckBus && audible && sidechainDepth > 0.02) {
          const g = this.sidechainDuckBus.gain;
          g.cancelScheduledValues(hitTime);
          g.setValueAtTime(1.0, hitTime);
          g.linearRampToValueAtTime(duckGain, hitTime + 0.012);
          g.exponentialRampToValueAtTime(1.0, hitTime + 0.19);
        }
      };

      if (d.cassa) {
        if (playAcousticHit("kick", time, velHuman * (d.kickAccent ? 0.66 : 0.54))) {
          triggerSidechainOnly(time);
        } else {
          this.triggerPunchyKick(time, velHuman * 0.75, Boolean(d.kickAccent), "percussion");
        }
      }
      if (d.kick) {
        if (!playAcousticHit("kick", time, velHuman * 0.38, 1.12)) {
          this.playSynthNote("percussion", 210, time, 0.075, velHuman * 0.3, "triangle", 0.002, 2200, 90, 1.4);
        }
      }
      if (d.snare) {
        const t = time + humanize(0.004);
        if (!playAcousticHit("snare", t, velHuman * 0.5)) {
          this.playSynthNote("percussion", 180, t, 0.1, velHuman * 0.24, "triangle", 0.002, 1100, 140, 1.2);
          this.triggerNoiseBurst("percussion", t, "bandpass", 1850, 0.9, velHuman * 0.18, 0.15);
        }
      }
      if (d.rimshot && !playAcousticHit("rimshot", time, velHuman * 0.4)) {
        this.playSynthNote("percussion", 420, time, 0.045, velHuman * 0.2, "triangle", 0.001, 3200, 220, 2.2);
        this.triggerNoiseBurst("percussion", time, "bandpass", 3100, 1.6, velHuman * 0.12, 0.05);
      }
      if (d.sideStick && !playAcousticHit("sideStick", time, velHuman * 0.36)) {
        this.playSynthNote("percussion", 780, time, 0.032, velHuman * 0.18, "triangle", 0.001, 2400, 620, 2.5);
      }
      if (d.tomHigh && !playAcousticHit("tomHigh", time, velHuman * 0.46)) {
        this.playSynthNote("percussion", 240, time, 0.14, velHuman * 0.22, "sine", 0.002, 680, 135, 1.4);
      }
      if (d.tomMid && !playAcousticHit("tomMid", time, velHuman * 0.48)) {
        this.playSynthNote("percussion", 170, time, 0.16, velHuman * 0.24, "sine", 0.002, 540, 98, 1.4);
      }
      if (d.tomFloor && !playAcousticHit("tomFloor", time, velHuman * 0.52)) {
        this.playSynthNote("percussion", 115, time, 0.2, velHuman * 0.26, "sine", 0.003, 400, 62, 1.5);
      }
      if (d.openHat) {
        const t = time + humanize(0.005);
        if (!playAcousticHit("openHat", t, velHuman * 0.32)) {
          this.triggerNoiseBurst("percussion", t, "highpass", 4800, 0.6, velHuman * 0.07, 0.18);
        }
      } else if (d.pedalHat) {
        const t = time + humanize(0.005);
        if (!playAcousticHit("pedalHat", t, velHuman * 0.28)) {
          this.triggerNoiseBurst("percussion", t, "highpass", 6400, 0.6, velHuman * 0.035, 0.03);
        }
      } else if (d.hat) {
        const t = time + humanize(0.005);
        if (!playAcousticHit("hat", t, velHuman * 0.3)) {
          this.triggerNoiseBurst("percussion", t, "highpass", 5800, 0.6, velHuman * 0.042, 0.045);
        }
      }
      if (d.crash && !playAcousticHit("crash", time, velHuman * 0.34)) {
        this.triggerNoiseBurst("percussion", time, "highpass", 3400, 0.5, velHuman * 0.12, 0.65);
      }
      if (d.ride && !playAcousticHit("ride", time, velHuman * 0.3)) {
        this.triggerNoiseBurst("percussion", time, "bandpass", 4600, 1.1, velHuman * 0.06, 0.35);
      }
      if (d.rideBell && !playAcousticHit("rideBell", time, velHuman * 0.34)) {
        this.playSynthNote("percussion", 2450, time, 0.28, velHuman * 0.09, "sine", 0.001);
        this.playSynthNote("percussion", 3680, time, 0.18, velHuman * 0.04, "triangle", 0.001);
      }
      if (d.splash && !playAcousticHit("splash", time, velHuman * 0.32)) {
        this.triggerNoiseBurst("percussion", time, "highpass", 5200, 0.7, velHuman * 0.09, 0.25);
      }
      if (d.cowbell && !playAcousticHit("cowbell", time, velHuman * 0.32)) {
        this.playSynthNote("percussion", 560, time, 0.12, velHuman * 0.1, "square", 0.001, 1800, 560, 1.2);
        this.playSynthNote("percussion", 845, time, 0.11, velHuman * 0.09, "triangle", 0.001);
      }
      if (d.tambourine && !playAcousticHit("tambourine", time + humanize(0.004), velHuman * 0.3)) {
        this.triggerNoiseBurst("percussion", time + humanize(0.004), "highpass", 7400, 0.8, velHuman * 0.048, 0.09);
      }
      return;
    }

    const noteList = ev.notes && ev.notes.length > 0 ? ev.notes : ev.note ? [ev.note] : [];
    const chordScale = 1 / Math.sqrt(Math.max(1, noteList.length));

    // Sintetizzatori (Rossi/Arancioni/Magenta) — modello Theremin (djgoons.com/it/suonare/theremin):
    // Sine/Triangle puro + Vibrato LFO 5.5 Hz (14 cents) + Glide/Portamento morbido
    if (ev.kind === "synth") {
      const style = ev.synthStyle ?? "pad";
      const wave: OscillatorType =
        style === "lead" || ev.saturation > 64 ? "triangle" : "sine";
      const baseVel = velHuman * chordScale * (style === "pad" ? 0.22 : 0.26);
      const atk = style === "pad" ? 0.14 : 0.045;
      const synthDur = ev.durationSec * 1.45;
      const vibratoDepth = style === "pad" ? 18 : 14;
      const vibratoRate = 5.5;

      if (noteList.length === 1 && this.ctx && this.buses[busId]) {
        const targetFreq = noteToFreq(noteList[0]);
        const bus = this.buses[busId]!;
        const startFreq = this.lastSynthFreq ?? targetFreq;
        this.lastSynthFreq = targetFreq;

        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();

        osc.type = wave;
        osc.frequency.setValueAtTime(startFreq, time);
        if (startFreq !== targetFreq) {
          osc.frequency.setTargetAtTime(targetFreq, time, 0.016); // ~48ms smooth Theremin glide
        }

        lfo.type = "sine";
        lfo.frequency.setValueAtTime(vibratoRate, time);
        lfoGain.gain.setValueAtTime(vibratoDepth, time);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.detune);

        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(baseVel, time + atk);
        env.gain.setTargetAtTime(0.0001, time + Math.max(atk + 0.04, synthDur), 0.12);

        if (ev.panOffset !== 0) {
          const panner = this.ctx.createStereoPanner();
          panner.pan.setValueAtTime(Math.max(-0.9, Math.min(0.9, ev.panOffset)), time);
          osc.connect(env);
          env.connect(panner);
          panner.connect(bus.filter);
          osc.onended = () => {
            osc.disconnect();
            lfo.disconnect();
            lfoGain.disconnect();
            env.disconnect();
            panner.disconnect();
          };
        } else {
          osc.connect(env);
          env.connect(bus.filter);
          osc.onended = () => {
            osc.disconnect();
            lfo.disconnect();
            lfoGain.disconnect();
            env.disconnect();
          };
        }

        osc.start(time);
        lfo.start(time);
        const stopAt = time + synthDur + 0.45;
        osc.stop(stopAt);
        lfo.stop(stopAt);
        this.meterPeaks[busId] = Math.min(1, baseVel * 1.8);
        return;
      }

      noteList.forEach((n, idx) => {
        const freq = noteToFreq(n);
        const t = time + idx * 0.008 + humanize(0.004);
        this.playSynthNote(
          busId,
          freq,
          t,
          synthDur,
          baseVel,
          wave,
          atk,
          undefined,
          undefined,
          1,
          0,
          ev.panOffset,
          vibratoDepth,
          vibratoRate
        );
      });
      return;
    }

    const inst = this.resolveSampleInstrument(ev.kind, ev.lightness, ev.saturation);

    let allOk = noteList.length > 0;
    const strumDelay = ev.kind === "strings" && noteList.length > 1 ? 0.018 : 0.006;
    noteList.forEach((n, idx) => {
      const t = time + idx * strumDelay + humanize(0.005);
      const ok = this.playSampledNote(
        busId,
        inst,
        n,
        t,
        ev.durationSec,
        velHuman * 0.92,
        ev.panOffset,
        chordScale
      );
      allOk = allOk && ok;
    });
    if (allOk) return;

    // Fallback while sample buffers download: Karplus-Strong for plucked guitar/bass, clean triangle otherwise
    const fbVel = velHuman * 0.2 * chordScale;
    if (ev.kind === "strings" || ev.kind === "bass") {
      const bright = ev.kind === "strings" && ev.saturation > 56;
      for (const n of noteList) {
        this.playKarplusStrongNote(busId, noteToFreq(n), time, ev.durationSec, fbVel, bright, ev.panOffset);
      }
      return;
    }
    const atk = ev.kind === "woodwinds" ? 0.055 : 0.006;
    for (const n of noteList) {
      this.playSynthNote(busId, noteToFreq(n), time, ev.durationSec, fbVel * 0.8, "triangle", atk, undefined, undefined, 1, 0, ev.panOffset);
    }
  }

  private triggerStep(
    event: StepEvent,
    time: number,
    stepDur: number
  ): void {
    const mix = this.currentMix;
    if (!mix) return;

    if (event.colAutoLpf !== undefined) {
      for (const id of ALL_CHANNEL_IDS) {
        const bus = this.buses[id];
        const cfg = mix.channels[id];
        if (!bus || !cfg) continue;
        // Bypass colAutoLpf on percussion/rhythm so kick attack, snare, and hats stay crisp on dark paintings
        if (id === "percussion" || id === "rhythm") {
          bus.filter.frequency.setTargetAtTime(cfg.filterFreq, time, 0.045);
          this.liveLpf[id] = cfg.filterFreq;
          continue;
        }
        const cap = cfg.filterFreq;
        const scaled = id === "bass" ? Math.round(event.colAutoLpf * 0.45) : event.colAutoLpf;
        const targetLpf = Math.max(250, Math.min(cap, scaled));
        bus.filter.frequency.setTargetAtTime(targetLpf, time, 0.045);
        this.liveLpf[id] = targetLpf;
      }
    }

    // Dynamic Gain of all 6 lines driven live by the Waveform IRE bands
    if (event.colWaveformBands) {
      const wf = event.colWaveformBands;
      const anySolo = Object.values(mix.channels).some((c) => c.solo);
      for (const id of ALL_CHANNEL_IDS) {
        const bus = this.buses[id];
        const cfg = mix.channels[id];
        if (!bus || !cfg) continue;
        const audible = anySolo ? cfg.solo : !cfg.mute;
        if (!audible) continue;

        let wfScale = 1;
        if (id === "percussion" || id === "rhythm") {
          wfScale = 0.55 + wf.low * 0.25 + wf.mid * 0.2 + wf.high * 0.35 + wf.spread * 0.25;
        } else if (id === "bass") {
          wfScale = 0.48 + wf.low * 0.7 + wf.spread * 0.18;
        } else if (id === "strings") {
          wfScale = 0.5 + wf.mid * 0.55 + wf.spread * 0.22;
        } else if (id === "synth") {
          wfScale = 0.5 + wf.mid * 0.3 + wf.high * 0.42 + wf.spread * 0.2;
        } else if (id === "woodwinds") {
          wfScale = 0.5 + wf.mid * 0.45 + wf.mean * 0.3;
        } else if (id === "keyboards") {
          wfScale = 0.48 + wf.high * 0.68 + wf.mean * 0.2;
        }
        const targetGain = Math.min(1.25, cfg.gain * wfScale);
        bus.gain.gain.setTargetAtTime(targetGain, time, 0.055);
        this.liveGain[id] = targetGain;
      }
    }

    if (event.orchestra && event.orchestra.length > 0) {
      for (const orchEv of event.orchestra) {
        this.triggerOrchestraEvent(orchEv, time, stepDur);
      }
      return;
    }

    // 1. Electronic Kick, Clap, Open Hat & Shaker (Whites & Highlights)
    if (event.rhythm && this.ctx && this.buses.rhythm) {
      if (event.rhythm.kick) {
        this.triggerPunchyKick(time, event.rhythm.velocity, event.rhythm.kickAccent);
      }

      if (event.rhythm.clap && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1550;
        bp.Q.value = 1.3;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(event.rhythm.velocity * 0.24, time);
        env.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
        src.connect(bp);
        bp.connect(env);
        env.connect(this.buses.rhythm.filter);
        src.start(time);
        src.stop(time + 0.15);
        src.onended = () => {
          src.disconnect();
          bp.disconnect();
          env.disconnect();
        };
      }

      if ((event.rhythm.openHat || event.rhythm.hat || event.rhythm.shaker) && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = event.rhythm.openHat
          ? 5800
          : event.rhythm.hat
          ? 7000
          : 9200;
        const decay = event.rhythm.openHat ? 0.13 : 0.048;
        const peak =
          event.rhythm.velocity *
          (event.rhythm.openHat ? 0.13 : event.rhythm.hat ? 0.075 : 0.05);
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(peak, time);
        env.gain.exponentialRampToValueAtTime(0.0001, time + decay);
        src.connect(hp);
        hp.connect(env);
        env.connect(this.buses.rhythm.filter);
        src.start(time);
        src.stop(time + decay + 0.01);
        src.onended = () => {
          src.disconnect();
          hp.disconnect();
          env.disconnect();
        };
      }
    }

    // 2. Melodic & Rhythmic Bassline (Colors + Blacks)
    if (event.strings) {
      const dur = Math.max(stepDur * 0.9, stepDur * event.strings.durationSteps * 0.92);
      const vel = event.strings.velocity * 0.3;
      const freq = noteToFreq(event.strings.note);
      const subFreq = noteToFreq(event.strings.subNote);
      const q = event.strings.accent ? 4.8 : 2.8;

      // Resonant sawtooth character layer (makes dark color changes clearly audible!)
      this.playSynthNote(
        "strings",
        freq,
        time,
        dur,
        vel * 0.85,
        "sawtooth",
        0.005,
        event.strings.cutoff,
        140,
        q
      );
      // Solid sub-bass foundation layer
      this.playSynthNote(
        "strings",
        subFreq,
        time,
        dur,
        vel * 0.75,
        "sine",
        0.006
      );
    }

    // 3. Lead / Arpeggiator (Dynamic phrasing, filter & stereo motion)
    if (event.melody) {
      const inst: InstrumentPreset = mix.channels.melody.instrument;
      const freq = noteToFreq(event.melody.note);
      const dur = event.melody.durationSec;
      const vel = event.melody.velocity * 0.17;
      const pan = event.melody.panOffset;

      if (inst === "marimba") {
        // Crystalline FM-like Sub/Glass Bell (fundamental + 3x harmonic)
        this.playSynthNote("melody", freq, time, dur * 0.8, vel, "sine", 0.003, undefined, undefined, 1, 0, pan);
        this.playSynthNote("melody", freq * 3, time, dur * 0.25, vel * 0.28, "sine", 0.002, undefined, undefined, 1, 0, -pan);
      } else if (inst === "harp") {
        // Warm stereo detuned analog lead
        this.playSynthNote(
          "melody",
          freq,
          time,
          dur * 1.15,
          vel * 0.75,
          "sawtooth",
          0.012,
          event.melody.cutoff,
          520,
          event.melody.resonance * 0.7,
          7,
          pan
        );
        this.playSynthNote(
          "melody",
          freq,
          time,
          dur * 1.15,
          vel * 0.75,
          "triangle",
          0.012,
          undefined,
          undefined,
          1,
          -7,
          -pan
        );
      } else {
        // Modern Electronic Resonant Pluck (saw + square octave/detune)
        this.playSynthNote(
          "melody",
          freq,
          time,
          dur,
          vel * 0.78,
          "sawtooth",
          0.004,
          event.melody.cutoff,
          380,
          event.melody.resonance,
          5,
          pan
        );
        this.playSynthNote(
          "melody",
          freq,
          time,
          dur * 0.75,
          vel * 0.42,
          "square",
          0.004,
          event.melody.cutoff * 0.8,
          320,
          2.0,
          -6,
          -pan
        );
      }
    }

    // 4. Chord Stabs / Pad
    if (event.harmony) {
      const dur = event.harmony.isStab ? stepDur * 2.1 : stepDur * 14;
      const attack = event.harmony.isStab ? 0.007 : 0.35;
      const vel =
        (event.harmony.velocity * (event.harmony.isStab ? 0.22 : 0.18)) /
        event.harmony.notes.length;

      for (const n of event.harmony.notes) {
        const f = noteToFreq(n);
        this.playSynthNote(
          "harmony",
          f,
          time,
          dur,
          vel,
          "sawtooth",
          attack,
          event.harmony.cutoff,
          360,
          2.2
        );
      }
    }

    // 5. Texture (Grays)
    if (event.ambient) {
      const vel = (event.ambient.velocity * 0.15) / event.ambient.notes.length;
      for (const n of event.ambient.notes) {
        this.playSynthNote(
          "ambient",
          noteToFreq(n),
          time,
          stepDur * 28,
          vel,
          "sine",
          0.6
        );
      }
    }
  }

  playTouchNote(note: string, velocity = 0.7, channelId: ChannelId = "keyboards"): void {
    if (!this.ctx) return;
    const freq = noteToFreq(note);
    const now = this.ctx.currentTime;
    const targetBus = this.buses[channelId] ? channelId : "keyboards";
    const preset = this.currentMix?.channels[targetBus]?.instrument;

    const touchInstMap: Partial<Record<InstrumentPreset, SampleInstrumentId>> = {
      bass: "bass-electric",
      strings: "guitar-acoustic",
      synth: "organ",
      woodwinds: "piano",
      keyboards: "violin",
      percussion: "xylophone",
      piano: "piano",
      harp: "harp",
      marimba: "xylophone",
    };
    const inst = preset ? touchInstMap[preset] : "piano";
    if (inst && this.playSampledNote(targetBus, inst, note, now, 0.55, velocity)) {
      return;
    }

    this.playSynthNote(targetBus, freq, now, 0.45, velocity * 0.2, "triangle", 0.008);
  }

  getMeterLevels(): Record<ChannelId, number> {
    for (const id of Object.keys(this.meterPeaks) as ChannelId[]) {
      this.meterPeaks[id] *= 0.85;
    }
    return { ...this.meterPeaks };
  }

  getLiveLpf(): Record<ChannelId, number> {
    return { ...this.liveLpf };
  }

  getLiveGain(): Record<ChannelId, number> {
    return { ...this.liveGain };
  }
}

export const audioEngine = new ElectronicWebAudioEngine();
