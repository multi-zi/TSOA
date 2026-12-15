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

class ElectronicWebAudioEngine {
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
    this.compressor.ratio.value = 3.2;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.2;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.58;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Tempo-synced dotted-eighth delay (lightweight, 1 DelayNode)
    if (!lightMode) {
      this.delayNode = ctx.createDelay(1.0);
      this.delayNode.delayTime.value = (60 / mix.bpm) * 0.75;
      this.delayFeedback = ctx.createGain();
      this.delayFeedback.gain.value = 0.28;
      this.delaySend = ctx.createGain();
      this.delaySend.gain.value = mix.delay * 0.42;

      this.delaySend.connect(this.delayNode);
      this.delayNode.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      this.delayNode.connect(this.compressor);
    }

    const bufLen = Math.floor(ctx.sampleRate * 0.25);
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
    if (this.delayNode && this.delaySend) {
      this.delayNode.delayTime.setTargetAtTime(
        Math.min(0.9, (60 / mix.bpm) * 0.75),
        now,
        0.05
      );
      this.delaySend.gain.setTargetAtTime(
        Math.min(0.48, mix.delay * 0.45 + mix.reverb * 0.15),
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

    const bpm = this.currentMix?.bpm ?? 114;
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
    filterSweepEnd?: number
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

    if (filterSweepStart && filterSweepEnd) {
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = 2.4;
      f.frequency.setValueAtTime(filterSweepStart, time);
      f.frequency.exponentialRampToValueAtTime(
        Math.max(120, filterSweepEnd),
        time + Math.min(duration, 0.25)
      );
      osc.connect(f);
      f.connect(env);
      osc.onended = () => {
        osc.disconnect();
        f.disconnect();
        env.disconnect();
      };
    } else {
      osc.connect(env);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }

    env.connect(bus.filter);
    osc.start(time);
    osc.stop(time + duration + 0.04);

    this.meterPeaks[busId] = Math.min(1, peakGain * 2.5);
  }

  private triggerStep(
    event: StepEvent,
    time: number,
    stepDur: number
  ): void {
    const mix = this.currentMix;
    if (!mix) return;

    // 1. Lead / Arpeggiator (Pluck Synth)
    if (event.melody) {
      const inst: InstrumentPreset = mix.channels.melody.instrument;
      const freq = noteToFreq(event.melody.note);
      const dur = event.melody.durationSec;
      const vel = event.melody.velocity * 0.16;

      if (inst === "marimba") {
        this.playSynthNote("melody", freq, time, dur * 0.65, vel, "sine", 0.004);
      } else if (inst === "harp") {
        this.playSynthNote(
          "melody",
          freq,
          time,
          dur * 1.2,
          vel * 0.9,
          "triangle",
          0.006,
          event.melody.cutoff,
          600
        );
      } else {
        // Electronic resonant pluck (sawtooth + triangle blend)
        this.playSynthNote(
          "melody",
          freq,
          time,
          dur,
          vel * 0.7,
          "sawtooth",
          0.005,
          event.melody.cutoff,
          480
        );
        this.playSynthNote("melody", freq, time, dur, vel * 0.55, "triangle", 0.005);
      }
    }

    // 2. Chord Stabs / Pad
    if (event.harmony) {
      const dur = event.harmony.isStab ? stepDur * 2.2 : stepDur * 14;
      const attack = event.harmony.isStab ? 0.008 : 0.35;
      const vel = (event.harmony.velocity * (event.harmony.isStab ? 0.22 : 0.2)) /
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
          380
        );
      }
    }

    // 3. Bassline (Blacks -> Rolling or Sub Bass)
    if (event.strings) {
      const dur = event.strings.isRolling ? stepDur * 1.7 : stepDur * 6.5;
      const vel = event.strings.velocity * 0.24;
      for (const n of event.strings.notes) {
        const f = noteToFreq(n);
        this.playSynthNote(
          "strings",
          f,
          time,
          dur,
          vel,
          "sawtooth",
          0.006,
          950,
          160
        );
      }
    }

    // 4. Texture (Grays)
    if (event.ambient) {
      const vel = (event.ambient.velocity * 0.16) / event.ambient.notes.length;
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

    // 5. Electronic Kick, Clap, Hat & Shaker (Whites)
    if (event.rhythm && this.ctx && this.buses.rhythm) {
      if (event.rhythm.kick) {
        const osc = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(148, time);
        osc.frequency.exponentialRampToValueAtTime(44, time + 0.085);
        env.gain.setValueAtTime(0.0001, time);
        env.gain.linearRampToValueAtTime(event.rhythm.velocity * 0.38, time + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
        osc.connect(env);
        env.connect(this.buses.rhythm.filter);
        osc.start(time);
        osc.stop(time + 0.24);
        osc.onended = () => {
          osc.disconnect();
          env.disconnect();
        };
        this.meterPeaks.rhythm = Math.min(1, event.rhythm.velocity);
      }

      if (event.rhythm.clap && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 1450;
        bp.Q.value = 1.2;
        const env = this.ctx.createGain();
        env.gain.setValueAtTime(event.rhythm.velocity * 0.18, time);
        env.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
        src.connect(bp);
        bp.connect(env);
        env.connect(this.buses.rhythm.filter);
        src.start(time);
        src.stop(time + 0.14);
        src.onended = () => {
          src.disconnect();
          bp.disconnect();
          env.disconnect();
        };
      }

      if ((event.rhythm.hat || event.rhythm.shaker) && this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = event.rhythm.hat ? 6200 : 8800;
        const env = this.ctx.createGain();
        const peak = event.rhythm.velocity * (event.rhythm.hat ? 0.085 : 0.045);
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
    this.playSynthNote("melody", freq, now, 0.45, velocity * 0.22, "triangle", 0.006, 4500, 600);
  }

  getMeterLevels(): Record<ChannelId, number> {
    for (const id of Object.keys(this.meterPeaks) as ChannelId[]) {
      this.meterPeaks[id] *= 0.85;
    }
    return { ...this.meterPeaks };
  }
}

export const audioEngine = new ElectronicWebAudioEngine();
