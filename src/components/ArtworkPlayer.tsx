"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  Share2,
  Check,
  Loader2,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { ArtworkSummary, ChannelId, MixState } from "@/types/artwork";
import {
  CompiledScore,
  PixelGrid,
  StepEvent,
  compileScore,
  createDefaultMixState,
  extractImageGrid,
  hueToSemitone,
  matchesHsl,
  resolveChannelForPixel,
} from "@/lib/synesthesia";
import { audioEngine } from "@/lib/audioEngine";
import { decodeMixFromParam, encodeMixToParam } from "@/lib/mixShare";
import { AbletonConsole } from "./AbletonConsole";
import { WaveformMonitor } from "./WaveformMonitor";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function ArtworkPlayer({ artwork }: { artwork: ArtworkSummary }) {
  const searchParams = useSearchParams();
  const mixParam = searchParams.get("mix");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const seekRef = useRef<HTMLInputElement | null>(null);
  const stepTextRef = useRef<HTMLSpanElement | null>(null);

  // Refs for smooth animation with zero React re-renders
  const currentStepRef = useRef(0);
  const waveformProgressRef = useRef(0);
  const activeEventRef = useRef<StepEvent | null>(null);
  const isPlayingRef = useRef(false);
  const previewChannelRef = useRef<ChannelId | null>(null);

  const [grid, setGrid] = useState<PixelGrid | null>(null);
  const [mix, setMix] = useState<MixState>(() => {
    return decodeMixFromParam(mixParam) || createDefaultMixState(114);
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewChannel, setPreviewChannel] = useState<ChannelId | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [useFallbackThumb, setUseFallbackThumb] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isSmartphone, setIsSmartphone] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeImageUrl =
    useFallbackThumb && artwork.thumbnailUrl ? artwork.thumbnailUrl : artwork.imageUrl;
  const proxiedUrl = useMemo(
    () => `/api/image-proxy?url=${encodeURIComponent(activeImageUrl)}`,
    [activeImageUrl]
  );

  useEffect(() => {
    previewChannelRef.current = previewChannel;
  }, [previewChannel]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const check = () => setIsSmartphone(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("resize", check);
      document.removeEventListener("fullscreenchange", onFs);
      audioEngine.stop();
    };
  }, []);

  const score: CompiledScore | null = useMemo(() => {
    if (!grid) return null;
    return compileScore(grid, mix);
  }, [grid, mix]);

  const handleStepFromAudio = useCallback(
    (step: number, event: StepEvent) => {
      currentStepRef.current = step;
      activeEventRef.current = event;
      if (seekRef.current) {
        seekRef.current.value = String(step);
      }
      if (stepTextRef.current && score) {
        const cur = formatTime(step * score.stepDurationSec);
        const tot = formatTime(score.totalDurationSec);
        stepTextRef.current.textContent = `${cur} / ${tot}`;
      }
    },
    [score]
  );

  useEffect(() => {
    if (!score) return;
    audioEngine.applyMixState(mix);
    audioEngine.setScore(score, handleStepFromAudio);
  }, [score, mix, handleStepFromAudio]);

  const handleImageLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    try {
      const extracted = extractImageGrid(img);
      setGrid(extracted);
      setImageReady(true);
      if (!mixParam) {
        setMix(
          createDefaultMixState(
            extracted.suggestedBpm,
            extracted.suggestedMappingMode,
            extracted.chromaticProfile
          )
        );
      }
    } catch {
      setImageError(true);
    }
  }, [mixParam]);

  const handleTogglePlay = async () => {
    if (!score) return;
    await audioEngine.init(isSmartphone, mix);
    audioEngine.setScore(score, handleStepFromAudio);
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      await audioEngine.play();
      setIsPlaying(true);
    }
  };

  const handleRewind = () => {
    audioEngine.stop();
    currentStepRef.current = 0;
    waveformProgressRef.current = 0;
    activeEventRef.current = null;
    if (seekRef.current) seekRef.current.value = "0";
    if (stepTextRef.current && score) {
      stepTextRef.current.textContent = `00:00 / ${formatTime(score.totalDurationSec)}`;
    }
    setIsPlaying(false);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextStep = Number(e.target.value);
    currentStepRef.current = nextStep;
    if (score && score.steps.length > 0) {
      waveformProgressRef.current = (nextStep + 0.5) / score.steps.length;
    }
    audioEngine.seekToStep(nextStep);
    if (stepTextRef.current && score) {
      stepTextRef.current.textContent = `${formatTime(
        nextStep * score.stepDurationSec
      )} / ${formatTime(score.totalDurationSec)}`;
    }
    const canvas = overlayRef.current;
    if (canvas && score) {
      const cw = canvas.clientWidth || 800;
      const ch = canvas.clientHeight || 540;
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const playX = ((nextStep + 0.5) / score.steps.length) * canvas.width;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(playX, 0);
        ctx.lineTo(playX, canvas.height);
        ctx.stroke();
      }
    }
  };

  const handleResetMix = () => {
    if (!grid) return;
    setMix(
      createDefaultMixState(
        grid.suggestedBpm,
        grid.suggestedMappingMode,
        grid.chromaticProfile
      )
    );
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked
    }
  };

  const handleShare = async () => {
    const encoded = encodeMixToParam(mix);
    const url = `${window.location.origin}/artwork/${artwork.source}/${artwork.sourceId}?mix=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copia il link della tua creazione:", url);
    }
  };

  const handleCanvasInteract = async (
    e: React.PointerEvent<HTMLCanvasElement>
  ) => {
    if (!grid || !overlayRef.current) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const xNorm = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const yNorm = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const col = Math.min(grid.cols - 1, Math.floor(xNorm * grid.cols));
    const row = Math.min(grid.rows - 1, Math.floor(yNorm * grid.rows));
    const px = grid.pixels[row * grid.cols + col];
    if (!px) return;

    await audioEngine.init(isSmartphone, mix);
    const { semitone, octaveBoost } = hueToSemitone(px.h);
    const octave = (px.l < 40 ? 3 : px.l > 68 ? 5 : 4) + octaveBoost;
    const note = `${NOTE_NAMES[(semitone + mix.transpose + 12) % 12]}${octave}`;
    const channelId = resolveChannelForPixel(px, mix);
    audioEngine.playTouchNote(note, Math.max(0.35, px.s / 100), channelId);
  };

  const drawOverlay = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas || !grid) return;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw > 0 && ch > 0 && (canvas.width !== cw || canvas.height !== ch)) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const prevCh = previewChannelRef.current;
    if (prevCh) {
      const range = mix.channels[prevCh].hsl;
      const cellW = w / grid.cols;
      const cellH = h / grid.rows;
      ctx.fillStyle = "rgba(255, 255, 255, 0.32)";
      for (let y = 0; y < grid.rows; y++) {
        for (let x = 0; x < grid.cols; x++) {
          const px = grid.pixels[y * grid.cols + x];
          if (matchesHsl(px, range)) {
            ctx.fillRect(x * cellW, y * cellH, cellW + 0.5, cellH + 0.5);
          }
        }
      }
    }

    const step = currentStepRef.current;
    const total = score?.steps.length || grid.cols;
    const playX = ((step + 0.5) / total) * w;
    waveformProgressRef.current = (step + 0.5) / total;
    if (isPlayingRef.current || step > 0) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, h);
      ctx.stroke();
    }

    const ev = activeEventRef.current;
    if (ev) {
      ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textBaseline = "middle";
      for (const pt of ev.activePoints) {
        const py = Math.max(16, Math.min(h - 16, pt.yNorm * h));
        const radius = 5 + pt.intensity * 10;

        // Outer colored halo
        ctx.beginPath();
        ctx.arc(playX, py, radius, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = 0.35;
        ctx.fill();

        // Crisp colored dot + bright core
        ctx.beginPath();
        ctx.arc(playX, py, radius * 0.62, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = 0.95;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(playX, py, Math.max(2, radius * 0.24), 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = 0.95;
        ctx.fill();

        // Channel label pill next to the dot
        if (pt.label) {
          const textW = ctx.measureText(pt.label).width;
          const padX = 6;
          const pillW = textW + padX * 2;
          const pillH = 16;
          const placeLeft = playX + radius + pillW + 10 > w;
          const pillX = placeLeft ? playX - radius - 6 - pillW : playX + radius + 6;
          const pillY = py - pillH / 2;

          ctx.globalAlpha = 0.78;
          ctx.fillStyle = "#09090b";
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 4);
          ctx.fill();

          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = pt.color;
          ctx.fillText(pt.label, pillX + padX, py + 0.5);
        }
        ctx.globalAlpha = 1;
      }
    }
  }, [grid, mix, score?.steps.length]);

  useEffect(() => {
    drawOverlay();
  }, [drawOverlay, previewChannel, isPlaying]);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(drawOverlay, 60);
    return () => clearInterval(id);
  }, [isPlaying, drawOverlay]);

  return (
    <div
      ref={containerRef}
      className="relative flex h-dvh w-screen flex-col overflow-hidden bg-[#121212] text-white select-none"
    >
      {/* Floating Minimal Top Bar (Google Arts & Culture Viewing Room style) */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between bg-gradient-to-b from-black/75 via-black/30 to-transparent px-4 py-4 sm:px-7">
        <Link
          href="/"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/50 px-3.5 py-2 text-xs font-medium text-zinc-100 backdrop-blur-md transition hover:bg-black/80"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Galleria</span>
        </Link>

        <div className="mx-4 min-w-0 max-w-xl text-center">
          <h1 className="truncate text-sm font-medium tracking-tight text-white drop-shadow sm:text-base">
            {artwork.title}
          </h1>
          <p className="truncate text-[11px] text-zinc-300/90 drop-shadow sm:text-xs">
            {artwork.artist}
            {artwork.date ? `, ${artwork.date}` : ""} — {artwork.museum}
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Schermo intero"
            className="hidden h-9 w-9 items-center justify-center rounded-full bg-black/50 text-zinc-200 backdrop-blur-md transition hover:bg-black/80 sm:inline-flex cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-xs font-medium text-zinc-900 shadow-lg transition hover:bg-zinc-200 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span>Copiato</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Condividi</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Fullscreen Artwork Stage */}
      <main className="relative flex h-full w-full items-center justify-center p-2 sm:p-6">
        {!imageReady && !imageError && (
          <div className="flex flex-col items-center gap-3 text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin" />
            <span className="text-xs tracking-wide">
              Caricamento opera e lettura cromatica...
            </span>
          </div>
        )}

        {imageError && (
          <div className="rounded-2xl bg-black/70 px-6 py-5 text-center text-sm text-zinc-300 backdrop-blur-md">
            Impossibile caricare l&apos;immagine da questo museo.
            <div className="mt-3">
              <Link
                href="/"
                className="inline-block rounded-full bg-white px-4 py-1.5 text-xs font-medium text-zinc-900"
              >
                Torna alla galleria
              </Link>
            </div>
          </div>
        )}

        <div
          className={`flex max-h-full max-w-full flex-col items-center justify-center gap-4 lg:flex-row ${
            imageReady ? "flex" : "hidden"
          }`}
        >
          <div className="relative flex max-h-full max-w-full items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={proxiedUrl}
              alt={artwork.title}
              crossOrigin="anonymous"
              onLoad={handleImageLoad}
              onError={() => {
                if (!useFallbackThumb && artwork.thumbnailUrl && artwork.thumbnailUrl !== artwork.imageUrl) {
                  setUseFallbackThumb(true);
                } else {
                  setImageError(true);
                }
              }}
              className="max-h-[calc(100dvh-230px)] max-w-[calc(100vw-24px)] object-contain shadow-[0_30px_90px_rgba(0,0,0,0.9)] lg:max-h-[calc(100dvh-110px)] lg:max-w-[calc(100vw-460px)]"
            />
            <canvas
              ref={overlayRef}
              width={800}
              height={540}
              onPointerDown={handleCanvasInteract}
              className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
            />
          </div>

          {grid && (
            <aside className="flex w-full max-w-md flex-col rounded-xl border border-white/10 bg-[#0b0b0f]/90 p-3 shadow-2xl backdrop-blur-md lg:w-[340px] xl:w-[380px]">
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-zinc-400">
                <span className="font-mono uppercase tracking-wider text-zinc-300">
                  Waveform Luma (IRE)
                </span>
                <span className="font-mono text-[10px] text-zinc-500">
                  0–100%
                </span>
              </div>
              <div className="h-[130px] w-full lg:h-[220px]">
                <WaveformMonitor
                  source={grid}
                  mode="luma-color"
                  progressRef={waveformProgressRef}
                  isPlaying={isPlaying}
                  p25Lightness={grid.p25Lightness}
                  p75Lightness={grid.p75Lightness}
                />
              </div>
            </aside>
          )}
        </div>
      </main>

      {/* Floating Bottom Scrubber Bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4">
        <div className="pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-full border border-white/15 bg-black/70 px-4 py-2.5 shadow-2xl backdrop-blur-xl">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={!imageReady}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
            aria-label={isPlaying ? "Pausa" : "Riproduci"}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={handleRewind}
            disabled={!imageReady}
            title="Torna all'inizio"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          {/* Draggable / Seekable Scrubber */}
          <div className="flex flex-1 flex-col gap-0.5">
            <input
              ref={seekRef}
              type="range"
              min={0}
              max={score ? score.steps.length - 1 : 255}
              defaultValue={0}
              disabled={!imageReady}
              onChange={handleSeek}
              aria-label="Posizione riproduzione"
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/25 accent-white"
            />
            <div className="flex items-center justify-between text-[10px] text-zinc-300">
              <span className="font-mono truncate">
                {score && grid
                  ? `${grid.electronicMood} · ${score.rootNoteName} ${score.activeScale} · ${mix.bpm} BPM`
                  : "Analisi..."}
              </span>
              <span ref={stepTextRef} className="font-mono text-zinc-400 shrink-0 ml-2">
                00:00 / {score ? formatTime(score.totalDurationSec) : "00:00"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Ableton Console (Tablet & Desktop only) */}
      {score && (
        <AbletonConsole
          mix={mix}
          onChange={setMix}
          onReset={handleResetMix}
          previewChannel={previewChannel}
          onPreviewChannel={setPreviewChannel}
          rootNoteName={score.rootNoteName}
          activeScale={score.activeScale}
        />
      )}
    </div>
  );
}
