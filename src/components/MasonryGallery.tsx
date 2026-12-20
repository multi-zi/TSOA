"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  X,
  Loader2,
  Upload,
  Play,
  ArrowUp,
  Music2,
} from "lucide-react";
import { ArtworkSummary } from "@/types/artwork";
import { prepareUploadedArtwork } from "@/lib/uploadStore";

const FILTER_TABS = [
  { id: "all", label: "Tutti", query: "" },
  { id: "impressionism", label: "Impressionismo", query: "Monet" },
  { id: "vangogh", label: "Van Gogh", query: "Van Gogh" },
  { id: "modern", label: "Moderno", query: "Kandinsky" },
  { id: "night", label: "Notturni", query: "Night" },
] as const;

export function MasonryGallery() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [artworks, setArtworks] = useState<ArtworkSummary[]>([]);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [showScrollTop, setShowScrollTop] = useState(false);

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
      setHasMore(Boolean(searchQuery.trim()) && list.length > 0);
    } catch {
      setArtworks([]);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMore || loading || !activeQuery.trim()) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const nextPage = page + 1;
    try {
      const url = `/api/artworks?q=${encodeURIComponent(activeQuery.trim())}&page=${nextPage}`;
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
          setHasMore(false);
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

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore();
        }
      },
      { rootMargin: "600px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore]);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 360);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveFilter("custom");
    setActiveQuery(query);
    void loadArtworks(query);
  };

  const handleSelectFilter = (tab: (typeof FILTER_TABS)[number]) => {
    setActiveFilter(tab.id);
    setQuery(tab.query);
    setActiveQuery(tab.query);
    void loadArtworks(tab.query);
  };

  const handleClear = () => {
    setActiveFilter("all");
    setQuery("");
    setActiveQuery("");
    void loadArtworks("");
  };

  const heroImageUrl = useMemo(() => {
    const first = artworks[0];
    if (!first) return null;
    return `/api/image-proxy?url=${encodeURIComponent(first.thumbnailUrl || first.imageUrl)}`;
  }, [artworks]);

  return (
    <div className="min-h-screen bg-[#131313] text-[#999999]">
      {/* Hidden File Input for Local Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const uploaded = await prepareUploadedArtwork(file);
          if (uploaded) {
            router.push("/upload");
          }
        }}
      />

      {/* Fixed Dark Header (#0B0B0B, Agatha style) */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.04] bg-[#0B0B0B] px-4 lg:px-[45px]">
        <div className="flex h-[68px] items-center justify-between gap-4">
          <Link
            href="/"
            onClick={handleClear}
            className="flex items-baseline gap-3 text-white transition hover:opacity-85"
          >
            <span className="text-[18px] font-bold uppercase tracking-[4px] text-white">
              TSOA
            </span>
            <span className="hidden text-[11px] font-light uppercase tracking-[2.5px] text-[#999999] sm:inline">
              The Sound of Art
            </span>
          </Link>

          <nav className="flex items-center gap-5 lg:gap-8">
            <button
              type="button"
              onClick={handleClear}
              className={`agatha-underline py-1 text-[13px] font-medium uppercase tracking-[1px] transition cursor-pointer ${
                activeFilter === "all"
                  ? "agatha-underline-active text-white"
                  : "text-[#999999] hover:text-white"
              }`}
            >
              Playlist
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="agatha-underline inline-flex items-center gap-1.5 py-1 text-[13px] font-medium uppercase tracking-[1px] text-[#CECECE] transition hover:text-white cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-[#987F28]" />
              <span>Carica Opera</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Atmospheric Full-Bleed Hero Header (Agatha Dark alter-heading) */}
      <section className="relative overflow-hidden pt-[118px] pb-[150px] lg:pt-[150px] lg:pb-[195px]">
        {heroImageUrl && (
          <div
            className="pointer-events-none absolute inset-0 bg-cover bg-[50%_44%] opacity-35 blur-[2px] scale-105"
            style={{ backgroundImage: `url("${heroImageUrl}")` }}
          />
        )}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.62) 0%, #131313 100%)",
          }}
        />
        <div className="relative z-[2] mx-auto max-w-4xl px-5 text-center">
          <h1 className="text-[28px] font-thin uppercase leading-[1.2] tracking-[4px] text-[#DDDDDD] sm:text-[38px] sm:tracking-[6px]">
            The Sound of Art
          </h1>
          <div className="mt-3 flex items-center justify-center gap-2 text-[12px] font-normal uppercase tracking-[1.5px] text-[#999999]">
            <button
              type="button"
              onClick={handleClear}
              className="transition hover:text-white cursor-pointer"
            >
              Home
            </button>
            <span>/</span>
            <span className="text-[#DCDCDC]">
              {activeQuery ? `Ricerca: ${activeQuery}` : "Playlist Curata"}
            </span>
          </div>
        </div>
      </section>

      {/* Overlapping Main Content Section (-mt-[100px], rgba(0,0,0,0.4) wrap) */}
      <main className="relative z-[2] -mt-[100px] px-3 pb-14 lg:px-[30px]">
        <div className="mx-auto max-w-[1920px] rounded-[4px] bg-black/40 p-5 lg:p-[40px]">
          {/* Top Filters & Search Bar */}
          <div className="mb-[36px] flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <div className="mb-2 text-[11px] font-normal uppercase tracking-[1.5px] text-[#777777]">
                Filters
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {FILTER_TABS.map((tab) => {
                  const isActive = activeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectFilter(tab)}
                      className={`agatha-underline py-1 text-[13px] font-normal uppercase tracking-[1px] transition cursor-pointer ${
                        isActive
                          ? "agatha-underline-active text-white"
                          : "text-[#999999] hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <form onSubmit={handleSearch} className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#999999]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="CERCA NEI MUSEI..."
                  className="w-full rounded-[30px] border-2 border-[rgba(167,167,167,0.2)] bg-black/50 py-1.5 pl-9 pr-8 text-[12px] uppercase tracking-[0.8px] text-[#E2E2E2] placeholder-[#777777] outline-none transition focus:border-white/40 focus:bg-black/80"
                />
                {query && (
                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Cancella ricerca"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#999999] hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </form>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-[30px] border-2 border-[rgba(167,167,167,0.25)] bg-[rgba(154,154,154,0.12)] px-4 py-1.5 text-[12px] font-medium uppercase tracking-[1px] text-[#E2E2E2] transition hover:border-white/50 hover:bg-[rgba(179,179,179,0.2)] hover:text-white cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[#987F28]" />
                <span>Carica</span>
              </button>
            </div>
          </div>

          {/* 5-Column Agatha Dark Masonry Grid */}
          {loading ? (
            <div className="columns-1 gap-[25px] sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5">
              {Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className="mb-[25px] break-inside-avoid rounded-[4px] bg-white/[0.04] animate-pulse"
                  style={{ height: `${210 + (idx % 4) * 55}px` }}
                />
              ))}
            </div>
          ) : artworks.length === 0 ? (
            <div className="py-24 text-center">
              <p className="text-[14px] uppercase tracking-[1.5px] text-[#999999]">
                Nessuna opera trovata per questa ricerca.
              </p>
              <button
                type="button"
                onClick={handleClear}
                className="mt-5 rounded-[30px] border-2 border-[rgba(167,167,167,0.25)] bg-[rgba(154,154,154,0.16)] px-5 py-2 text-[12px] uppercase tracking-[1px] text-white transition hover:bg-[#444444] cursor-pointer"
              >
                Torna alla Playlist Curata
              </button>
            </div>
          ) : (
            <div className="columns-1 gap-[20px] xl:gap-[25px] sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5">
              {artworks.map((art) => (
                <article
                  key={art.id}
                  className="group mb-[25px] break-inside-avoid"
                >
                  <Link
                    href={`/artwork/${art.source}/${art.sourceId}`}
                    className="block"
                  >
                    <div className="relative overflow-hidden rounded-[4px] bg-[#0B0B0B] shadow-[0_0_0_1px_#000]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/image-proxy?url=${encodeURIComponent(
                          art.thumbnailUrl || art.imageUrl
                        )}`}
                        alt={art.title}
                        loading="lazy"
                        className="block h-auto w-full rounded-[4px] object-cover"
                      />

                      {/* Circular hover audio action icon (Agatha .album-share behavior) */}
                      <span
                        aria-hidden="true"
                        className="absolute right-[10px] top-[10px] z-[9] flex h-[32px] w-[32px] items-center justify-center rounded-full bg-black/45 text-[#EEEEEE] opacity-100 scale-100 transition-all duration-200 md:opacity-0 md:scale-80 md:group-hover:opacity-100 md:group-hover:scale-100 hover:bg-black/75"
                      >
                        <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                      </span>
                    </div>

                    {/* Caption Outside (.caption-outside centered uppercase) */}
                    <div className="pt-[14px] text-center">
                      <h2 className="truncate text-[14px] font-medium uppercase tracking-[1px] text-[#CECECE] transition-colors duration-200 group-hover:text-white">
                        {art.title}
                      </h2>
                      <p className="mt-[4px] truncate text-[11px] font-normal uppercase tracking-[0.8px] text-[#999999]">
                        {art.artist}
                        {art.date ? ` · ${art.date}` : ""}
                      </p>
                    </div>
                  </Link>
                </article>
              ))}
            </div>
          )}

          {/* Infinite Scroll Sentinel / Info Bar */}
          <div
            ref={sentinelRef}
            className="mt-[40px] flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-6 text-[11px] uppercase tracking-[1.2px] text-[#777777] sm:flex-row"
          >
            <div className="inline-flex items-center gap-2">
              <Music2 className="h-3.5 w-3.5 text-[#987F28]" />
              <span>HANS v2 · Electronic Synesthesia Engine</span>
            </div>
            <div>
              {loadingMore ? (
                <span className="inline-flex items-center gap-2 text-[#CECECE]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Caricamento opere...
                </span>
              ) : (
                <span>
                  {artworks.length}{" "}
                  {artworks.length === 1 ? "Opera" : "Opere"} nella vista corrente
                </span>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Agatha Dark Footer (#0B0B0B) */}
      <footer className="border-t border-white/[0.04] bg-[#0B0B0B] px-5 py-[18px] lg:px-[40px]">
        <div className="mx-auto flex max-w-[1920px] flex-col items-center justify-between gap-2 text-[11px] font-normal uppercase tracking-[1.2px] text-[#999999] sm:flex-row">
          <span>TSOA — The Sound of Art · Open Access Collections</span>
          <span className="text-[#777777]">
            OKLab · Waveform IRE/Chroma · Web Audio DSP
          </span>
        </div>
      </footer>

      {/* Circular Scroll-to-Top Button (Agatha .scrolltotop) */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Torna in alto"
          className="fixed bottom-[18px] right-[15px] z-40 flex h-[30px] w-[30px] items-center justify-center rounded-full border-2 border-[#999999] bg-[#0B0B0B]/80 text-[#999999] transition hover:border-white hover:text-white cursor-pointer"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
