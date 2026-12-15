"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Play,
  Pause,
  Square,
  Share2,
  Check,
  Loader2,
  Volume2,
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
} from "@/lib/synesthesia";
import { audioEngine } from "@/lib/audioEngine";
import { decodeMixFromParam, encodeMixToParam } from "@/lib/mixShare";
import { AbletonConsole } from "./AbletonConsole";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function ArtworkPlayer({ artwork }: { artwork: ArtworkSummary }) {
  const searchParams = useSearchParams();
  const mixParam = searchParams.get("mix");

  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);

  const [grid, setGrid] = useState<PixelGrid | null>(null);
  const [mix, setMix] = useState<MixState>(() => {
    return decodeMixFromParam(mixParam) || createDefaultMixState(84);
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [activeEvent, setActiveEvent] = useState<StepEvent | null>(null);
  const [previewChannel, setPreviewChannel] = useState<ChannelId | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isSmartphone, setIsSmartphone] = useState(false);

  const proxiedUrl = useMemo(
    () => `/api/image-proxy?url=${encodeURIComponent(artwork.imageUrl)}`,
    [artwork.imageUrl]
  );

  useEffect(() => {
    const check = () => setIsSmartphone(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => {
      window.removeEventListener("resize", check);
      audioEngine.stop();
    };
  }, []);

  const score: CompiledScore | null = useMemo(() => {
    if (!grid) return null;
    return compileScore(grid, mix);
  }, [grid, mix]);

  // Sync score & mix with Tone.js engine
  useEffect(() => {
    if (!score) return;
    audioEngine.applyMixState(mix);
    audioEngine.setScore(score, (step, event) => {
      setCurrentStep(step);
      setActiveEvent(event);
    });
  }, [score, mix]);

  const handleImageLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    try {
      const extracted = extractImageGrid(img, 96, 64);
      setGrid(extracted);
      setImageReady(true);
      if (!mixParam) {
        setMix(createDefaultMixState(extracted.suggestedBpm));
      }
    } catch {
      setImageError(true);
    }
  }, [mixParam]);

  const handleTogglePlay = async () => {
    if (!score) return;
    await audioEngine.init(isSmartphone, mix);
    audioEngine.setScore(score, (step, event) => {
      setCurrentStep(step);
      setActiveEvent(event);
    });
    if (isPlaying) {
      audioEngine.pause();
      setIsPlaying(false);
    } else {
      audioEngine.play();
      setIsPlaying(true);
    }
  };

  const handleStop = () => {
    audioEngine.stop();
    setIsPlaying(false);
    setCurrentStep(0);
    setActiveEvent(null);
  };

  const handleResetMix = () => {
    if (!grid) return;
    setMix(createDefaultMixState(grid.suggestedBpm));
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

  // Interactive tap/click on the painting to play a live note from that pixel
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
    audioEngine.playTouchNote(note, Math.max(0.3, px.s / 100));
  };

  // Render visual overlay (Playhead + active synesthetic pulses + HSL preview mask)
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !grid) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // 1. Live HSL Mask Preview when hovering/adjusting sliders in Ableton Console
    if (previewChannel) {
      const range = mix.channels[previewChannel].hsl;
      const cellW = w / grid.cols;
      const cellH = h / grid.rows;
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      for (let y = 0; y < grid.rows; y++) {
        for (let x = 0; x < grid.cols; x++) {
          const px = grid.pixels[y * grid.cols + x];
          if (matchesHsl(px, range)) {
            ctx.fillRect(x * cellW, y * cellH, cellW + 0.5, cellH + 0.5);
          }
        }
      }
    }

    // 2. Playhead line
    const playX = ((currentStep + 0.5) / grid.cols) * w;
    if (isPlaying || currentStep > 0) {
      const grad = ctx.createLinearGradient(playX - 18, 0, playX + 18, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.22)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(playX - 18, 0, 36, h);

      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playX, 0);
      ctx.lineTo(playX, h);
      ctx.stroke();
    }

    // 3. Active synesthetic nodes
    if (activeEvent) {
      for (const pt of activeEvent.activePoints) {
        const py = pt.yNorm * h;
        const radius = 6 + pt.intensity * 16;
        ctx.beginPath();
        ctx.arc(playX, py, radius, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = 0.55;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(playX, py, radius * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = 0.9;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }, [grid, currentStep, isPlaying, activeEvent, previewChannel, mix]);

  return (
    <div className="flex min-h-screen flex-col bg-[#09090b] text-zinc-100">
      {/* Top Bar */}
      <header className="flex items-center justify-between border-b border-white/8 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/8 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Galleria</span>
        </Link>

        <div className="mx-3 min-w-0 flex-1 text-center">
          <h1 className="truncate text-sm font-medium text-white">
            {artwork.title}
          </h1>
          <p className="truncate text-xs text-zinc-400">
            {artwork.artist}
            {artwork.date ? ` · ${artwork.date}` : ""} · {artwork.museum}
          </p>
        </div>

        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/12 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Link copiato!</span>
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Condividi</span>
            </>
          )}
        </button>
      </header>

      {/* Center Stage: Artwork + Overlay Canvas */}
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-5 sm:px-8">
        <div className="relative flex max-h-[68vh] w-full max-w-5xl items-center justify-center">
          {!imageReady && !imageError && (
            <div className="flex h-72 w-full max-w-xl flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/5">
              <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
              <span className="text-xs text-zinc-400">
                Analisi cromatica dell&apos;opera in corso...
              </span>
            </div>
          )}

          {imageError && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-sm text-rose-200">
              Impossibile caricare l&apos;immagine dal museo. Prova un&apos;altra opera dalla galleria.
            </div>
          )}

          <div
            className={`relative overflow-hidden rounded-xl shadow-[0_25px_80px_rgba(0,0,0,0.85)] ring-1 ring-white/10 ${
              imageReady ? "block" : "hidden"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={proxiedUrl}
              alt={artwork.title}
              crossOrigin="anonymous"
              onLoad={handleImageLoad}
              onError={() => setImageError(true)}
              className="max-h-[64vh] w-auto max-w-full select-none object-contain"
            />
            <canvas
              ref={overlayRef}
              width={640}
              height={420}
              onPointerDown={handleCanvasInteract}
              className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
              title="Tocca o clicca sul quadro per suonare quel colore"
            />
          </div>
        </div>

        {/* Minimal Transport Controls */}
        <div className="mt-6 flex w-full max-w-xl flex-col items-center gap-3">
          <div className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#121217] px-4 py-2.5 shadow-xl">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={!imageReady}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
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
              onClick={handleStop}
              disabled={!imageReady}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
              aria-label="Stop"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>

            {/* Progress Bar */}
            <div className="flex flex-1 flex-col gap-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-indigo-400 transition-all duration-100"
                  style={{
                    width: grid
                      ? `${Math.round(((currentStep + 1) / grid.cols) * 100)}%`
                      : "0%",
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span className="font-mono">
                  {score
                    ? `${score.rootNoteName} ${score.activeScale} · ${mix.bpm} BPM`
                    : "Preparazione..."}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500">
                  <Volume2 className="h-3 w-3" />
                  {isSmartphone ? "Modalità Light" : "Tocca il quadro per suonare"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>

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
