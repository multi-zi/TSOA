"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";

export type SpectrogramPalette = "magma" | "viridis" | "ice" | Uint8ClampedArray;

export interface SpectrogramCanvasHandle {
  /** Temporarily wakes the rAF loop (e.g. for touch-note decay when paused) */
  wake: () => void;
  /** Clears the waterfall canvas */
  clear: () => void;
}

export interface SpectrogramCanvasProps {
  /** Optional Web Audio AnalyserNode */
  analyser?: AnalyserNode | null;
  /** Optional zero-allocation callback from audioEngine.fillFrequencyData */
  fillFrequencyData?: (target: Uint8Array<ArrayBuffer>) => void;
  /** Sample rate in Hz (used when fillFrequencyData is passed without analyser) */
  sampleRate?: number;
  /** Number of FFT bins (used when fillFrequencyData is passed without analyser) */
  frequencyBinCount?: number;
  isPlaying: boolean;
  /** Increment to wake rendering temporarily when isPlaying is false */
  wakeTrigger?: number;
  palette?: SpectrogramPalette;
  scrollStepPx?: number;
  lightMode?: boolean;
  showLabels?: boolean;
  className?: string;
}

const FREQ_MIN_HZ = 40;
const FREQ_MAX_HZ = 16000;
const LABEL_FREQS = [
  { hz: 60, text: "60Hz" },
  { hz: 250, text: "250Hz" },
  { hz: 1000, text: "1k" },
  { hz: 4000, text: "4k" },
  { hz: 12000, text: "12k" },
] as const;

function buildPaletteLut(palette: SpectrogramPalette): Uint8ClampedArray {
  if (palette instanceof Uint8ClampedArray && palette.length >= 256 * 3) {
    return palette;
  }

  const lut = new Uint8ClampedArray(256 * 3);
  const stops: Record<
    "magma" | "viridis" | "ice",
    Array<[number, number, number, number]>
  > = {
    magma: [
      [0.0, 8, 8, 14],
      [0.2, 42, 16, 78],
      [0.45, 138, 38, 112],
      [0.7, 224, 92, 62],
      [0.88, 250, 186, 68],
      [1.0, 252, 248, 198],
    ],
    viridis: [
      [0.0, 10, 12, 22],
      [0.25, 52, 42, 118],
      [0.5, 34, 128, 142],
      [0.75, 92, 198, 98],
      [1.0, 248, 232, 48],
    ],
    ice: [
      [0.0, 8, 10, 16],
      [0.3, 18, 54, 98],
      [0.6, 36, 152, 206],
      [0.85, 132, 226, 246],
      [1.0, 245, 252, 255],
    ],
  };

  const selected =
    typeof palette === "string" ? stops[palette] ?? stops.magma : stops.magma;

  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = selected[0];
    let s1 = selected[selected.length - 1];
    for (let k = 0; k < selected.length - 1; k++) {
      if (t >= selected[k][0] && t <= selected[k + 1][0]) {
        s0 = selected[k];
        s1 = selected[k + 1];
        break;
      }
    }
    const span = Math.max(0.0001, s1[0] - s0[0]);
    const f = (t - s0[0]) / span;
    const o = i * 3;
    lut[o] = Math.round(s0[1] + (s1[1] - s0[1]) * f);
    lut[o + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * f);
    lut[o + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * f);
  }
  return lut;
}

export const SpectrogramCanvas = forwardRef<
  SpectrogramCanvasHandle,
  SpectrogramCanvasProps
