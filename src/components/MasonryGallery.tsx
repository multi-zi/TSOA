"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Shuffle, X, Loader2, Upload } from "lucide-react";
import { ArtworkSummary } from "@/types/artwork";

export function MasonryGallery() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [artworks, setArtworks] = useState<ArtworkSummary[]>([]);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingMoreRef = useRef(false);

  const loadArtworks = useCallback(async (searchQuery: string) => {
    setLoading(true);
    setPage(1);
    setHasMore(true);
    try {
      const url = searchQuery.trim()
        ? `/api/artworks?q=${encodeURIComponent(searchQuery.trim())}&page=1`
        : "/api/artworks?page=1";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load artworks");
      const data = await res.json();
      const list = Array.isArray(data.artworks) ? data.artworks : [];
      setArtworks(list);
      setHasMore(list.length > 0);
    } catch {
      setArtworks([]);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore || loading) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const nextPage = page + 1;
    try {
      const url = activeQuery.trim()
        ? `/api/artworks?q=${encodeURIComponent(activeQuery.trim())}&page=${nextPage}`
        : `/api/artworks?page=${nextPage}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load more");
      const data = await res.json();
      const incoming: ArtworkSummary[] = Array.isArray(data.artworks)
        ? data.artworks
        : [];
      if (incoming.length === 0) {
        setHasMore(false);
      } else {
        setArtworks((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          const fresh = incoming.filter((a) => !seen.has(a.id));
          return [...prev, ...fresh];
        });
        setPage(nextPage);
      }
    } catch {
      // Keep current list on transient error
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [activeQuery, hasMore, loading, page]);

  useEffect(() => {
    let active = true;
    fetch("/api/artworks?page=1", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        if (active) {
          const list = Array.isArray(data.artworks) ? data.artworks : [];
          setArtworks(list);
          setHasMore(list.length > 0);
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

  // Infinite scroll IntersectionObserver
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: "650px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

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

  return (
    <div className="min-h-screen bg-white text-[#202124]">
      {/* Google Arts & Culture inspired Header */}
      <header className="sticky top-0 z-30 border-b border-[#e8eaed] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1760px] flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center justify-between">
            <Link
              href="/"
              onClick={handleClear}
              className="flex items-baseline gap-2.5"
            >
              <span className="text-xl font-normal tracking-tight text-[#202124]">
                TSOA
              </span>
              <span className="text-sm font-light text-[#5f6368]">
                Art &amp; Synesthesia
              </span>
            </Link>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#202124] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-black sm:hidden cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Carica
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file || !file.type.startsWith("image/")) return;
              const reader = new FileReader();
              reader.onload = () => {
                const dataUrl = typeof reader.result === "string" ? reader.result : "";
                if (!dataUrl) return;
                const uploaded: ArtworkSummary = {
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
                  sessionStorage.setItem("tsoa_uploaded_artwork", JSON.stringify(uploaded));
                } catch {
                  // ignore quota errors
                }
                router.push("/upload");
              };
              reader.readAsDataURL(file);
            }}
          />

          <form
            onSubmit={handleSearch}
            className="flex w-full items-center gap-2 sm:max-w-xl"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5f6368]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cerca altri artisti o opere nei musei..."
                className="w-full rounded-full bg-[#f1f3f4] py-2.5 pl-10 pr-9 text-sm text-[#202124] placeholder-[#5f6368] outline-none transition focus:bg-white focus:ring-2 focus:ring-[#1a73e8]/30 focus:shadow-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Cancella ricerca"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5f6368] hover:text-[#202124] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleClear}
              disabled={loading}
              title="Torna alla Playlist Curata"
              className="hidden items-center gap-1.5 rounded-full border border-[#dadce0] bg-white px-4 py-2.5 text-xs font-medium text-[#3c4043] transition hover:bg-[#f8f9fa] disabled:opacity-50 sm:inline-flex cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Playlist
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Carica una tua immagine o opera"
              className="hidden items-center gap-1.5 rounded-full bg-[#202124] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-black sm:inline-flex cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Carica immagine
            </button>
          </form>
        </div>
      </header>

      {/* Main Gallery Masonry with larger tiles */}
      <main className="mx-auto max-w-[1760px] px-4 py-6 sm:px-8 sm:py-8">
        {activeQuery && !loading && (
          <div className="mb-5 flex items-center justify-between border-b border-[#e8eaed] pb-3 text-sm text-[#5f6368]">
            <span>
              Risultati per{" "}
              <strong className="font-medium text-[#202124]">
                &ldquo;{activeQuery}&rdquo;
              </strong>{" "}
              ({artworks.length} opere)
            </span>
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-medium text-[#1a73e8] hover:underline cursor-pointer"
            >
              Mostra tutte
            </button>
          </div>
        )}

        {loading ? (
          <div className="columns-1 gap-5 sm:columns-2 sm:gap-6 lg:columns-3 2xl:columns-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="mb-5 break-inside-avoid animate-pulse rounded-sm bg-[#f1f3f4] sm:mb-6"
                style={{
                  aspectRatio: i % 3 === 0 ? "0.75" : i % 2 === 0 ? "1.35" : "1",
                }}
              />
            ))}
          </div>
        ) : artworks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-28 text-center">
            <p className="text-sm text-[#5f6368]">
              Nessuna opera trovata per questa ricerca.
            </p>
            <button
              type="button"
              onClick={handleClear}
              className="mt-4 rounded-full border border-[#dadce0] px-5 py-2 text-xs font-medium text-[#202124] hover:bg-[#f8f9fa] cursor-pointer"
            >
              Carica opere casuali
            </button>
          </div>
        ) : (
          <>
            <div className="columns-1 gap-5 sm:columns-2 sm:gap-6 lg:columns-3 2xl:columns-4">
              {artworks.map((art) => (
                <ArtworkTile key={art.id} artwork={art} />
              ))}
            </div>

            {/* Infinite scroll sentinel */}
            <div
              ref={sentinelRef}
              className="flex h-24 items-center justify-center"
            >
              {loadingMore && (
                <div className="flex items-center gap-2 text-xs text-[#5f6368]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Caricamento altre opere...</span>
                </div>
              )}
            </div>
          </>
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
      className="group relative mb-5 block break-inside-avoid overflow-hidden rounded-sm bg-[#f1f3f4] sm:mb-6"
      style={{ aspectRatio: artwork.aspectRatio }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`${artwork.title} — ${artwork.artist}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          const proxied = `/api/image-proxy?url=${encodeURIComponent(artwork.thumbnailUrl)}`;
          if (src !== proxied) {
            setSrc(proxied);
          } else {
            setHidden(true);
          }
        }}
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
      />

      {/* Google Arts & Culture style hover darken + Title & Artist */}
      <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/30 to-transparent p-5 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
        <p className="line-clamp-2 text-base font-medium leading-snug text-white">
          {artwork.title}
        </p>
        <p className="mt-1 line-clamp-1 text-xs text-zinc-200">
          {artwork.artist}
        </p>
        <span className="mt-2 text-[10px] tracking-wide text-zinc-300/80 uppercase">
          {artwork.museum}
        </span>
      </div>
    </Link>
  );
}
