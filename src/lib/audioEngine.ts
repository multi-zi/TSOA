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
  private reverb: Tone.Reverb | null = null;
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
  private hatSynth: Tone.MetalSynth | null = null;
  private shakerSynth: Tone.NoiseSynth | null = null;

  private sequence: Tone.Sequence | null = null;
  private currentScore: CompiledScore | null = null;
  private currentMix: MixState | null = null;
  private onStepCallback: ((step: number, event: StepEvent) => void) | null = null;

  async unlock(): Promise<void> {
    await Tone.start();
  }

  async init(lightMode: boolean, mix: MixState): Promise<void> {
    this.isLightMode = lightMode;
    this.currentMix = mix;

    if (this.initialized) {
      this.applyMixState(mix);
      return;
    }

    await Tone.start();

    this.masterLimiter = new Tone.Limiter(-1.5).toDestination();

    if (!lightMode) {
      this.reverb = new Tone.Reverb({ decay: 3.4, wet: 1 });
      this.reverbGain = new Tone.Gain(mix.reverb).connect(this.masterLimiter);
      this.reverb.connect(this.reverbGain);

      this.delay = new Tone.FeedbackDelay({
        delayTime: "8n.",
        feedback: 0.32,
        wet: 1,
      });
      this.delayGain = new Tone.Gain(mix.delay).connect(this.masterLimiter);
      this.delay.connect(this.delayGain);
    }

    const ids: ChannelId[] = ["melody", "harmony", "strings", "rhythm", "ambient"];
    for (const id of ids) {
      const cfg = mix.channels[id];
      const gain = new Tone.Gain(cfg.mute ? 0 : cfg.gain).connect(this.masterLimiter);
      if (this.reverb && id !== "rhythm") {
        gain.connect(this.reverb);
      }
      if (this.delay && (id === "melody" || id === "harmony")) {
        gain.connect(this.delay);
      }
      const panner = new Tone.Panner(cfg.pan).connect(gain);
      const filter = new Tone.Filter(cfg.filterFreq, "lowpass").connect(panner);
      const meter = lightMode ? null : new Tone.Meter({ smoothing: 0.75 });
      if (meter) {
        gain.connect(meter);
      }
      this.channelNodes[id] = { gain, panner, filter, meter };
    }

    // Real Salamander Grand Piano samples (lightweight subset, auto-pitched by Tone.Sampler)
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

    // Fallback & alternative timbres
    this.melodySynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.02, decay: 0.35, sustain: 0.25, release: 1.1 },
    }).connect(this.channelNodes.melody!.filter);

    this.harmonySynth = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 2,
      modulationIndex: 1.8,
      envelope: { attack: 0.06, decay: 0.5, sustain: 0.45, release: 1.4 },
    }).connect(this.channelNodes.harmony!.filter);

    this.stringsSynth = new Tone.PolySynth(Tone.AMSynth, {
      harmonicity: 1.5,
      oscillator: { type: "sawtooth" },
      envelope: { attack: 0.65, decay: 0.4, sustain: 0.85, release: 1.8 },
    }).connect(this.channelNodes.strings!.filter);

    this.ambientSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "sine" },
      envelope: { attack: 1.1, decay: 0.8, sustain: 0.9, release: 2.6 },
    }).connect(this.channelNodes.ambient!.filter);

    this.kickSynth = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 4,
      oscillator: { type: "sine" },
      envelope: { attack: 0.004, decay: 0.22, sustain: 0.01, release: 0.3 },
    }).connect(this.channelNodes.rhythm!.filter);

    this.hatSynth = new Tone.MetalSynth({
      envelope: { attack: 0.002, decay: 0.06, release: 0.03 },
      harmonicity: 5.1,
      modulationIndex: 28,
      resonance: 3800,
      octaves: 1.2,
    }).connect(this.channelNodes.rhythm!.filter);
    this.hatSynth.volume.value = -14;

    this.shakerSynth = new Tone.NoiseSynth({
      noise: { type: "white" },
      envelope: { attack: 0.005, decay: 0.05, sustain: 0 },
    }).connect(this.channelNodes.rhythm!.filter);
    this.shakerSynth.volume.value = -18;

    this.initialized = true;
    this.applyMixState(mix);
  }

  applyMixState(mix: MixState): void {
    this.currentMix = mix;
    if (!this.initialized) return;

    Tone.getTransport().bpm.rampTo(mix.bpm, 0.15);

    if (this.reverbGain) {
      this.reverbGain.gain.rampTo(mix.reverb, 0.1);
    }
    if (this.delayGain) {
      this.delayGain.gain.rampTo(mix.delay, 0.1);
    }

    const anySolo = Object.values(mix.channels).some((c) => c.solo);

    for (const id of Object.keys(mix.channels) as ChannelId[]) {
      const cfg = mix.channels[id];
      const nodes = this.channelNodes[id];
      if (!nodes) continue;

      const audible = anySolo ? cfg.solo : !cfg.mute;
      nodes.gain.gain.rampTo(audible ? cfg.gain : 0, 0.06);
      nodes.panner.pan.rampTo(cfg.pan, 0.06);
      nodes.filter.frequency.rampTo(cfg.filterFreq, 0.08);
    }
  }

  setScore(score: CompiledScore, onStep: (step: number, event: StepEvent) => void): void {
    this.currentScore = score;
    this.onStepCallback = onStep;

    if (this.sequence) {
      this.sequence.dispose();
      this.sequence = null;
    }

    if (!this.initialized || score.steps.length === 0) return;

    const indices = score.steps.map((_, i) => i);
    this.sequence = new Tone.Sequence(
      (time, stepIdx) => {
        const event = this.currentScore?.steps[stepIdx];
        if (!event) return;

        this.triggerStep(event, time);

        Tone.getDraw().schedule(() => {
          this.onStepCallback?.(stepIdx, event);
        }, time);
      },
      indices,
      "8n"
    );
    this.sequence.loop = true;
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
          event.melody.velocity * 0.7
        );
      }
    }

    if (event.harmony && this.harmonySynth) {
      this.harmonySynth.triggerAttackRelease(
        event.harmony.notes,
        "2n",
        time,
        event.harmony.velocity * 0.45
      );
    }

    if (event.strings && this.stringsSynth) {
      this.stringsSynth.triggerAttackRelease(
        event.strings.notes,
        "1n",
        time,
        event.strings.velocity * 0.35
      );
    }

    if (event.rhythm) {
      if (event.rhythm.kick && this.kickSynth) {
        this.kickSynth.triggerAttackRelease("C1", "8n", time, event.rhythm.velocity * 0.7);
      }
      if (event.rhythm.hat && this.hatSynth) {
        this.hatSynth.triggerAttackRelease("16n", time, event.rhythm.velocity * 0.4);
      }
      if (event.rhythm.shaker && this.shakerSynth) {
        this.shakerSynth.triggerAttackRelease("32n", time, event.rhythm.velocity * 0.35);
      }
    }

    if (event.ambient && this.ambientSynth) {
      this.ambientSynth.triggerAttackRelease(
        event.ambient.notes,
        "1m",
        time,
        event.ambient.velocity * 0.3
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
        envelope: { attack: 0.02, decay: 0.35, sustain: 0.25, release: 1.0 },
      });
    }
  }

  play(): void {
    if (!this.initialized) return;
    const transport = Tone.getTransport();
    if (this.sequence && this.sequence.state !== "started") {
      this.sequence.start(0);
    }
    if (transport.state !== "started") {
      transport.start();
    }
  }

  pause(): void {
    Tone.getTransport().pause();
  }

  stop(): void {
    Tone.getTransport().stop();
    if (this.sequence) {
      this.sequence.stop();
    }
  }

  playTouchNote(note: string, velocity = 0.7): void {
    if (!this.initialized) return;
    if (this.samplerReady && this.pianoSampler) {
      this.pianoSampler.triggerAttackRelease(note, "4n", undefined, velocity);
    } else if (this.melodySynth) {
      this.melodySynth.triggerAttackRelease(note, "4n", undefined, velocity * 0.7);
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
      // Convert -60..0 dB to 0..1
      levels[id] = Math.max(0, Math.min(1, (val + 60) / 60));
    }
    return levels;
  }

  dispose(): void {
    this.stop();
    this.sequence?.dispose();
    this.sequence = null;
  }
}

export const audioEngine = new SynesthesiaAudioEngine();
