"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search, Shuffle, X, Music2 } from "lucide-react";
import { ArtworkSummary } from "@/types/artwork";

export function MasonryGallery() {
  const [artworks, setArtworks] = useState<ArtworkSummary[]>([]);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const loadArtworks = useCallback(async (searchQuery: string) => {
    setLoading(true);
    try {
      const url = searchQuery.trim()
        ? `/api/artworks?q=${encodeURIComponent(searchQuery.trim())}`
        : "/api/artworks";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load artworks");
      const data = await res.json();
      setArtworks(Array.isArray(data.artworks) ? data.artworks : []);
    } catch {
      setArtworks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/artworks", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        if (active) {
          setArtworks(Array.isArray(data.artworks) ? data.artworks : []);
        }
      })
      .catch(() => {
        if (active) setArtworks([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(query);
    loadArtworks(query);
  };

  const handleClear = () => {
    setQuery("");
    setActiveQuery("");
    loadArtworks("");
  };

  const handleShuffle = () => {
    setQuery("");
    setActiveQuery("");
    loadArtworks("");
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      {/* Minimal Header + Search */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#09090b]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center justify-between">
            <Link href="/" onClick={handleClear} className="flex items-center gap-2.5 group">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 via-amber-400 to-indigo-500 text-zinc-950 shadow-sm">
                <Music2 className="h-4 w-4" />
              </div>
              <div>
                <span className="text-sm font-semibold tracking-wider text-white uppercase">
                  TSOA
                </span>
                <span className="ml-2 hidden text-xs text-zinc-400 sm:inline">
                  Sinestesia Cromatica
                </span>
              </div>
            </Link>

            <button
              type="button"
              onClick={handleShuffle}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50 sm:hidden cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Random
            </button>
          </div>

          <form
            onSubmit={handleSearch}
            className="flex w-full items-center gap-2 sm:max-w-md md:max-w-lg"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cerca opera, artista, stile (es. Monet, Van Gogh, blu)..."
                className="w-full rounded-xl border border-white/10 bg-white/5 py-2 pl-9 pr-8 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-white/25 focus:bg-white/8"
              />
              {query && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Cancella ricerca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-white px-4 py-2 text-xs font-medium text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
            >
              Cerca
            </button>
            <button
              type="button"
              onClick={handleShuffle}
              disabled={loading}
              title="Carica nuove opere casuali"
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50 sm:inline-flex cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Random
            </button>
          </form>
        </div>
      </header>

      {/* Main Masonry Grid */}
      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">
        {activeQuery && !loading && (
          <div className="mb-4 flex items-center justify-between text-xs text-zinc-400">
            <span>
              Risultati per <strong className="text-white">&ldquo;{activeQuery}&rdquo;</strong> ({artworks.length} opere)
            </span>
            <button
              type="button"
              onClick={handleClear}
              className="text-zinc-400 underline underline-offset-4 hover:text-white cursor-pointer"
            >
              Torna alla selezione casuale
            </button>
          </div>
        )}

        {loading ? (
          <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4 xl:columns-5">
            {Array.from({ length: 15 }).map((_, i) => (
              <div
                key={i}
                className="mb-3 break-inside-avoid animate-pulse rounded-xl bg-white/5 sm:mb-4"
                style={{
                  aspectRatio: i % 3 === 0 ? "0.75" : i % 2 === 0 ? "1.35" : "1",
                }}
              />
            ))}
          </div>
        ) : artworks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="text-sm text-zinc-400">
              Nessuna opera trovata per questa ricerca.
            </p>
            <button
              type="button"
              onClick={handleShuffle}
              className="mt-4 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
            >
              Carica opere casuali
            </button>
          </div>
        ) : (
          <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4 xl:columns-5">
            {artworks.map((art) => (
              <ArtworkTile key={art.id} artwork={art} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

function ArtworkTile({ artwork }: { artwork: ArtworkSummary }) {
  const [src, setSrc] = useState(artwork.thumbnailUrl);
  const [hidden, setHidden] = useState(false);

  if (hidden) return null;

  return (
    <Link
      href={`/artwork/${artwork.source}/${artwork.sourceId}`}
      className="group relative mb-3 block break-inside-avoid overflow-hidden rounded-xl bg-zinc-900 sm:mb-4"
      style={{ aspectRatio: artwork.aspectRatio }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`${artwork.title} — ${artwork.artist}`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => {
          const proxied = `/api/image-proxy?url=${encodeURIComponent(artwork.thumbnailUrl)}`;
          if (src !== proxied) {
            setSrc(proxied);
          } else {
            setHidden(true);
          }
        }}
        className="h-full w-full object-cover transition duration-500 ease-out group-hover:scale-[1.03]"
      />

      {/* Hover Overlay (Desktop) & Subtle Caption (Mobile) */}
      <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/35 to-transparent p-3.5 opacity-0 transition-opacity duration-300 group-hover:opacity-100 sm:p-4">
        <p className="line-clamp-2 text-sm font-medium leading-snug text-white">
          {artwork.title}
        </p>
        <p className="mt-1 line-clamp-1 text-xs text-zinc-300">
          {artwork.artist}
        </p>
        <span className="mt-2 inline-block text-[10px] tracking-wide text-zinc-400 uppercase">
          {artwork.museum}
        </span>
      </div>
    </Link>
  );
}
