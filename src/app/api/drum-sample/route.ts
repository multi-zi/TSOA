import { NextRequest, NextResponse } from "next/server";

const BASE_URL = "https://djgoons.com/shared/samples/Acoustic%20Drums/";

const ALLOWED_DRUM_PATHS = new Set([
  "Kicks/Black Kick 22 v4.wav",
  "Snares/Black Snare v4.wav",
  "Snares/Black Snare Rim v4.wav",
  "Snares/Sidestick v4.wav",
  "Hi-Hats/Hat Closed v4.wav",
  "Hi-Hats/Hat Semi Open v4.wav",
  "Hi-Hats/Hat Pedal v4.wav",
  "Toms/Black Tom 12 v4.wav",
  "Toms/Black Tom 13 v4.wav",
  "Toms/Black Floor Tom 16 v4.wav",
  "Cymbals/Crash 16 v4.wav",
  "Cymbals/Ride 20 v3.wav",
  "Cymbals/Ride 20 Bell v4.wav",
  "Cymbals/Splash 10 v4.wav",
  "Percussion/Cowbell v4.wav",
  "Percussion/Tambourine v4.wav",
]);

export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("path");
  if (!path || !ALLOWED_DRUM_PATHS.has(path)) {
    return NextResponse.json({ error: "Invalid drum sample path" }, { status: 400 });
  }

  const encodedPath = path
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");

  try {
    const upstream = await fetch(`${BASE_URL}${encodedPath}`, {
      next: { revalidate: 2592000 },
    });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Upstream drum sample unavailable" },
        { status: upstream.status }
      );
    }

    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "public, max-age=2592000, immutable",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch drum sample" },
      { status: 502 }
    );
  }
}
