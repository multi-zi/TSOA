"use client";

import * as Tone from "tone";
import { ChannelId, InstrumentPreset, MixState } from "@/types/artwork";
import { CompiledScore, StepEvent } from "./synesthesia";

interface ChannelNodes {
  gain: Tone.Gain;
  panner: Tone.Panner;
  filter: Tone.Filter;
  meter: Tone.Meter | null;
}

class SynesthesiaAudioEngine {
  private initialized = false;
  private isLightMode = false;
  private masterLimiter: Tone.Limiter | null = null;
  private reverb: Tone.Freeverb | null = null;
  private delay: Tone.FeedbackDelay | null = null;
  private reverbGain: Tone.Gain | null = null;
  private delayGain: Tone.Gain | null = null;

  private channelNodes: Partial<Record<ChannelId, ChannelNodes>> = {};

  // Instruments
  private pianoSampler: Tone.Sampler | null = null;
  private samplerReady = false;
  private melodySynth: Tone.PolySynth | null = null;
  private harmonySynth: Tone.PolySynth | null = null;
  private stringsSynth: Tone.PolySynth | null = null;
  private ambientSynth: Tone.PolySynth | null = null;
  private kickSynth: Tone.MembraneSynth | null = null;
  private hatSynth: Tone.NoiseSynth | null = null;
  private shakerSynth: Tone.NoiseSynth | null = null;

  private loop: Tone.Loop | null = null;
  private currentScore: CompiledScore | null = null;
  private currentMix: MixState | null = null;
  private stepCursor = 0;
  private isPlayingState = false;
  private onStepCallback: ((step: number, event: StepEvent) => void) | null =
    null;

  async unlock(): Promise<void> {
    await Tone.start();
    const ctx = Tone.getContext().rawContext;
    if (ctx && ctx.state === "suspended" && "resume" in ctx) {
      await (ctx as AudioContext).resume();
    }
  }

