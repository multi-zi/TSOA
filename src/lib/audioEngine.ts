"use client";

import { ChannelId, InstrumentPreset, MixState } from "@/types/artwork";
import {
  ALL_CHANNEL_IDS,
  CompiledScore,
  OrchestraStepEvent,
  StepEvent,
} from "./synesthesia";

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

function noteToFreq(note: string): number {
  const match = /^([A-G][#b]?)(-?\d)$/.exec(note);
  if (!match) return 440;
  const semi = NOTE_OFFSET[match[1]] ?? 0;
  const oct = Number(match[2]);
  const midi = (oct + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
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

  private currentScore: CompiledScore | null = null;
  private currentMix: MixState | null = null;
  private onStepCallback: ((step: number, event: StepEvent) => void) | null =
    null;

  private isPlayingState = false;
  private stepCursor = 0;
  private nextStepTime = 0;
  private timerId: number | null = null;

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
      "cyan",
      "red",
      "yellow",
      "violet",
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

      // Rhythm/Drums go straight to master compressor; synths/orchestra go through sidechain duck bus!
      if (id === "rhythm" || id === "drums") {
        gain.connect(this.compressor);
      } else {
        gain.connect(this.sidechainDuckBus);
      }

      if (this.delaySend && delayTargets.has(id)) {
        gain.connect(this.delaySend);
      }
      if (this.reverbSend && id !== "blue" && id !== "strings") {
        gain.connect(this.reverbSend);
      }

      this.buses[id] = { gain, filter, panner };
    }

    this.applyMixState(mix);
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
  }

  stop(): void {
    this.pause();
    this.stepCursor = 0;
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
    busId: "rhythm" | "drums" = "rhythm"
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

  private triggerOrchestraEvent(
    ev: OrchestraStepEvent,
    time: number,
    stepDur: number
  ): void {
    const busId = ev.channel;
    const humanize = (rangeSec = 0.008) => (Math.random() - 0.5) * 2 * rangeSec;
    const velHuman = ev.velocity * (0.93 + Math.random() * 0.12);

    if (ev.kind === "drums") {
      // Cassa (Neri): deep sub/body kick with sidechain ducking
      if (ev.cassa) {
        this.triggerPunchyKick(time, velHuman, Boolean(ev.kickAccent), "drums");
      }
      // Kick (Bianchi): warm punchy mid transient
      if (ev.kick) {
        this.playSynthNote("drums", 210, time, 0.075, velHuman * 0.44, "triangle", 0.002, 2200, 90, 1.4);
      }
      // Rullante (Grigi): present snare body + crisp noise
      if (ev.snare) {
        const t = time + humanize(0.004);
        this.playSynthNote("drums", 180, t, 0.1, velHuman * 0.34, "triangle", 0.002, 1100, 140, 1.2);
        this.triggerNoiseBurst("drums", t, "bandpass", 1850, 0.9, velHuman * 0.24, 0.15);
      }
      if (ev.tom) {
        const tomFreq = ev.note ? noteToFreq(ev.note) * 2 : 125;
        this.playSynthNote("drums", tomFreq, time, 0.17, velHuman * 0.28, "sine", 0.003, 520, 85, 1.6);
      }
      if (ev.clap) {
        this.triggerNoiseBurst("drums", time, "bandpass", 1400, 1.1, velHuman * 0.18, 0.13);
      }
      if (ev.openHat || ev.hat || ev.shaker) {
        const t = time + humanize(0.005);
        const freq = ev.openHat ? 4800 : ev.hat ? 5800 : 7200;
        const decay = ev.openHat ? 0.14 : 0.045;
        const peak = velHuman * (ev.openHat ? 0.09 : ev.hat ? 0.055 : 0.035);
        this.triggerNoiseBurst("drums", t, "highpass", freq, 0.6, peak, decay);
      }
      return;
    }

    if (ev.kind === "bass") {
      const noteList = ev.notes && ev.notes.length > 0 ? ev.notes : ev.note ? [ev.note] : [];
      const vel = (velHuman * 0.28) / Math.sqrt(Math.max(1, noteList.length));
      const softAttack = ev.lightness < 35 ? 0.024 : 0.008;
      for (const n of noteList) {
        this.playSynthNote(busId, noteToFreq(n), time, ev.durationSec, vel * 0.85, "triangle", softAttack, Math.min(1800, ev.cutoff), 130, 1.8);
      }
      if (ev.subNote) {
        this.playSynthNote(busId, noteToFreq(ev.subNote), time, ev.durationSec, vel * 0.78, "sine", 0.01);
      }
      return;
    }

    if (ev.kind === "winds") {
      const noteList = ev.notes && ev.notes.length > 0 ? ev.notes : ev.note ? [ev.note] : [];
      const t = time + humanize(0.006);
      const vel = (velHuman * 0.18) / Math.sqrt(Math.max(1, noteList.length));
      noteList.forEach((n, idx) => {
        const freq = noteToFreq(n);
        // Clean, steady woodwind/horn tone (no wah-wah filter sweep)
        this.playSynthNote(busId, freq, t, ev.durationSec, vel * 0.78, "triangle", 0.065, undefined, undefined, 1, 0, ev.panOffset, idx === 0 ? 7 : 0, 5.0);
        this.playSynthNote(busId, freq, t, ev.durationSec, vel * 0.2, "sawtooth", 0.075, undefined, undefined, 1, 3, ev.panOffset);
      });
      this.triggerNoiseBurst(busId, t, "bandpass", 1900, 1.4, vel * 0.035, Math.min(0.14, ev.durationSec * 0.3));
      return;
    }

    if (ev.kind === "orchestral_strings") {
      const noteList = ev.notes && ev.notes.length > 0 ? ev.notes : ev.note ? [ev.note] : [];
      const vel = (velHuman * 0.16) / Math.sqrt(Math.max(1, noteList.length));
      const isStaccato = ev.saturation > 62;
      const attack = isStaccato ? 0.025 : 0.11;
      for (const n of noteList) {
        const t = time + humanize(0.006);
        const freq = noteToFreq(n);
        // Clean, steady bowed string tone (no downward wah-wah filter sweep)
        this.playSynthNote(busId, freq, t, ev.durationSec, vel * 0.78, "triangle", attack, undefined, undefined, 1, 4, ev.panOffset, 6, 5.0);
        this.playSynthNote(busId, freq, t, ev.durationSec, vel * 0.24, "sawtooth", attack, undefined, undefined, 1, -4, -ev.panOffset);
      }
      return;
    }

    if (ev.kind === "guitar") {
      const noteList = ev.notes && ev.notes.length > 0 ? ev.notes : ev.note ? [ev.note] : [];
      const vel = (velHuman * 0.19) / Math.sqrt(Math.max(1, noteList.length));
      const warmCutoff = Math.min(3600, ev.cutoff);
      noteList.forEach((n, idx) => {
        const freq = noteToFreq(n);
        const strumTime = time + idx * 0.022 + humanize(0.005);
        this.playSynthNote(busId, freq, strumTime, ev.durationSec, vel * 0.72, "triangle", 0.004, warmCutoff, 280, 1.8, 0, ev.panOffset);
        this.playSynthNote(busId, freq, strumTime, ev.durationSec * 0.9, vel * 0.4, "sine", 0.003, undefined, undefined, 1, 2, ev.panOffset);
        this.triggerNoiseBurst(busId, strumTime, "bandpass", 2200, 1.5, vel * 0.06, 0.015);
      });
      return;
    }

    if (ev.kind === "keys") {
      const noteList = ev.notes && ev.notes.length > 0 ? ev.notes : ev.note ? [ev.note] : [];
      const vel = (velHuman * 0.17) / Math.sqrt(Math.max(1, noteList.length));
      const warmCutoff = Math.min(4200, ev.cutoff);
      noteList.forEach((n, idx) => {
        const t = time + idx * 0.008 + humanize(0.005);
        const freq = noteToFreq(n);
        if (ev.lightness > 68) {
          this.playSynthNote(busId, freq, t, ev.durationSec * 0.9, vel * 0.85, "sine", 0.004, undefined, undefined, 1, 0, ev.panOffset);
          this.playSynthNote(busId, freq * 2, t, ev.durationSec * 0.35, vel * 0.22, "triangle", 0.003, warmCutoff, 420, 1.0, 2, -ev.panOffset);
        } else {
          this.playSynthNote(busId, freq, t, ev.durationSec, vel * 0.82, "sine", 0.005, undefined, undefined, 1, 0, ev.panOffset);
          this.playSynthNote(busId, freq, t, ev.durationSec * 0.7, vel * 0.45, "triangle", 0.004, warmCutoff, 340, 1.4, 3, -ev.panOffset);
        }
      });
      return;
    }

    if (ev.kind === "choir_pad" && ev.notes) {
      const attack = ev.stab ? 0.014 : 0.38;
      const vel = (velHuman * (ev.stab ? 0.17 : 0.14)) / Math.sqrt(ev.notes.length);
      const warmCutoff = Math.min(2800, ev.cutoff);
      for (const n of ev.notes) {
        const f = noteToFreq(n);
        this.playSynthNote(busId, f, time, ev.durationSec, vel * 0.68, "triangle", attack, warmCutoff, 340, 1.3, 4, 0);
        this.playSynthNote(busId, f, time, ev.durationSec, vel * 0.35, "sawtooth", attack, warmCutoff * 0.75, 280, 1.3, -5, 0);
      }
      return;
    }

    if (ev.kind === "pad" && ev.notes) {
      const vel = (velHuman * 0.12) / Math.sqrt(ev.notes.length);
      for (const n of ev.notes) {
        this.playSynthNote(busId, noteToFreq(n), time, stepDur * 28, vel, "sine", 0.6, ev.cutoff, 280, 1.0);
      }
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
        // Bypass colAutoLpf on drums/rhythm so kick attack, snare, and hats stay crisp on dark paintings
        if (id === "drums" || id === "rhythm") {
          bus.filter.frequency.setTargetAtTime(cfg.filterFreq, time, 0.045);
          this.liveLpf[id] = cfg.filterFreq;
          continue;
        }
        const cap = cfg.filterFreq;
        const scaled =
          id === "blue"
            ? Math.round(event.colAutoLpf * 0.45)
            : event.colAutoLpf;
        const targetLpf = Math.max(250, Math.min(cap, scaled));
        bus.filter.frequency.setTargetAtTime(targetLpf, time, 0.045);
        this.liveLpf[id] = targetLpf;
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

  playTouchNote(note: string, velocity = 0.7, channelId: ChannelId = "melody"): void {
    if (!this.ctx) return;
    const freq = noteToFreq(note);
    const now = this.ctx.currentTime;
    const targetBus = this.buses[channelId] ? channelId : "melody";
    const preset = this.currentMix?.channels[targetBus]?.instrument;

    if (preset === "winds") {
      this.playSynthNote(targetBus, freq, now, 0.55, velocity * 0.22, "sawtooth", 0.05, 1600, 3200, 1.8);
    } else if (preset === "orchestral_strings") {
      this.playSynthNote(targetBus, freq, now, 0.65, velocity * 0.2, "sawtooth", 0.08, 4200, 600, 1.4, 7);
      this.playSynthNote(targetBus, freq, now, 0.65, velocity * 0.2, "sawtooth", 0.08, 4000, 550, 1.4, -7);
    } else if (preset === "guitar") {
      this.playSynthNote(targetBus, freq, now, 0.45, velocity * 0.24, "triangle", 0.003, 4600, 320, 2.8);
    } else if (preset === "bass" || preset === "strings") {
      this.playSynthNote(targetBus, freq * 0.5, now, 0.45, velocity * 0.26, "sawtooth", 0.005, 1800, 160, 3.2);
    } else {
      this.playSynthNote(targetBus, freq, now, 0.45, velocity * 0.22, "sawtooth", 0.005, 4800, 450, 3.2);
    }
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
}

export const audioEngine = new ElectronicWebAudioEngine();
