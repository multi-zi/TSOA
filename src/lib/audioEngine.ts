import { ChannelId, LayerId, MixState } from "@/types/artwork";
import {
  ALL_CHANNEL_IDS,
  CompiledScore,
  HansStepEvent,
  StepEvent,
} from "./hans";
import { drumSampleBank, DrumSampleId } from "./sampleBank";

const NOTE_SEMITONE: Record<string, number> = {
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
  const match = /^([A-G](?:#|b)?)(-?\d)$/.exec(note.trim());
  if (!match) return 60;
  const semi = NOTE_SEMITONE[match[1]] ?? 0;
  const oct = Number(match[2]);
  return (oct + 1) * 12 + semi;
}

function noteToFreq(note: string): number {
  return 440 * Math.pow(2, (noteToMidi(note) - 69) / 12);
}

function makeSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = Math.max(0.5, amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

interface LayerBus {
  hpf: BiquadFilterNode;
  filter: BiquadFilterNode;
  panner: StereoPannerNode;
  gain: GainNode;
}

class HansElectronicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private sidechainDuckBus: GainNode | null = null;

  // True Stereo Ping-Pong Delay + High-Passed Club Reverb
  private delaySend: GainNode | null = null;
  private delayLeft: DelayNode | null = null;
  private delayRight: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private softClipCurve = makeSoftClipCurve(2.4);

  private buses: Partial<Record<LayerId, LayerBus>> = {};
  private meterPeaks: Record<LayerId, number> = Object.fromEntries(
    ALL_CHANNEL_IDS.map((id) => [id, 0])
  ) as Record<LayerId, number>;
  private liveLpf: Record<LayerId, number> = Object.fromEntries(
    ALL_CHANNEL_IDS.map((id) => [id, 5000])
  ) as Record<LayerId, number>;
  private liveGain: Record<LayerId, number> = Object.fromEntries(
    ALL_CHANNEL_IDS.map((id) => [id, 0.7])
  ) as Record<LayerId, number>;

  private currentScore: CompiledScore | null = null;
  private currentMix: MixState | null = null;
  private onStepCallback: ((step: number, event: StepEvent) => void) | null = null;

  private isPlayingState = false;
  private stepCursor = 0;
  private nextStepTime = 0;
  private timerId: number | null = null;
  private lastBassFreq: number | null = null;
  private activeOpenHatGain: GainNode | null = null;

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

    // Master bus glue compressor
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 10;
    this.compressor.ratio.value = 4.5;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.14;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.65;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Parallel non-destructive AnalyserNode tap for SpectrogramCanvas
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = lightMode ? 1024 : 2048;
    this.analyser.smoothingTimeConstant = 0.78;
    this.analyser.minDecibels = -90;
    this.analyser.maxDecibels = -10;
    this.masterGain.connect(this.analyser);

    // Real electronic sidechain duck bus (bass, pad, arp, fx pump cleanly off the kick!)
    this.sidechainDuckBus = ctx.createGain();
    this.sidechainDuckBus.gain.value = 1.0;
    this.sidechainDuckBus.connect(this.compressor);

    if (!lightMode) {
      // True Stereo Ping-Pong Tape Delay (dotted 8th) with warm feedback filtering
      const dottedEighth = Math.min(0.95, (60 / mix.bpm) * 0.75);
      this.delaySend = ctx.createGain();
      this.delaySend.gain.value = mix.delay * 0.45;

      this.delayLeft = ctx.createDelay(1.2);
      this.delayLeft.delayTime.value = dottedEighth;
      this.delayRight = ctx.createDelay(1.2);
      this.delayRight.delayTime.value = dottedEighth;

      const delayHpf = ctx.createBiquadFilter();
      delayHpf.type = "highpass";
      delayHpf.frequency.value = 340;
      const delayLpf = ctx.createBiquadFilter();
      delayLpf.type = "lowpass";
      delayLpf.frequency.value = 2600;

      this.delayFeedback = ctx.createGain();
      this.delayFeedback.gain.value = 0.42;

      const panL = ctx.createStereoPanner();
      panL.pan.value = -0.68;
      const panR = ctx.createStereoPanner();
      panR.pan.value = 0.68;

      this.delaySend.connect(delayHpf);
      delayHpf.connect(delayLpf);
      delayLpf.connect(this.delayLeft);
      this.delayLeft.connect(panL);
      panL.connect(this.sidechainDuckBus);

      this.delayLeft.connect(this.delayRight);
      this.delayRight.connect(panR);
      panR.connect(this.sidechainDuckBus);

      this.delayRight.connect(this.delayFeedback);
      this.delayFeedback.connect(delayLpf);

      // Club-clean High-Passed Stereo Reverb (HPF 380Hz so lows NEVER get muddy!)
      const irLen = Math.floor(ctx.sampleRate * 1.6);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const chData = irBuf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < irLen; i++) {
          const decay = Math.pow(1 - i / irLen, 2.5);
          const white = Math.random() * 2 - 1;
          lp = lp * 0.7 + white * 0.3;
          chData[i] = lp * decay * 0.16;
        }
      }
      this.reverbNode = ctx.createConvolver();
      this.reverbNode.buffer = irBuf;

      const revHpf = ctx.createBiquadFilter();
      revHpf.type = "highpass";
      revHpf.frequency.value = 380;
      const revLpf = ctx.createBiquadFilter();
      revLpf.type = "lowpass";
      revLpf.frequency.value = 5200;

      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = mix.reverb * 0.34;

      this.reverbSend.connect(revHpf);
      revHpf.connect(this.reverbNode);
      this.reverbNode.connect(revLpf);
      revLpf.connect(this.sidechainDuckBus);
    }

    // 1.5s white noise buffer for claps, hats, risers, downlifters
    const bufLen = Math.floor(ctx.sampleRate * 1.5);
    this.noiseBuffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const noiseData = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      noiseData[i] = Math.random() * 2 - 1;
    }

    // Strict Frequency Separation (HPF per layer so Pad NEVER covers Bass/Drums/Lead!)
    const hpfCutoffs: Record<LayerId, number> = {
      drums: 28,
      bass: 30,
      pad: 300,
      lead: 320,
      fx: 420,
    };

    const delayTargets = new Set<LayerId>(["lead", "fx"]);
    const reverbTargets = new Set<LayerId>(["lead", "pad", "fx"]);

    for (const id of ALL_CHANNEL_IDS) {
      const cfg = mix.channels[id];
      const hpf = ctx.createBiquadFilter();
      hpf.type = "highpass";
      hpf.frequency.value = hpfCutoffs[id];

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = cfg.filterFreq;

      const panner = ctx.createStereoPanner();
      panner.pan.value = cfg.pan;

      const gain = ctx.createGain();
      gain.gain.value = cfg.mute ? 0 : cfg.gain;

      hpf.connect(filter);
      filter.connect(panner);
      panner.connect(gain);

      if (id === "drums") {
        gain.connect(this.compressor);
      } else {
        gain.connect(this.sidechainDuckBus);
      }

      if (this.delaySend && delayTargets.has(id)) {
        gain.connect(this.delaySend);
      }
      if (this.reverbSend && reverbTargets.has(id)) {
        gain.connect(this.reverbSend);
      }

      this.buses[id] = { hpf, filter, panner, gain };
    }

    this.applyMixState(mix);
    if (mix.drumMode === "kit" && !mix.channels.drums.mute) {
      drumSampleBank.preloadDrums(ctx);
    }
  }

  applyMixState(mix: MixState): void {
    this.currentMix = mix;
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    const dottedEighth = Math.min(0.95, (60 / mix.bpm) * 0.75);
    if (this.delayLeft && this.delayRight && this.delaySend) {
      this.delayLeft.delayTime.setTargetAtTime(dottedEighth, now, 0.04);
      this.delayRight.delayTime.setTargetAtTime(dottedEighth, now, 0.04);
      this.delaySend.gain.setTargetAtTime(mix.delay * 0.45, now, 0.04);
    }
    if (this.reverbSend) {
      this.reverbSend.gain.setTargetAtTime(mix.reverb * 0.34, now, 0.04);
    }

    const anySolo = Object.values(mix.channels).some((c) => c.solo);
    for (const id of ALL_CHANNEL_IDS) {
      const bus = this.buses[id];
      const cfg = mix.channels[id];
      if (!bus || !cfg) continue;
      const audible = anySolo ? cfg.solo : !cfg.mute;
      const targetGain = audible ? cfg.gain : 0;
      bus.gain.gain.setTargetAtTime(targetGain, now, 0.03);
      bus.panner.pan.setTargetAtTime(cfg.pan, now, 0.03);
      bus.filter.frequency.setTargetAtTime(cfg.filterFreq, now, 0.03);
      this.liveGain[id] = targetGain;
    }

    if (mix.drumMode === "kit" && !mix.channels.drums.mute) {
      drumSampleBank.preloadDrums(this.ctx);
    }
  }

  setScore(score: CompiledScore, onStep?: (step: number, ev: StepEvent) => void): void {
    this.currentScore = score;
    if (onStep) this.onStepCallback = onStep;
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
    this.lastBassFreq = null;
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
      this.delayLeft?.disconnect();
      this.delayRight?.disconnect();
      this.delayFeedback?.disconnect();
      this.reverbSend?.disconnect();
      this.reverbNode?.disconnect();
      for (const bus of Object.values(this.buses)) {
        bus?.hpf.disconnect();
        bus?.filter.disconnect();
        bus?.panner.disconnect();
        bus?.gain.disconnect();
      }
    } catch {
      // ignore teardown errors
    }
    this.analyser = null;
    this.masterGain = null;
    this.compressor = null;
    this.sidechainDuckBus = null;
    this.delaySend = null;
    this.delayLeft = null;
    this.delayRight = null;
    this.delayFeedback = null;
    this.reverbSend = null;
    this.reverbNode = null;
    this.buses = {};
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }

  private schedulerTick(): void {
    if (!this.ctx || !this.isPlayingState || !this.currentScore) return;
    const steps = this.currentScore.steps;
    if (steps.length === 0) return;

    const bpm = this.currentMix?.bpm ?? 118;
    const stepSec = 60 / bpm / 4;

    while (this.nextStepTime < this.ctx.currentTime + 0.1) {
      const idx = this.stepCursor % steps.length;
      const event = steps[idx];
      if (event) {
        this.triggerStep(event, this.nextStepTime, stepSec);
        const delayMs = Math.max(0, (this.nextStepTime - this.ctx.currentTime) * 1000);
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

  private triggerSidechainDuck(time: number, stepSec: number): void {
    const anySolo = this.currentMix
      ? Object.values(this.currentMix.channels).some((c) => c.solo)
      : false;
    const drumCh = this.currentMix?.channels.drums;
    const audible = drumCh
      ? anySolo
        ? drumCh.solo
        : !drumCh.mute && drumCh.gain > 0.04
      : true;
    const depth = this.currentMix?.sidechainDepth ?? 0.55;
    const duckGain = Math.max(0.16, 1 - 0.72 * depth);

    if (this.sidechainDuckBus && audible && depth > 0.02) {
      const g = this.sidechainDuckBus.gain;
      g.cancelScheduledValues(time);
      g.setValueAtTime(1.0, time);
      g.linearRampToValueAtTime(duckGain, time + 0.008);
      g.exponentialRampToValueAtTime(1.0, time + Math.min(0.28, stepSec * 1.9));
    }
  }

  /** Electronic 909 / Warehouse Techno Kick with optional WaveShaper Drive & Sub-Rumble */
  private triggerElectronicKick(
    time: number,
    vel: number,
    drive: number,
    rumble: number,
    stepSec: number
  ): void {
    if (!this.ctx || !this.buses.drums) return;
    const dest = this.buses.drums.hpf;

    // 1. Sub body (165Hz -> 44Hz)
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(155 + drive * 30, time);
    osc.frequency.exponentialRampToValueAtTime(54, time + 0.036);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.2);

    const level = vel * 0.72;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.002);
    env.gain.exponentialRampToValueAtTime(level * 0.45, time + 0.09);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);

    // 2. Click transient
    const click = this.ctx.createOscillator();
    const clickEnv = this.ctx.createGain();
    click.type = "triangle";
    click.frequency.setValueAtTime(480 + drive * 180, time);
    click.frequency.exponentialRampToValueAtTime(80, time + 0.02);
    clickEnv.gain.setValueAtTime(level * 0.42, time);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.028);

    let outNode: AudioNode = dest;
    let shaper: WaveShaperNode | null = null;
    if (drive > 0.52) {
      shaper = this.ctx.createWaveShaper();
      shaper.curve = this.softClipCurve;
      shaper.connect(dest);
      outNode = shaper;
    }

    osc.connect(env);
    env.connect(outNode);
    click.connect(clickEnv);
    clickEnv.connect(outNode);

    osc.start(time);
    osc.stop(time + 0.3);
    click.start(time);
    click.stop(time + 0.035);

    osc.onended = () => {
      osc.disconnect();
      env.disconnect();
      click.disconnect();
      clickEnv.disconnect();
      shaper?.disconnect();
    };

    // 3. Warehouse Techno Sub-Rumble tail on off-beat (only at high drive!)
    if (rumble > 0.15 && this.noiseBuffer) {
      const rSrc = this.ctx.createBufferSource();
      rSrc.buffer = this.noiseBuffer;
      const rLp = this.ctx.createBiquadFilter();
      rLp.type = "lowpass";
      rLp.frequency.setValueAtTime(125, time);
      rLp.Q.value = 2.8;

      const rEnv = this.ctx.createGain();
      const rStart = time + stepSec * 0.55;
      const rPeak = vel * rumble * 0.22;
      rEnv.gain.setValueAtTime(0.0001, rStart);
      rEnv.gain.linearRampToValueAtTime(rPeak, rStart + stepSec * 0.5);
      rEnv.gain.exponentialRampToValueAtTime(0.0001, rStart + stepSec * 2.2);

      rSrc.connect(rLp);
      rLp.connect(rEnv);
      rEnv.connect(dest);
      rSrc.start(rStart);
      rSrc.stop(rStart + stepSec * 2.4);
      rSrc.onended = () => {
        rSrc.disconnect();
        rLp.disconnect();
        rEnv.disconnect();
      };
    }

    this.triggerSidechainDuck(time, stepSec);
    this.meterPeaks.drums = Math.min(1, level * 1.3);
  }

  /** Authentic 909 Multi-Tap Clap (3 micro-bursts + filtered tail) */
  private trigger909Clap(time: number, vel: number): void {
    if (!this.ctx || !this.noiseBuffer || !this.buses.drums) return;
    const dest = this.buses.drums.hpf;
    const taps = [0, 0.01, 0.021];

    taps.forEach((offset, idx) => {
      if (!this.ctx || !this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1350, time + offset);
      bp.Q.value = 1.4;

      const env = this.ctx.createGain();
      const dur = idx === 2 ? 0.17 : 0.022;
      const peak = vel * (idx === 2 ? 0.28 : 0.22);
      env.gain.setValueAtTime(peak, time + offset);
      env.gain.exponentialRampToValueAtTime(0.0001, time + offset + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(dest);
      src.start(time + offset);
      src.stop(time + offset + dur + 0.02);
      src.onended = () => {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      };
    });
    this.meterPeaks.drums = Math.min(1, Math.max(this.meterPeaks.drums, vel * 0.8));
  }

  /** Metallic 909 Closed / Open Hi-Hat with Real Open-Hat Choke */
  private trigger909Hat(time: number, vel: number, isOpen: boolean): void {
    if (!this.ctx || !this.noiseBuffer || !this.buses.drums) return;
    const dest = this.buses.drums.hpf;

    // Closed hat immediately chokes any ringing open hat
    if (!isOpen && this.activeOpenHatGain) {
      try {
        this.activeOpenHatGain.gain.cancelScheduledValues(time);
        this.activeOpenHatGain.gain.setTargetAtTime(0.0001, time, 0.008);
      } catch {
        // ignore
      }
      this.activeOpenHatGain = null;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(isOpen ? 6800 : 8200, time);

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(10400, time);
    bp.Q.value = 1.1;

    const env = this.ctx.createGain();
    const decay = isOpen ? 0.26 : 0.042;
    const peak = vel * (isOpen ? 0.14 : 0.095);
    env.gain.setValueAtTime(peak, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(env);
    env.connect(dest);

    if (isOpen) {
      this.activeOpenHatGain = env;
    }

    src.start(time);
    src.stop(time + decay + 0.02);
    src.onended = () => {
      src.disconnect();
      hp.disconnect();
      bp.disconnect();
      env.disconnect();
      if (this.activeOpenHatGain === env) {
        this.activeOpenHatGain = null;
      }
    };
  }

  /** Rolling Moog / Sub / TB-303 Acid Bass with 24dB-feel Resonant Filter Envelope & Slide */
  private triggerElectronicBass(ev: HansStepEvent, time: number): void {
    if (!this.ctx || !this.buses.bass || !ev.note) return;
    const dest = this.buses.bass.hpf;
    const targetFreq = noteToFreq(ev.note);
    const startFreq = ev.slide && this.lastBassFreq ? this.lastBassFreq : targetFreq;
    this.lastBassFreq = targetFreq;

    const osc = this.ctx.createOscillator();
    osc.type = ev.drive >= 0.36 ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(startFreq, time);
    if (startFreq !== targetFreq) {
      osc.frequency.exponentialRampToValueAtTime(targetFreq, time + 0.055);
    }

    // Dual-stage lowpass for punchy 24dB Moog / 303 ladder feel
    const lp1 = this.ctx.createBiquadFilter();
    lp1.type = "lowpass";
    lp1.Q.value = ev.resonance;

    const lp2 = this.ctx.createBiquadFilter();
    lp2.type = "lowpass";
    lp2.Q.value = Math.max(1, ev.resonance * 0.5);

    const baseCut = Math.max(110, Math.min(900, ev.cutoff * 0.45));
    const peakCut = Math.min(
      5200,
      ev.cutoff * (ev.accent ? 2.4 : 1.5)
    );
    const envDecay = ev.drive > 0.65 ? 0.14 : 0.11;

    lp1.frequency.setValueAtTime(peakCut, time);
    lp1.frequency.exponentialRampToValueAtTime(baseCut, time + envDecay);
    lp2.frequency.setValueAtTime(peakCut * 1.2, time);
    lp2.frequency.exponentialRampToValueAtTime(baseCut * 1.15, time + envDecay);

    const env = this.ctx.createGain();
    const peakGain = ev.velocity * (ev.accent ? 0.36 : 0.28);
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + 0.005);
    env.gain.setTargetAtTime(0.0001, time + Math.max(0.04, ev.durationSec), 0.045);

    // Warm sine sub layer an octave below
    const subOsc = this.ctx.createOscillator();
    const subEnv = this.ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(targetFreq * 0.5, time);
    subEnv.gain.setValueAtTime(0.0001, time);
    subEnv.gain.linearRampToValueAtTime(ev.velocity * 0.26, time + 0.008);
    subEnv.gain.setTargetAtTime(0.0001, time + Math.max(0.05, ev.durationSec), 0.055);

    let shaper: WaveShaperNode | null = null;
    osc.connect(lp1);
    lp1.connect(lp2);
    if (ev.drive > 0.6) {
      shaper = this.ctx.createWaveShaper();
      shaper.curve = this.softClipCurve;
      lp2.connect(shaper);
      shaper.connect(env);
    } else {
      lp2.connect(env);
    }
    env.connect(dest);

    subOsc.connect(subEnv);
    subEnv.connect(dest);

    const stopAt = time + ev.durationSec + 0.25;
    osc.start(time);
    osc.stop(stopAt);
    subOsc.start(time);
    subOsc.stop(stopAt);

    osc.onended = () => {
      osc.disconnect();
      lp1.disconnect();
      lp2.disconnect();
      shaper?.disconnect();
      env.disconnect();
      subOsc.disconnect();
      subEnv.disconnect();
    };
    this.meterPeaks.bass = Math.min(1, peakGain * 2.2);
  }

  /** Crystalline 2-Operator FM Bell / Shimmer Pluck for Yellows & Golds */
  private triggerFmBell(ev: HansStepEvent, time: number): void {
    if (!this.ctx || !this.buses.fx || !ev.note) return;
    const dest = this.buses.fx.hpf;
    const freq = noteToFreq(ev.note);

    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const env = this.ctx.createGain();

    carrier.type = "sine";
    carrier.frequency.setValueAtTime(freq, time);
    // 2:1 / 3.5:1 metallic glassy FM ratio
    mod.type = "sine";
    mod.frequency.setValueAtTime(freq * 3.0, time);
    modGain.gain.setValueAtTime(freq * 1.45, time);
    modGain.gain.exponentialRampToValueAtTime(1, time + Math.min(0.28, ev.durationSec * 0.6));

    const peak = ev.velocity * 0.16;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.25, ev.durationSec));

    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, ev.panOffset)), time);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(panner);
    panner.connect(dest);

    const stopAt = time + Math.max(0.3, ev.durationSec) + 0.08;
    carrier.start(time);
    mod.start(time);
    carrier.stop(stopAt);
    mod.stop(stopAt);
    carrier.onended = () => {
      carrier.disconnect();
      mod.disconnect();
      modGain.disconnect();
      env.disconnect();
      panner.disconnect();
    };
    this.meterPeaks.fx = Math.min(1, ev.velocity * 0.85);
  }

  /** Juno / Prophet Unison Pluck Arpeggio, Dub Techno Stabs & Acid Leads */
  private triggerElectronicSynth(ev: HansStepEvent, time: number): void {
    if (!this.ctx || !this.buses.lead) return;
    const dest = this.buses.lead.hpf;
    const noteList = ev.notes && ev.notes.length > 0 ? ev.notes : ev.note ? [ev.note] : [];
    if (noteList.length === 0) return;

    const chordScale = 1 / Math.sqrt(noteList.length);
    const open = ev.arpOpen ?? 0.5;
    const isAcidLead = ev.synthVoice === "acid-lead";
    const peakGain =
      ev.velocity * (ev.isDubChord ? 0.2 : isAcidLead ? 0.18 : 0.15) * chordScale;

    noteList.forEach((n, idx) => {
      if (!this.ctx) return;
      const freq = noteToFreq(n);
      const t = time + (ev.isDubChord ? idx * 0.005 : 0);

      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = isAcidLead ? "square" : "sawtooth";
      osc2.type = ev.isDubChord ? "triangle" : "sawtooth";
      osc1.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq, t);
      osc1.detune.setValueAtTime(isAcidLead ? -5 : -8, t);
      osc2.detune.setValueAtTime(isAcidLead ? 5 : 8, t);

      const flt = this.ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.Q.value = isAcidLead ? Math.max(3.5, ev.resonance) : ev.resonance;
      const startCut = Math.min(10500, Math.max(480, ev.cutoff));
      const endCut = Math.max(240, startCut * (0.22 + open * 0.25));
      const fltDecay = ev.isDubChord ? 0.24 : isAcidLead ? 0.2 : 0.14 + open * 0.16;

      flt.frequency.setValueAtTime(startCut, t);
      flt.frequency.exponentialRampToValueAtTime(endCut, t + fltDecay);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peakGain, t + 0.004);
      env.gain.setTargetAtTime(0.0001, t + Math.max(0.04, ev.durationSec), 0.08 + open * 0.12);

      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, ev.panOffset)), t);

      let shaper: WaveShaperNode | null = null;
      osc1.connect(flt);
      osc2.connect(flt);
      if (isAcidLead) {
        shaper = this.ctx.createWaveShaper();
        shaper.curve = this.softClipCurve;
        flt.connect(shaper);
        shaper.connect(env);
      } else {
        flt.connect(env);
      }
      env.connect(panner);
      panner.connect(dest);

      const stopAt = t + ev.durationSec + 0.45;
      osc1.start(t);
      osc2.start(t);
      osc1.stop(stopAt);
      osc2.stop(stopAt);
      osc1.onended = () => {
        osc1.disconnect();
        osc2.disconnect();
        flt.disconnect();
        shaper?.disconnect();
        env.disconnect();
        panner.disconnect();
      };
    });
    this.meterPeaks.lead = Math.min(1, ev.velocity * 0.9);
  }

  /** Tucked High-Passed Harmonic Pad Glue (HPF 300Hz, slow fade, low gain) */
  private triggerGluePad(ev: HansStepEvent, time: number): void {
    if (!this.ctx || !this.buses.pad || !ev.notes) return;
    const dest = this.buses.pad.hpf;
    const chordScale = 1 / Math.sqrt(ev.notes.length);
    const peakGain = ev.velocity * 0.085 * chordScale;

    ev.notes.forEach((n, idx) => {
      if (!this.ctx) return;
      const freq = noteToFreq(n);
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc1.type = "sawtooth";
      osc2.type = "triangle";
      osc1.frequency.setValueAtTime(freq, time);
      osc2.frequency.setValueAtTime(freq, time);
      osc1.detune.setValueAtTime(-6, time);
      osc2.detune.setValueAtTime(6, time);

      const flt = this.ctx.createBiquadFilter();
      flt.type = "lowpass";
      flt.frequency.setValueAtTime(Math.min(1800, ev.cutoff), time);
      flt.Q.value = 0.8;

      const env = this.ctx.createGain();
      const atk = Math.min(0.9, ev.durationSec * 0.25);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(peakGain, time + atk);
      env.gain.setTargetAtTime(0.0001, time + Math.max(atk + 0.2, ev.durationSec), 0.35);

      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(idx % 2 === 0 ? -0.35 : 0.35, time);

      osc1.connect(flt);
      osc2.connect(flt);
      flt.connect(env);
      env.connect(panner);
      panner.connect(dest);

      const stopAt = time + ev.durationSec + 1.2;
      osc1.start(time);
      osc2.start(time);
      osc1.stop(stopAt);
      osc2.stop(stopAt);
      osc1.onended = () => {
        osc1.disconnect();
        osc2.disconnect();
        flt.disconnect();
        env.disconnect();
        panner.disconnect();
      };
    });
    this.meterPeaks.pad = Math.min(1, ev.velocity * 0.55);
  }

  /** Electronic White-Noise Riser & Downlifter Sweeps at Chapter Transitions */
  private triggerSweep(ev: HansStepEvent, time: number): void {
    if (!this.ctx || !this.noiseBuffer || !this.buses.fx) return;
    const dest = this.buses.fx.hpf;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = ev.resonance;

    const env = this.ctx.createGain();
    const dur = Math.max(0.4, ev.durationSec);
    const peak = ev.velocity * 0.12;

    if (ev.sweepKind === "riser") {
      bp.frequency.setValueAtTime(320, time);
      bp.frequency.exponentialRampToValueAtTime(4400, time + dur);
      env.gain.setValueAtTime(0.0001, time);
      env.gain.exponentialRampToValueAtTime(peak, time + dur * 0.92);
      env.gain.linearRampToValueAtTime(0.0001, time + dur);
    } else {
      bp.frequency.setValueAtTime(3800, time);
      bp.frequency.exponentialRampToValueAtTime(280, time + dur);
      env.gain.setValueAtTime(peak, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    }

    src.connect(bp);
    bp.connect(env);
    env.connect(dest);
    src.start(time);
    src.stop(time + dur + 0.05);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
    };
    this.meterPeaks.fx = Math.min(1, ev.velocity * 0.75);
  }

  private triggerEvent(ev: HansStepEvent, time: number, stepSec: number): void {
    if (ev.layer === "pad") {
      this.triggerGluePad(ev, time);
      return;
    }
    if (ev.layer === "bass") {
      this.triggerElectronicBass(ev, time);
      return;
    }
    if (ev.layer === "lead") {
      this.triggerElectronicSynth(ev, time);
      return;
    }
    if (ev.layer === "fx") {
      if (ev.synthVoice === "fm-bell") {
        this.triggerFmBell(ev, time);
      } else {
        this.triggerSweep(ev, time);
      }
      return;
    }

    // DRUMS (Electronic 808/909/Warehouse default, or Acoustic AVL Kit if selected in dropdown)
    const d = ev.drumParts;
    if (!d) return;
    const useAcoustic = this.currentMix?.drumMode === "kit";

    if (useAcoustic) {
      const playKit = (id: DrumSampleId, gain: number): boolean => {
        if (!this.ctx || !this.buses.drums) return false;
        const buf = drumSampleBank.getBuffer(id);
        if (!buf) {
          void drumSampleBank.loadDrum(this.ctx, id);
          return false;
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(Math.min(1, gain), time);
        src.connect(g);
        g.connect(this.buses.drums.hpf);
        src.start(time);
        src.onended = () => {
          src.disconnect();
          g.disconnect();
        };
        this.meterPeaks.drums = Math.min(1, Math.max(this.meterPeaks.drums, gain));
        return true;
      };

      if (d.kick) {
        if (!playKit("kick", ev.velocity * 0.65)) {
          this.triggerElectronicKick(time, ev.velocity, ev.drive, 0, stepSec);
        } else {
          this.triggerSidechainDuck(time, stepSec);
        }
      }
      if ((d.clap || d.snareRoll) && !playKit("snare", ev.velocity * 0.5)) {
        this.trigger909Clap(time, ev.velocity);
      }
      if (d.rim && !playKit("rimshot", ev.velocity * 0.38)) {
        this.trigger909Hat(time, ev.velocity * 0.6, false);
      }
      if (d.openHat && !playKit("openHat", ev.velocity * 0.3)) {
        this.trigger909Hat(time, ev.velocity, true);
      } else if (d.hat && !playKit("hat", ev.velocity * 0.26)) {
        this.trigger909Hat(time, ev.velocity, false);
      }
      if (d.ride) void playKit("ride", ev.velocity * 0.28);
      if (d.crash) void playKit("crash", ev.velocity * 0.35);
      return;
    }

    // Electronic 808 / 909 / Warehouse Techno Drum Machine
    if (d.kick) {
      this.triggerElectronicKick(time, ev.velocity, ev.drive, d.rumble ?? 0, stepSec);
    }
    if (d.clap) {
      this.trigger909Clap(time, ev.velocity);
    }
    if (d.snareRoll) {
      this.trigger909Clap(time, ev.velocity * 0.72);
    }
    if (d.rim && this.ctx && this.buses.drums) {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(980, time);
      osc.frequency.exponentialRampToValueAtTime(420, time + 0.024);
      env.gain.setValueAtTime(ev.velocity * 0.22, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.032);
      osc.connect(env);
      env.connect(this.buses.drums.hpf);
      osc.start(time);
      osc.stop(time + 0.04);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
      };
    }
    if (d.openHat) {
      this.trigger909Hat(time, ev.velocity, true);
    } else if (d.hat) {
      this.trigger909Hat(time, ev.velocity, false);
    }
    if (d.ride) {
      this.trigger909Hat(time, ev.velocity * 0.75, true);
    }
    if (d.crash && this.ctx && this.noiseBuffer && this.buses.drums) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.setValueAtTime(4500, time);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(ev.velocity * 0.14, time);
      env.gain.exponentialRampToValueAtTime(0.0001, time + 0.65);
      src.connect(hp);
      hp.connect(env);
      env.connect(this.buses.drums.hpf);
      src.start(time);
      src.stop(time + 0.7);
      src.onended = () => {
        src.disconnect();
        hp.disconnect();
        env.disconnect();
      };
    }
  }

  private triggerStep(event: StepEvent, time: number, stepSec: number): void {
    const mix = this.currentMix;
    if (!mix) return;

    // Live LPF automation
    for (const id of ALL_CHANNEL_IDS) {
      const bus = this.buses[id];
      const cfg = mix.channels[id];
      if (!bus || !cfg) continue;
      if (id === "drums") {
        bus.filter.frequency.setTargetAtTime(cfg.filterFreq, time, 0.045);
        this.liveLpf[id] = cfg.filterFreq;
        continue;
      }
      const scaled =
        id === "bass"
          ? Math.round(event.colAutoLpf * 0.45)
          : id === "pad"
          ? Math.round(event.colAutoLpf * 0.35)
          : event.colAutoLpf;
      const targetLpf = Math.max(260, Math.min(cfg.filterFreq, scaled));
      bus.filter.frequency.setTargetAtTime(targetLpf, time, 0.05);
      this.liveLpf[id] = targetLpf;
    }

    // Live Gain of all 5 layers driven by Waveform IRE bands
    const wf = event.colWaveformBands;
    const anySolo = Object.values(mix.channels).some((c) => c.solo);
    for (const id of ALL_CHANNEL_IDS) {
      const bus = this.buses[id];
      const cfg = mix.channels[id];
      if (!bus || !cfg) continue;
      const audible = anySolo ? cfg.solo : !cfg.mute;
      if (!audible) {
        this.liveGain[id] = 0;
        continue;
      }
      let wfScale = 1;
      if (id === "pad") wfScale = 0.5 + wf.mid * 0.4 + wf.spread * 0.15;
      else if (id === "bass") wfScale = 0.55 + wf.low * 0.55 + wf.spread * 0.15;
      else if (id === "lead") wfScale = 0.55 + wf.high * 0.55 + wf.mid * 0.2;
      else if (id === "drums") wfScale = 0.55 + wf.low * 0.25 + wf.high * 0.3 + wf.transient * 0.25;
      else if (id === "fx") wfScale = 0.5 + wf.high * 0.45 + wf.mean * 0.2;

      const targetGain = Math.min(1.2, cfg.gain * wfScale);
      bus.gain.gain.setTargetAtTime(targetGain, time, 0.06);
      this.liveGain[id] = targetGain;
    }

    for (const ev of event.events) {
      this.triggerEvent(ev, time, stepSec);
    }
  }

  playTouchNote(note: string, velocity = 0.7, layerId: ChannelId = "lead"): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const targetBus: LayerId = this.buses[layerId] ? layerId : "lead";
    this.triggerElectronicSynth(
      {
        layer: targetBus === "bass" ? "bass" : "lead",
        note,
        velocity,
        durationSec: 0.28,
        cutoff: 4200,
        resonance: 2.4,
        panOffset: 0,
        drive: 0.5,
        arpOpen: 0.7,
      },
      now
    );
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

export const audioEngine = new HansElectronicEngine();
