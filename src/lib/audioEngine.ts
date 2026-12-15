"use client";

import { ChannelId, InstrumentPreset, MixState } from "@/types/artwork";
import { CompiledScore, StepEvent } from "./synesthesia";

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

class LightWebAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private buses: Partial<Record<ChannelId, ChannelBus>> = {};
  private meterPeaks: Record<ChannelId, number> = {
    melody: 0,
    harmony: 0,
    strings: 0,
    rhythm: 0,
    ambient: 0,
  };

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
    this.compressor.threshold.value = -16;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3;
    this.compressor.attack.value = 0.015;
    this.compressor.release.value = 0.25;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.55;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Single lightweight DelayNode for spaciousness (zero CPU overhead)
    if (!lightMode) {
      this.delayNode = ctx.createDelay(1.0);
      this.delayNode.delayTime.value = 0.34;
      this.delayFeedback = ctx.createGain();
      this.delayFeedback.gain.value = 0.24;
      this.delaySend = ctx.createGain();
      this.delaySend.gain.value = mix.delay * 0.4;

      this.delaySend.connect(this.delayNode);
      this.delayNode.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      this.delayNode.connect(this.compressor);
    }

    // Pre-generate 0.2s white noise buffer once for soft shaker/hat
    const bufLen = Math.floor(ctx.sampleRate * 0.2);
    this.noiseBuffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const ids: ChannelId[] = [
      "melody",
      "harmony",
      "strings",
      "rhythm",
      "ambient",
    ];
    for (const id of ids) {
      const cfg = mix.channels[id];
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = cfg.filterFreq;

      const panner = ctx.createStereoPanner();
      panner.pan.value = cfg.pan;

      const gain = ctx.createGain();
      gain.gain.value = cfg.mute ? 0 : cfg.gain;

      filter.connect(panner);
      panner.connect(gain);
      gain.connect(this.compressor);
      if (this.delaySend && (id === "melody" || id === "harmony")) {
        gain.connect(this.delaySend);
      }

      this.buses[id] = { gain, filter, panner };
    }

    this.applyMixState(mix);
  }

  applyMixState(mix: MixState): void {
    this.currentMix = mix;
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    if (this.delaySend) {
      this.delaySend.gain.setTargetAtTime(
        Math.min(0.45, mix.delay * 0.45 + mix.reverb * 0.15),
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

    this.timerId = window.setInterval(() => this.schedulerTick(), 30);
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

    const bpm = this.currentMix?.bpm ?? 78;
    const stepSec = 60 / bpm / 1.5; // ~0.51s per step -> ~65s full painting song

    while (this.nextStepTime < this.ctx.currentTime + 0.12) {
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

  private playTone(
    busId: ChannelId,
    freq: number,
    time: number,
    duration: number,
    peakGain: number,
    type: OscillatorType,
    attack = 0.015
  ): void {
    if (!this.ctx) return;
    const bus = this.buses[busId];
    if (!bus) return;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(env);
    env.connect(bus.filter);

    osc.start(time);
    osc.stop(time + duration + 0.05);
    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
    };

    this.meterPeaks[busId] = Math.min(1, peakGain * 2.4);
  }

  private triggerStep(
    event: StepEvent,
    time: number,
    stepDur: number
  ): void {
    const mix = this.currentMix;
    if (!mix) return;

    if (event.melody) {
      const inst: InstrumentPreset = mix.channels.melody.instrument;
      const freq = noteToFreq(event.melody.note);
      const dur = event.melody.durationSec ?? stepDur * 2.6;
      const vel = event.melody.velocity * 0.16;

      if (inst === "marimba") {
        this.playTone("melody", freq, time, dur * 0.7, vel, "sine", 0.005);
      } else if (inst === "harp") {
        this.playTone("melody", freq, time, dur * 1.3, vel * 0.9, "triangle", 0.008);
      } else {
        this.playTone("melody", freq, time, dur, vel, "triangle", 0.015);
        this.playTone("melody", freq * 2, time, dur * 0.55, vel * 0.15, "sine", 0.012);
      }
    }

    if (event.harmony) {
      // Rich, prominent warm electric-piano/pad chords with long sustain
      const vel = (event.harmony.velocity * 0.28) / event.harmony.notes.length;
      for (const n of event.harmony.notes) {
        const f = noteToFreq(n);
        this.playTone("harmony", f, time, stepDur * 7.2, vel, "triangle", 0.08);
        this.playTone("harmony", f * 0.998, time, stepDur * 7.2, vel * 0.65, "sine", 0.12);
      }
    }

    if (event.strings) {
      const vel = (event.strings.velocity * 0.24) / event.strings.notes.length;
      for (const n of event.strings.notes) {
        this.playTone(
          "strings",
          noteToFreq(n),
          time,
          stepDur * 8.5,
          vel,
          "triangle",
          0.45
        );
      }
    }

    if (event.ambient) {
      const vel = (event.ambient.velocity * 0.22) / event.ambient.notes.length;
      for (const n of event.ambient.notes) {
        this.playTone(
          "ambient",
          noteToFreq(n),
          time,
          stepDur * 15.5,
          vel,
          "sine",
          0.8
        );
      }
    }

    if (event.rhythm && this.ctx && this.buses.rhythm) {
      if (event.rhythm.kick) {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(115, time);
        osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(event.rhythm.velocity * 0.3, time + 0.004);
        env.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
        osc.connect(env);
        env.connect(this.buses.rhythm.filter);
        osc.start(time);
        osc.stop(time + 0.22);
        osc.onended = () => {
          osc.disconnect();
          env.disconnect();
        };
        this.meterPeaks.rhythm = Math.min(1, event.rhythm.velocity);
      }

      if ((event.rhythm.hat || event.rhythm.shaker) && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = event.rhythm.hat ? 5500 : 8000;
        const env = this.ctx.createGain();
        const peak = event.rhythm.velocity * (event.rhythm.hat ? 0.08 : 0.045);
        env.gain.setValueAtTime(peak, time);
        env.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);
        src.connect(hp);
        hp.connect(env);
        env.connect(this.buses.rhythm.filter);
        src.start(time);
        src.stop(time + 0.06);
        src.onended = () => {
          src.disconnect();
          hp.disconnect();
          env.disconnect();
        };
      }
    }
  }

  playTouchNote(note: string, velocity = 0.7): void {
    if (!this.ctx) return;
    const freq = noteToFreq(note);
    const now = this.ctx.currentTime;
    this.playTone("melody", freq, now, 0.55, velocity * 0.25, "triangle", 0.01);
  }

  getMeterLevels(): Record<ChannelId, number> {
    for (const id of Object.keys(this.meterPeaks) as ChannelId[]) {
      this.meterPeaks[id] *= 0.86;
    }
    return { ...this.meterPeaks };
  }
}

export const audioEngine = new LightWebAudioEngine();
