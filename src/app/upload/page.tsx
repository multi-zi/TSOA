"use client";

import React, { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Upload, ArrowLeft } from "lucide-react";
import { ArtworkPlayer } from "@/components/ArtworkPlayer";
import type { ArtworkSummary } from "@/types/artwork";

const STORAGE_KEY = "tsoa_uploaded_artwork";

const subscribeNoop = () => () => {};

function readStoredArtwork(): ArtworkSummary | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ArtworkSummary;
    return parsed && parsed.imageUrl ? parsed : null;
  } catch {
    return null;
  }
}

export default function UploadArtworkPage() {
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
  const [uploadedArtwork, setUploadedArtwork] = useState<ArtworkSummary | null>(null);

  const artwork = uploadedArtwork ?? (isClient ? readStoredArtwork() : null);

  const handleFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      const next: ArtworkSummary = {
        id: `upload:${Date.now()}`,
        source: "upload",
        sourceId: String(Date.now()),
        title: file.name.replace(/\.[^.]+$/, "") || "Opera Personale",
        artist: "Caricamento Locale",
        date: new Date().getFullYear().toString(),
        museum: "Collezione Personale",
        imageUrl: dataUrl,
        thumbnailUrl: dataUrl,
        aspectRatio: 1,
      };
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      setUploadedArtwork(next);
    };
    reader.readAsDataURL(file);
  };

  if (!isClient) {
    return <div className="h-dvh w-screen bg-[#121212]" />;
  }

  if (artwork) {
    return <ArtworkPlayer artwork={artwork} />;
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#121212] px-6 text-white">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900/80 p-8 text-center shadow-2xl">
        <Upload className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="mt-4 text-lg font-medium">Carica la tua immagine</h1>
        <p className="mt-2 text-xs text-zinc-400">
          Seleziona un dipinto, una fotografia o una tua opera dal dispositivo:
          HANS la analizzerà in locale nel browser.
        </p>

        <label className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200">
          <Upload className="h-4 w-4" />
          Scegli immagine
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
        </label>

        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Torna alla Playlist
          </Link>
        </div>
      </div>
    </div>
  );
}