>(function SpectrogramCanvas(
  {
    analyser = null,
    fillFrequencyData,
    sampleRate = 48000,
    frequencyBinCount = 1024,
    isPlaying,
    wakeTrigger = 0,
    palette = "magma",
    scrollStepPx = 2,
    lightMode = false,
    showLabels = true,
    className = "",
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const fftBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const colImageDataRef = useRef<ImageData | null>(null);
  const lutRef = useRef<Uint8ClampedArray>(buildPaletteLut(palette));
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 0,
    height: 0,
    dpr: 1,
  });

  const rafIdRef = useRef<number>(0);
  const isLoopRunningRef = useRef<boolean>(false);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const silentFramesRef = useRef<number>(0);

  isPlayingRef.current = isPlaying;

  useEffect(() => {
    lutRef.current = buildPaletteLut(palette);
  }, [palette]);

  const drawLabels = () => {
    const overlay = overlayCanvasRef.current;
    const { width, height, dpr } = sizeRef.current;
    if (!overlay || width <= 0 || height <= 0) return;

    const ctx = overlay.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (showLabels) {
      const logMin = Math.log10(FREQ_MIN_HZ);
      const logSpan = Math.log10(FREQ_MAX_HZ) - logMin;
      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textBaseline = "middle";

      for (const item of LABEL_FREQS) {
        const norm = (Math.log10(item.hz) - logMin) / logSpan;
        const y = Math.round(height - 1 - norm * (height - 2)) + 0.5;
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(14, y);
        ctx.stroke();

        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.fillText(item.text, 4, Math.max(8, Math.min(height - 8, y - 6)));
      }
    }
    ctx.restore();
  };

  const ensureBuffers = (binCount: number, height: number, stepPx: number) => {
    if (!fftBufferRef.current || fftBufferRef.current.length !== binCount) {
      fftBufferRef.current = new Uint8Array(new ArrayBuffer(binCount));
    }
    if (
      !colImageDataRef.current ||
      colImageDataRef.current.width !== stepPx ||
      colImageDataRef.current.height !== height
    ) {
      colImageDataRef.current = new ImageData(stepPx, height);
    }
  };

  const startLoop = () => {
    if (isLoopRunningRef.current) return;
    isLoopRunningRef.current = true;
    silentFramesRef.current = 0;

    let lastFrameTime = 0;
    const minInterval = lightMode ? 33 : 0;

    const tick = (now: number) => {
      if (lightMode && now - lastFrameTime < minInterval) {
        rafIdRef.current = requestAnimationFrame(tick);
        return;
      }
      lastFrameTime = now;

      const wfCanvas = waterfallCanvasRef.current;
      const { width, height } = sizeRef.current;
      const activeBinCount =
        analyser?.frequencyBinCount ?? frequencyBinCount;
      const activeSampleRate = analyser?.context.sampleRate ?? sampleRate;

      if (wfCanvas && width > 0 && height > 0 && activeBinCount > 0) {
        const stepPx = Math.max(1, Math.min(4, Math.floor(scrollStepPx)));
        ensureBuffers(activeBinCount, height, stepPx);

        const fft = fftBufferRef.current!;
        const colImg = colImageDataRef.current!;

        if (analyser) {
          analyser.getByteFrequencyData(fft);
        } else if (fillFrequencyData) {
          fillFrequencyData(fft);
        } else {
          fft.fill(0);
        }

        // Check if signal is silent
        let maxEnergy = 0;
        for (let i = 0; i < fft.length; i++) {
          if (fft[i] > maxEnergy) maxEnergy = fft[i];
        }

        if (!isPlayingRef.current && maxEnergy <= 2) {
          silentFramesRef.current++;
          if (silentFramesRef.current >= 8) {
            isLoopRunningRef.current = false;
            return;
          }
        } else {
          silentFramesRef.current = 0;
        }

        const ctx = wfCanvas.getContext("2d");
        if (ctx) {
          // Shift existing waterfall left by stepPx
          if (width > stepPx) {
            ctx.drawImage(
              wfCanvas,
              stepPx,
              0,
              width - stepPx,
              height,
              0,
              0,
              width - stepPx,
              height
            );
          }

          // Render new FFT column with logarithmic frequency axis (40Hz..16kHz)
          const lut = lutRef.current;
          const out = colImg.data;
          const nyquist = activeSampleRate * 0.5;
          const logMin = Math.log10(FREQ_MIN_HZ);
          const logSpan = Math.log10(Math.min(FREQ_MAX_HZ, nyquist)) - logMin;

          for (let y = 0; y < height; y++) {
            const norm = (height - 1 - y) / Math.max(1, height - 1);
            const freq = Math.pow(10, logMin + norm * logSpan);
            const binFloat = (freq / nyquist) * (activeBinCount - 1);
            const b0 = Math.max(0, Math.min(activeBinCount - 1, Math.floor(binFloat)));
            const b1 = Math.max(0, Math.min(activeBinCount - 1, b0 + 1));
            const frac = binFloat - b0;
            const val = Math.min(
              255,
              Math.max(0, Math.round(fft[b0] * (1 - frac) + fft[b1] * frac))
            );

            const lutIdx = val * 3;
            const r = lut[lutIdx];
            const g = lut[lutIdx + 1];
            const b = lut[lutIdx + 2];

            for (let sx = 0; sx < stepPx; sx++) {
              const o = (y * stepPx + sx) * 4;
              out[o] = r;
              out[o + 1] = g;
              out[o + 2] = b;
              out[o + 3] = 255;
            }
          }

          ctx.putImageData(colImg, Math.max(0, width - stepPx), 0);
        }
      }

      rafIdRef.current = requestAnimationFrame(tick);
    };

    rafIdRef.current = requestAnimationFrame(tick);
  };

  useImperativeHandle(ref, () => ({
    wake: () => startLoop(),
    clear: () => {
      const wfCanvas = waterfallCanvasRef.current;
      const { width, height } = sizeRef.current;
      if (!wfCanvas || width <= 0 || height <= 0) return;
      const ctx = wfCanvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#08080e";
        ctx.fillRect(0, 0, width, height);
      }
    },
  }));

  // ResizeObserver + high-DPI overlay
  useEffect(() => {
    const container = containerRef.current;
    const wfCanvas = waterfallCanvasRef.current;
    const overlay = overlayCanvasRef.current;
    if (!container || !wfCanvas || !overlay) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      sizeRef.current = { width, height, dpr };

      // Waterfall uses 1:1 CSS pixels for fast putImageData / self-drawImage scrolling
      wfCanvas.width = width;
      wfCanvas.height = height;
      const wfCtx = wfCanvas.getContext("2d");
      if (wfCtx) {
        wfCtx.fillStyle = "#08080e";
        wfCtx.fillRect(0, 0, width, height);
      }

      // Overlay uses full devicePixelRatio for razor-sharp frequency labels
      overlay.width = Math.round(width * dpr);
      overlay.height = Math.round(height * dpr);
      overlay.style.width = `${width}px`;
      overlay.style.height = `${height}px`;
      drawLabels();
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLabels]);

  // Start rAF when playing or woken
  useEffect(() => {
    if (isPlaying || wakeTrigger > 0) {
      startLoop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, wakeTrigger, lightMode, analyser, fillFrequencyData]);

  // Cleanup rAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }
      isLoopRunningRef.current = false;
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden rounded-lg border border-white/10 bg-[#08080e] ${className}`}
    >
      <canvas ref={waterfallCanvasRef} className="block h-full w-full" />
      <canvas
        ref={overlayCanvasRef}
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />
    </div>
  );
});
