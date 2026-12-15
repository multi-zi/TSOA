import { NextRequest, NextResponse } from "next/server";
import { searchAllMuseums } from "@/lib/museums";

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") || "";
  const artworks = await searchAllMuseums(q);

  return NextResponse.json(
    { artworks },
    {
      headers: {
        "Cache-Control": q
          ? "public, s-maxage=300, stale-while-revalidate=600"
          : "no-store",
      },
    }
  );
}
