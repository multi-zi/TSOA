import { NextRequest, NextResponse } from "next/server";

const ALLOWED_HOSTS = new Set([
  "www.artic.edu",
  "openaccess-cdn.clevelandart.org",
  "images.metmuseum.org",
  "upload.wikimedia.org",
  "thumb.wikimedia.org",
  "iiif.micr.io",
]);

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get("url");
  if (!rawUrl) {
    return NextResponse.json({ error: "Missing url parameter" }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.has(parsed.hostname)) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 });
  }

  // AIC IIIF only allows specific widths (e.g. 843, 600, 400); rewrite legacy 900/1000/500
  let fetchUrl = parsed.toString();
  if (parsed.hostname === "www.artic.edu") {
    fetchUrl = fetchUrl
      .replace("/full/900,/", "/full/843,/")
      .replace("/full/1000,/", "/full/843,/")
      .replace("/full/500,/", "/full/400,/");
  }

  const isWikimedia = parsed.hostname.endsWith("wikimedia.org");
  const headers: Record<string, string> = {
    "User-Agent": isWikimedia
      ? "TSOA-Synesthesia/1.0 (https://github.com/multi-zi/TSOA)"
      : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
  };
  if (parsed.hostname === "www.artic.edu") {
    headers["Referer"] = "https://www.artic.edu/";
  }

  try {
    const upstream = await fetch(fetchUrl, {
      headers,
      signal: AbortSignal.timeout(35000),
    });

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: "Upstream image fetch failed" },
        { status: upstream.status || 502 }
      );
    }

    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Image proxy timeout or error" }, { status: 504 });
  }
}
