"use client";

import { useEffect, useRef } from "react";
import {
  computeWaveformData,
  type WaveformMode,
  type WaveformSource,
} from "@/lib/waveformMonitor";

export interface WaveformMonitorProps {
  source: WaveformSource | null;
  mode?: WaveformMode;
  /** Mutable ref (0..1) for zero-rerender playhead updates during playback */
  progressRef?: React.MutableRefObject<number>;
  /** Optional static/controlled progress (0..1) when progressRef is not used */
  progress?: number;
  isPlaying?: boolean;
  /** Optional adaptive thresholds from synesthesia.ts (0..100) */
  p25Lightness?: number;
  p75Lightness?: number;
  /** Show IRE graticule lines (0, 25, 50, 75, 100) */
  showGraticule?: boolean;
  /** Draw vertical playhead line (set false when overlaid on an existing playhead) */
  showPlayhead?: boolean;
  /** Transparent background for overlaying directly on top of an artwork */
  transparentBg?: boolean;
  lightMode?: boolean;
  className?: string;
}

const IRE_LEVELS = [0, 25, 50, 75, 100] as const;

export function WaveformMonitor({
  source,
  mode = "luma-color",
  progressRef,
  progress = 0,
  isPlaying = false,
  p25Lightness,
  p75Lightness,
  showGraticule = true,
  showPlayhead = true,
  transparentBg = false,
  lightMode = false,
  className = "",
}: WaveformMonitorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);

  // Pre-allocated scratch buffers reused across resizes/mode changes
  const scratchDensityRef = useRef<Float32Array | undefined>(undefined);
  const scratchImageRef = useRef<ImageData | undefined>(undefined);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 0,
    height: 0,
    dpr: 1,
  });
  const internalProgressRef = useRef<number>(progress);

  useEffect(() => {
    internalProgressRef.current = progress;
  }, [progress]);

  // Draw cached offscreen waveform + graticule + playhead onto visible canvas
  const drawFrame = () => {
    const canvas = canvasRef.current;
    const offscreen = offscreenRef.current;
    const { width, height, dpr } = sizeRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    if (transparentBg) {
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = "#0b0b0f";
      ctx.fillRect(0, 0, width, height);
    }

    // Graticule (0, 25, 50, 75, 100 IRE or center line for audio-wave)
    if (showGraticule) {
      ctx.lineWidth = 1;
      if (mode === "audio-wave") {
        const cy = Math.round(height * 0.5) + 0.5;
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        ctx.moveTo(0, cy);
        ctx.lineTo(width, cy);
        ctx.stroke();
      } else {
        ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.textBaseline = "middle";
        for (const ire of IRE_LEVELS) {
          const y = Math.round(height - 1 - (ire / 100) * (height - 2)) + 0.5;
          ctx.strokeStyle =
            ire === 0 || ire === 100
              ? "rgba(255,255,255,0.14)"
              : "rgba(255,255,255,0.07)";
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(width, y);
          ctx.stroke();

          if (ire > 0 && ire < 100) {
            ctx.fillStyle = "rgba(255,255,255,0.32)";
            ctx.fillText(mode === "chroma" ? `${ire}%` : `${ire}`, 4, y - 6);
          }
        }
      }
    }

    // Adaptive thresholds (only relevant for Luma / RGB / HSL views)
    if (mode !== "audio-wave" && mode !== "chroma" && typeof p25Lightness === "number") {
      const y25 =
        Math.round(
          height - 1 - (Math.min(100, Math.max(0, p25Lightness)) / 100) * (height - 2)
        ) + 0.5;
      ctx.strokeStyle = "rgba(96, 165, 250, 0.45)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y25);
      ctx.lineTo(width, y25);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (mode !== "audio-wave" && mode !== "chroma" && typeof p75Lightness === "number") {
      const y75 =
        Math.round(
          height - 1 - (Math.min(100, Math.max(0, p75Lightness)) / 100) * (height - 2)
        ) + 0.5;
      ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, y75);
      ctx.lineTo(width, y75);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Blit cached waveform bitmap
    if (offscreen) {
      ctx.drawImage(offscreen, 0, 0, width, height);
    }

    // Playhead synchronization
    if (showPlayhead) {
      const p = Math.min(
        1,
        Math.max(0, progressRef ? progressRef.current : internalProgressRef.current)
      );
      if (mode === "rgb-parade") {
        const bandW = width / 3;
        const colors = [
          "rgba(248, 113, 113, 0.85)",
          "rgba(74, 222, 128, 0.85)",
          "rgba(96, 165, 250, 0.85)",
        ];
        for (let b = 0; b < 3; b++) {
          const px = Math.round(b * bandW + p * bandW) + 0.5;
          ctx.strokeStyle = colors[b];
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(px, 0);
          ctx.lineTo(px, height);
          ctx.stroke();
        }
      } else {
        const px = Math.round(p * (width - 1)) + 0.5;
        ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
        ctx.fillRect(Math.max(0, px - 3), 0, 6, height);

        ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  const rebuildOffscreen = () => {
    const { width, height } = sizeRef.current;
    if (!source || width <= 0 || height <= 0) {
      offscreenRef.current = null;
      drawFrame();
      return;
    }

    const needed = width * height * 4;
    if (!scratchDensityRef.current || scratchDensityRef.current.length < needed) {
      scratchDensityRef.current = new Float32Array(needed);
    }

    const wf = computeWaveformData(source, width, height, mode, {
      lightMode,
      scratchDensity: scratchDensityRef.current,
      scratchImageData: scratchImageRef.current,
    });
    scratchImageRef.current = wf.imageData;

    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement("canvas");
    }
    const off = offscreenRef.current;
    if (off.width !== wf.width || off.height !== wf.height) {
      off.width = wf.width;
      off.height = wf.height;
    }
    const offCtx = off.getContext("2d");
    if (offCtx) {
      offCtx.putImageData(wf.imageData, 0, 0);
    }
    drawFrame();
  };

  // Observe container resize & DPR
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      sizeRef.current = { width, height, dpr };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      rebuildOffscreen();
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, mode, lightMode, showGraticule, showPlayhead, transparentBg, p25Lightness, p75Lightness]);

  // Redraw when static progress changes while paused
  useEffect(() => {
    if (!isPlaying) {
      drawFrame();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, isPlaying]);

  // rAF loop only while playing (zero React re-renders)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastDraw = 0;
    const minInterval = lightMode ? 33 : 0;

    const tick = (now: number) => {
      if (!lightMode || now - lastDraw >= minInterval) {
        lastDraw = now;
        drawFrame();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, lightMode, mode, showGraticule, p25Lightness, p75Lightness]);

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden ${
        transparentBg ? "bg-transparent" : "rounded-lg border border-white/10 bg-[#0b0b0f]"
      } ${className}`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
