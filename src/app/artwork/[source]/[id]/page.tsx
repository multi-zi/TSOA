import React, { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getArtworkBySourceAndId } from "@/lib/museums";
import { MuseumSource } from "@/types/artwork";
import { ArtworkPlayer } from "@/components/ArtworkPlayer";

const VALID_SOURCES = new Set<MuseumSource>([
  "aic",
  "cma",
  "met",
  "wikimedia",
  "google_art",
  "rijksmuseum",
  "walters",
]);

interface PageProps {
  params: Promise<{ source: string; id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { source, id } = await params;
  if (!VALID_SOURCES.has(source as MuseumSource)) {
    return { title: "Opera non trovata — TSOA" };
  }
  const artwork = await getArtworkBySourceAndId(source as MuseumSource, id);
  if (!artwork) {
    return { title: "Opera non trovata — TSOA" };
  }

  const title = `${artwork.title} — ${artwork.artist} | TSOA Sinestesia`;
  const description = `Ascolta la traduzione musicale di "${artwork.title}" (${artwork.museum}) su TSOA.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: artwork.thumbnailUrl }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [artwork.thumbnailUrl],
    },
  };
}

async function ArtworkLoader({
  params,
}: {
  params: Promise<{ source: string; id: string }>;
}) {
  const { source, id } = await params;
  if (!VALID_SOURCES.has(source as MuseumSource)) {
    notFound();
  }

  const artwork = await getArtworkBySourceAndId(source as MuseumSource, id);
  if (!artwork) {
    notFound();
  }

  return <ArtworkPlayer artwork={artwork} />;
}

export default function ArtworkPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-xs text-zinc-400">
          Caricamento opera...
        </div>
      }
    >
      <ArtworkLoader params={params} />
    </Suspense>
  );
}
