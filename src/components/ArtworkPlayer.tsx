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
  Sparkles,
} from "lucide-react";
import {
  ArtworkSummary,
  ChannelId,
  HansContextProfile,
  MixState,
} from "@/types/artwork";
import {
  CompiledScore,
  PixelGrid,
  StepEvent,
  compileScore,
  createDefaultMixState,
  extractImageGrid,
  hueToSemitone,
  matchesHsl,
  resolveLayerForPixel,
} from "@/lib/hans";
import { audioEngine } from "@/lib/audioEngine";
import { decodeMixFromParam, encodeMixToParam } from "@/lib/mixShare";
import { AbletonConsole } from "./AbletonConsole";
import { WaveformMonitor } from "./WaveformMonitor";
import { SpectrogramCanvas } from "./SpectrogramCanvas";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

const VIBE_LABELS: Record<HansContextProfile["vibe"], string> = {
  serene: "Serena",
  melancholic: "Malinconica",
  dramatic: "Drammatica",
  joyful: "Solare",
  mystical: "Mistica",
  turbulent: "Turbolenta",
  dreamy: "Onirica",
  somber: "Cupa",
  euphoric: "Euforica",
  nostalgic: "Nostalgica",
  balanced: "Equilibrata",
};

export function ArtworkPlayer({ artwork }: { artwork: ArtworkSummary }) {
  const searchParams = useSearchParams();
  const mixParam = searchParams.get("mix");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const seekRef = useRef<HTMLInputElement | null>(null);
  const stepTextRef = useRef<HTMLSpanElement | null>(null);

  const currentStepRef = useRef(0);
  const waveformProgressRef = useRef(0);
  const activeEventRef = useRef<StepEvent | null>(null);
  const isPlayingRef = useRef(false);
  const previewChannelRef = useRef<ChannelId | null>(null);

  const [grid, setGrid] = useState<PixelGrid | null>(null);
  const [hansContext, setHansContext] = useState<HansContextProfile | null>(null);
  const [mix, setMix] = useState<MixState>(() => {
    return decodeMixFromParam(mixParam) || createDefaultMixState(112);
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [wakeTrigger, setWakeTrigger] = useState(0);
  const [previewChannel, setPreviewChannel] = useState<ChannelId | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [useFallbackThumb, setUseFallbackThumb] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [imgNaturalSize, setImgNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const isLocalImage =
    artwork.source === "upload" ||
    artwork.imageUrl.startsWith("data:") ||
    artwork.imageUrl.startsWith("blob:");

  const activeUrl =
    useFallbackThumb && artwork.thumbnailUrl
      ? artwork.thumbnailUrl
      : artwork.imageUrl;

  const proxiedUrl = isLocalImage
    ? activeUrl
    : `/api/image-proxy?url=${encodeURIComponent(activeUrl)}`;

  // Fetch HANS context (Gemini + Google Search Grounding, or Gemini Vision for uploads)
  useEffect(() => {
    let cancelled = false;
    async function loadHansContext() {
      try {
        let payload: Record<string, unknown> = {
          title: artwork.title,
          artist: artwork.artist,
          date: artwork.date,
        };
        if (isLocalImage && activeUrl.startsWith("data:")) {
          const match = /^data:([^;]+);base64,(.+)$/.exec(activeUrl);
          if (match) {
            payload = { mimeType: match[1], imageBase64: match[2] };
          }
        }
        const res = await fetch("/api/hans-context", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return;
        const data = (await res.json()) as HansContextProfile;
        if (!cancelled) {
          setHansContext(data);
        }
      } catch {
        // Visual fallback continues seamlessly
      }
    }
    void loadHansContext();
    return () => {
      cancelled = true;
    };
  }, [artwork.title, artwork.artist, artwork.date, isLocalImage, activeUrl]);

  const score: CompiledScore | null = useMemo(() => {
    if (!grid) return null;
    return compileScore(grid, mix);
  }, [grid, mix]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    previewChannelRef.current = previewChannel;
  }, [previewChannel]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      audioEngine.stop();
    };
  }, []);

  // Measure the 65% stage box to scale the painting maximally with exact aspect ratio
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      setStageSize((prev) =>
        prev.width === w && prev.height === h ? prev : { width: w, height: h }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fittedBox = useMemo(() => {
    if (
      !imgNaturalSize ||
      imgNaturalSize.width <= 0 ||
      imgNaturalSize.height <= 0 ||
      stageSize.width <= 0 ||
      stageSize.height <= 0
    ) {
      return null;
    }
    const stageRatio = stageSize.width / stageSize.height;
    const imgRatio = imgNaturalSize.width / imgNaturalSize.height;
    if (imgRatio > stageRatio) {
      const width = stageSize.width;
      const height = Math.max(1, Math.floor(width / imgRatio));
      return { width, height };
    }
    const height = stageSize.height;
    const width = Math.max(1, Math.floor(height * imgRatio));
    return { width, height };
  }, [imgNaturalSize, stageSize]);

  useEffect(() => {
    audioEngine.applyMixState(mix);
  }, [mix]);

  // Re-extract grid when HANS context arrives so BPM/scale/mood reflect the emotional vibe
  useEffect(() => {
    if (!imageReady || !imgRef.current || !hansContext) return;
    try {
      const extracted = extractImageGrid(imgRef.current, hansContext);
      setGrid(extracted);
      if (!mixParam) {
        setMix(
          createDefaultMixState(
            extracted.suggestedBpm,
            extracted.layerProfile,
            extracted.energyScore,
            hansContext
          )
        );
      }
    } catch {
      // ignore
    }
  }, [hansContext, imageReady, mixParam]);

  useEffect(() => {
    if (!score) return;
    audioEngine.setScore(score, (step, event) => {
      currentStepRef.current = step;
      activeEventRef.current = event;
      waveformProgressRef.current = event.colNorm;
      if (seekRef.current && document.activeElement !== seekRef.current) {
        seekRef.current.value = String(step);
      }
      if (stepTextRef.current) {
        stepTextRef.current.textContent = `${formatTime(
          step * score.stepDurationSec
        )} / ${formatTime(score.totalDurationSec)}`;
      }
    });
  }, [score]);

  const handleImageLoad = () => {
    const img = imgRef.current;
    if (!img) return;
    try {
      setImgNaturalSize({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
      const extracted = extractImageGrid(img, hansContext);
      setGrid(extracted);
      if (!mixParam) {
        setMix(
          createDefaultMixState(
            extracted.suggestedBpm,
            extracted.layerProfile,
            extracted.energyScore,
            hansContext
          )
        );
      }
      setImageReady(true);
    } catch {
      setImageError(true);
    }
  };

  const handleTogglePlay = async () => {
    if (!score) return;
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      const isMobile =
        typeof navigator !== "undefined" &&
        /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
      await audioEngine.init(isMobile, mix);
      audioEngine.setScore(score, (step, event) => {
        currentStepRef.current = step;
        activeEventRef.current = event;
        waveformProgressRef.current = event.colNorm;
        if (seekRef.current && document.activeElement !== seekRef.current) {
          seekRef.current.value = String(step);
        }
        if (stepTextRef.current) {
          stepTextRef.current.textContent = `${formatTime(
            step * score.stepDurationSec
          )} / ${formatTime(score.totalDurationSec)}`;
        }
      });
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
  };

  const handleResetMix = () => {
    if (!grid) return;
    setMix(
      createDefaultMixState(
        grid.suggestedBpm,
        grid.layerProfile,
        grid.energyScore,
        hansContext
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
      // ignore
    }
  };

  const handleShare = async () => {
    if (isLocalImage) return;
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

  const handleCanvasInteract = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!grid || !overlayRef.current) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const xNorm = Math.min(0.999, Math.max(0, (e.clientX - rect.left) / rect.width));
    const yNorm = Math.min(0.999, Math.max(0, (e.clientY - rect.top) / rect.height));
    const gx = Math.floor(xNorm * grid.cols);
    const gy = Math.floor(yNorm * grid.rows);
    const px = grid.pixels[gy * grid.cols + gx];
    if (!px) return;

    const isMobile =
      typeof navigator !== "undefined" &&
      /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    await audioEngine.init(isMobile, mix);
    const { semitone } = hueToSemitone(px.h);
    const octave = px.l > 65 ? 5 : px.l < 30 ? 3 : 4;
    const note = `${NOTE_NAMES[(semitone + mix.transpose + 12) % 12]}${octave}`;
    const targetChannel = resolveLayerForPixel(px, mix);
    audioEngine.playTouchNote(note, 0.72, targetChannel);
    setWakeTrigger((n) => n + 1);
  };

  const drawOverlay = useCallback(() => {
    const canvas = overlayRef.current;
    if (!canvas || !grid) return;

    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 540;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);

    const preview = previewChannelRef.current;
    if (preview) {
      const range = mix.channels[preview].hsl;
      const cellW = w / grid.cols;
      const cellH = h / grid.rows;
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = mix.channels[preview].color;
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

        ctx.beginPath();
        ctx.arc(playX, py, radius, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = 0.35;
        ctx.fill();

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
  }, [drawOverlay, previewChannel, isPlaying, fittedBox]);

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
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between bg-gradient-to-b from-black/75 via-black/30 to-transparent px-4 py-4 sm:px-7">
        <Link
          href="/"
          className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-black/50 px-3.5 py-2 text-xs font-medium text-zinc-100 backdrop-blur-md transition hover:bg-black/80"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Playlist</span>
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

          {!isLocalImage && (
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
          )}
        </div>
      </header>

      <main className="relative h-full w-full px-3 pt-16 pb-[84px] sm:px-4">
        {!imageReady && !imageError && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 text-zinc-400">
            <Loader2 className="h-7 w-7 animate-spin" />
            <span className="text-xs tracking-wide">
              HANS sta leggendo l&apos;opera e le Waveform...
            </span>
          </div>
        )}

        {imageError && (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4">
            <div className="rounded-2xl bg-black/70 px-6 py-5 text-center text-sm text-zinc-300 backdrop-blur-md">
              Impossibile caricare l&apos;immagine.
              <div className="mt-3">
                <Link
                  href="/"
                  className="inline-block rounded-full bg-white px-4 py-1.5 text-xs font-medium text-zinc-900"
                >
                  Torna alla Playlist
                </Link>
              </div>
            </div>
          </div>
        )}

        <div
          className={`grid h-full w-full grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-4 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)] lg:grid-rows-1 ${
            imageReady ? "visible opacity-100" : "invisible pointer-events-none opacity-0"
          }`}
        >
          {/* 65% Stage: painting scales to fill maximum area while keeping exact aspect ratio */}
          <div
            ref={stageRef}
            className="relative flex h-full w-full min-h-0 min-w-0 items-center justify-center overflow-hidden"
          >
            <div
              className="relative shrink-0"
              style={
                fittedBox
                  ? { width: `${fittedBox.width}px`, height: `${fittedBox.height}px` }
                  : { maxWidth: "100%", maxHeight: "100%" }
              }
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={imgRef}
                src={proxiedUrl}
                alt={artwork.title}
                crossOrigin="anonymous"
                onLoad={handleImageLoad}
                onError={() => {
                  if (
                    !useFallbackThumb &&
                    artwork.thumbnailUrl &&
                    artwork.thumbnailUrl !== artwork.imageUrl
                  ) {
                    setUseFallbackThumb(true);
                  } else {
                    setImageError(true);
                  }
                }}
                className="block h-full w-full object-contain shadow-[0_24px_80px_rgba(0,0,0,0.88)]"
              />
              <canvas
                ref={overlayRef}
                width={800}
                height={540}
                onPointerDown={handleCanvasInteract}
                className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
              />
            </div>
          </div>

          {/* 35% Side Panel: HANS Vibe + Luma Color Waveform + Live Spectrogram */}
          {grid && (
            <aside className="flex max-h-[34dvh] w-full min-w-0 flex-col gap-3.5 self-center overflow-y-auto rounded-xl border border-white/10 bg-[#0b0b0f]/90 p-3.5 shadow-2xl backdrop-blur-md lg:max-h-full">
              {hansContext && (
                <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-amber-400">
                    <span className="inline-flex items-center gap-1.5 truncate font-mono text-[10px] uppercase tracking-wider">
                      <Sparkles className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        HANS · Vibe {VIBE_LABELS[hansContext.vibe]}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-zinc-500">
                      {hansContext.source === "gemini-search"
                        ? "Google Search"
                        : hansContext.source === "gemini-vision"
                        ? "Vision AI"
                        : "Visiva"}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-zinc-300">
                    {hansContext.summary}
                  </p>
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
                  <span className="truncate font-mono uppercase tracking-wider text-zinc-300">
                    Waveform
                  </span>
                  <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide text-zinc-100">
                    Luma Color
                  </span>
                </div>
                <div className="h-[100px] w-full lg:h-[185px]">
                  <WaveformMonitor
                    source={grid}
                    mode="luma-color"
                    progressRef={waveformProgressRef}
                    isPlaying={isPlaying}
                    p25Lightness={grid.p25Lightness}
                    p75Lightness={grid.p75Lightness}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
                  <span className="truncate font-mono uppercase tracking-wider text-zinc-300">
                    Spettrogramma Live
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                    40Hz–16k
                  </span>
                </div>
                <div className="h-[84px] w-full lg:h-[145px]">
                  <SpectrogramCanvas
                    fillFrequencyData={(buf) => audioEngine.fillFrequencyData(buf)}
                    sampleRate={audioEngine.getSampleRate()}
                    frequencyBinCount={audioEngine.getFrequencyBinCount() || 1024}
                    isPlaying={isPlaying}
                    wakeTrigger={wakeTrigger}
                  />
                </div>
              </div>
            </aside>
          )}
        </div>
      </main>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4">
        <div className="pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-full border border-white/15 bg-black/70 px-4 py-2.5 shadow-2xl backdrop-blur-xl">
          <button
            type="button"
            disabled={!score}
            onClick={handleTogglePlay}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 transition hover:scale-105 disabled:opacity-40 cursor-pointer"
            aria-label={isPlaying ? "Pausa" : "Riproduci"}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 translate-x-0.5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={handleRewind}
            title="Torna all'inizio"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-300 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
              <span className="truncate font-medium">
                {grid ? `${grid.electronicMood} · ${score?.rootNoteName} ${score?.activeScale}` : "..."}
                {" · "}
                {mix.bpm} BPM
              </span>
              <span
                ref={stepTextRef}
                className="shrink-0 font-mono text-[10px] text-zinc-400"
              >
                00:00 / {score ? formatTime(score.totalDurationSec) : "00:00"}
              </span>
            </div>

            <input
              ref={seekRef}
              type="range"
              min={0}
              max={score ? Math.max(0, score.steps.length - 1) : 0}
              defaultValue={0}
              onChange={handleSeek}
              className="h-1 w-full accent-white cursor-pointer"
            />
          </div>
        </div>
      </div>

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
