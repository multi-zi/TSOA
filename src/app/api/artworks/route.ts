import { NextRequest, NextResponse } from "next/server";
import { searchAllMuseums } from "@/lib/museums";
import { getCuratedPlaylist } from "@/lib/curatedPlaylist";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") || "";
  const pageRaw = Number(request.nextUrl.searchParams.get("page") || "1");
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1;

  const artworks = q.trim()
    ? await searchAllMuseums(q, page)
    : page === 1
    ? await getCuratedPlaylist()
    : [];

  return NextResponse.json(
    { artworks, page },
    {
      headers: {
        "Cache-Control": q
          ? "public, s-maxage=300, stale-while-revalidate=600"
          : "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}