  async init(lightMode: boolean, mix: MixState): Promise<void> {
    this.isLightMode = lightMode;
    this.currentMix = mix;

    await this.unlock();

    if (this.initialized) {
      this.applyMixState(mix);
      return;
    }

    this.masterLimiter = new Tone.Limiter(-3).toDestination();
    const masterCompressor = new Tone.Compressor({
      threshold: -18,
      ratio: 3,
      attack: 0.02,
      release: 0.25,
    }).connect(this.masterLimiter);
    const masterBus = new Tone.Gain(0.36).connect(masterCompressor);

    if (!lightMode) {
      // Freeverb is synchronous (no async impulse response delay)
      this.reverb = new Tone.Freeverb({ roomSize: 0.72, dampening: 3000 });
      this.reverbGain = new Tone.Gain(mix.reverb * 0.45).connect(masterBus);
      this.reverb.connect(this.reverbGain);

      this.delay = new Tone.FeedbackDelay({
        delayTime: "8n.",
        feedback: 0.24,
        wet: 1,
      });
      this.delayGain = new Tone.Gain(mix.delay * 0.35).connect(masterBus);
      this.delay.connect(this.delayGain);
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
      const gain = new Tone.Gain(cfg.mute ? 0 : cfg.gain).connect(masterBus);
      if (this.reverb && id !== "rhythm") {
        gain.connect(this.reverb);
      }
      if (this.delay && (id === "melody" || id === "harmony")) {
        gain.connect(this.delay);
      }
      const panner = new Tone.Panner(cfg.pan).connect(gain);
      const filter = new Tone.Filter(cfg.filterFreq, "lowpass").connect(
        panner
      );
      const meter = lightMode ? null : new Tone.Meter({ smoothing: 0.75 });
      if (meter) {
        gain.connect(meter);
      }
      this.channelNodes[id] = { gain, panner, filter, meter };
    }

    // Primary reliable PolySynths with generous headroom & polyphony caps (zero clipping)
    this.melodySynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.015, decay: 0.4, sustain: 0.25, release: 0.9 },
    }).connect(this.channelNodes.melody!.filter);
    this.melodySynth.maxPolyphony = 6;
    this.melodySynth.volume.value = -6;

    this.harmonySynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "sine" },
      envelope: { attack: 0.08, decay: 0.5, sustain: 0.4, release: 1.2 },
    }).connect(this.channelNodes.harmony!.filter);
    this.harmonySynth.maxPolyphony = 6;
    this.harmonySynth.volume.value = -12;

    this.stringsSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.45, decay: 0.4, sustain: 0.65, release: 1.3 },
    }).connect(this.channelNodes.strings!.filter);
    this.stringsSynth.maxPolyphony = 4;
    this.stringsSynth.volume.value = -14;

    this.ambientSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "sine" },
      envelope: { attack: 0.85, decay: 0.7, sustain: 0.75, release: 1.8 },
    }).connect(this.channelNodes.ambient!.filter);
    this.ambientSynth.maxPolyphony = 4;
    this.ambientSynth.volume.value = -14;

    this.kickSynth = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 3.5,
      oscillator: { type: "sine" },
      envelope: { attack: 0.004, decay: 0.18, sustain: 0.01, release: 0.22 },
    }).connect(this.channelNodes.rhythm!.filter);
    this.kickSynth.volume.value = -8;

    this.hatSynth = new Tone.NoiseSynth({
      noise: { type: "pink" },
      envelope: { attack: 0.002, decay: 0.045, sustain: 0 },
    }).connect(this.channelNodes.rhythm!.filter);
    this.hatSynth.volume.value = -16;

    this.shakerSynth = new Tone.NoiseSynth({
      noise: { type: "white" },
      envelope: { attack: 0.005, decay: 0.04, sustain: 0 },
    }).connect(this.channelNodes.rhythm!.filter);
    this.shakerSynth.volume.value = -20;

    // Optional real Salamander Piano samples loaded in background
    try {
      this.pianoSampler = new Tone.Sampler({
        urls: {
          A0: "A0.mp3",
          C2: "C2.mp3",
          "D#3": "Ds3.mp3",
          "F#4": "Fs4.mp3",
          A5: "A5.mp3",
          C7: "C7.mp3",
        },
        release: 1.4,
        baseUrl: "https://tonejs.github.io/audio/salamander/",
        onload: () => {
          this.samplerReady = true;
        },
        onerror: () => {
          this.samplerReady = false;
        },
      }).connect(this.channelNodes.melody!.filter);
      this.pianoSampler.volume.value = -4;
    } catch {
      this.samplerReady = false;
    }

    this.initialized = true;
    this.applyMixState(mix);
  }

  applyMixState(mix: MixState): void {
    this.currentMix = mix;
    if (!this.initialized) return;

    Tone.getTransport().bpm.rampTo(mix.bpm, 0.1);

    if (this.reverbGain) {
      this.reverbGain.gain.rampTo(mix.reverb * 0.65, 0.1);
    }
    if (this.delayGain) {
      this.delayGain.gain.rampTo(mix.delay * 0.5, 0.1);
    }

    const anySolo = Object.values(mix.channels).some((c) => c.solo);

    for (const id of Object.keys(mix.channels) as ChannelId[]) {
      const cfg = mix.channels[id];
      const nodes = this.channelNodes[id];
      if (!nodes) continue;

      const audible = anySolo ? cfg.solo : !cfg.mute;
      nodes.gain.gain.rampTo(audible ? cfg.gain : 0, 0.05);
      nodes.panner.pan.rampTo(cfg.pan, 0.05);
      nodes.filter.frequency.rampTo(cfg.filterFreq, 0.08);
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
    const event = this.currentScore.steps[this.stepCursor];
    if (event) {
      this.onStepCallback?.(this.stepCursor, event);
    }
  }

  private ensureLoop(): void {
    if (this.loop) return;
    this.loop = new Tone.Loop((time) => {
      const score = this.currentScore;
      if (!score || score.steps.length === 0) return;

      const idx = this.stepCursor % score.steps.length;
      const event = score.steps[idx];
      if (event) {
        this.triggerStep(event, time);
        Tone.getDraw().schedule(() => {
          this.onStepCallback?.(idx, event);
        }, time);
      }
      this.stepCursor = (idx + 1) % score.steps.length;
    }, "8n");
  }

  private triggerStep(event: StepEvent, time: number): void {
    const mix = this.currentMix;
    if (!mix) return;

    if (event.melody) {
      const inst = mix.channels.melody.instrument;
      if (inst === "piano" && this.samplerReady && this.pianoSampler) {
        this.pianoSampler.triggerAttackRelease(
          event.melody.note,
          "4n",
          time,
          event.melody.velocity
        );
      } else if (this.melodySynth) {
        this.configureMelodyTimbre(inst);
        this.melodySynth.triggerAttackRelease(
          event.melody.note,
          "8n",
          time,
          event.melody.velocity * 0.75
        );
      }
    }

    if (event.harmony && this.harmonySynth) {
      this.harmonySynth.triggerAttackRelease(
        event.harmony.notes,
        "2n",
        time,
        event.harmony.velocity * 0.4
      );
    }

    if (event.strings && this.stringsSynth) {
      this.stringsSynth.triggerAttackRelease(
        event.strings.notes,
        "1n",
        time,
        event.strings.velocity * 0.28
      );
    }

    if (event.rhythm) {
      if (event.rhythm.kick && this.kickSynth) {
        this.kickSynth.triggerAttackRelease(
          "C1",
          "8n",
          time,
          event.rhythm.velocity * 0.65
        );
      }
      if (event.rhythm.hat && this.hatSynth) {
        this.hatSynth.triggerAttackRelease(
          "16n",
          time,
          event.rhythm.velocity * 0.35
        );
      }
      if (event.rhythm.shaker && this.shakerSynth) {
        this.shakerSynth.triggerAttackRelease(
          "32n",
          time,
          event.rhythm.velocity * 0.3
        );
      }
    }

    if (event.ambient && this.ambientSynth) {
      this.ambientSynth.triggerAttackRelease(
        event.ambient.notes,
        "1m",
        time,
        event.ambient.velocity * 0.25
      );
    }
  }

  private configureMelodyTimbre(inst: InstrumentPreset): void {
    if (!this.melodySynth) return;
    if (inst === "marimba") {
      this.melodySynth.set({
        oscillator: { type: "sine" },
        envelope: { attack: 0.005, decay: 0.22, sustain: 0.05, release: 0.3 },
      });
    } else if (inst === "harp") {
      this.melodySynth.set({
        oscillator: { type: "triangle" },
        envelope: { attack: 0.01, decay: 0.55, sustain: 0.12, release: 1.2 },
      });
    } else {
      this.melodySynth.set({
        oscillator: { type: "triangle" },
        envelope: { attack: 0.015, decay: 0.4, sustain: 0.25, release: 1.0 },
      });
    }
  }

  async play(): Promise<void> {
    if (!this.initialized) return;
    await this.unlock();
    this.ensureLoop();
    const transport = Tone.getTransport();
    if (this.loop && this.loop.state !== "started") {
      this.loop.start(0);
    }
    if (transport.state !== "started") {
      transport.start("+0.02");
    }
    this.isPlayingState = true;
  }

  pause(): void {
    if (!this.initialized) return;
    Tone.getTransport().pause();
    this.isPlayingState = false;
  }

  stop(): void {
    if (!this.initialized) return;
    Tone.getTransport().stop();
    if (this.loop) {
      this.loop.stop();
    }
    this.stepCursor = 0;
    this.isPlayingState = false;
  }

  getIsPlaying(): boolean {
    return this.isPlayingState;
  }

  playTouchNote(note: string, velocity = 0.7): void {
    if (!this.initialized) return;
    if (this.samplerReady && this.pianoSampler) {
      this.pianoSampler.triggerAttackRelease(note, "4n", undefined, velocity);
    } else if (this.melodySynth) {
      this.melodySynth.triggerAttackRelease(
        note,
        "4n",
        undefined,
        velocity * 0.75
      );
    }
  }

  getMeterLevels(): Record<ChannelId, number> {
    const levels: Record<ChannelId, number> = {
      melody: 0,
      harmony: 0,
      strings: 0,
      rhythm: 0,
      ambient: 0,
    };
    if (this.isLightMode) return levels;
    for (const id of Object.keys(levels) as ChannelId[]) {
      const meter = this.channelNodes[id]?.meter;
      if (!meter) continue;
      const db = meter.getValue();
      const val = Array.isArray(db) ? db[0] : db;
      levels[id] = Math.max(0, Math.min(1, (val + 60) / 60));
    }
    return levels;
  }
}

export const audioEngine = new SynesthesiaAudioEngine();
