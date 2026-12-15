import { ArtworkSummary, MuseumSource } from "@/types/artwork";

const USER_AGENT = "TSOA-Synesthesia/1.0 (https://github.com/multi-zi/TSOA)";

function cleanText(input: string | undefined | null, fallback: string): string {
  if (!input) return fallback;
  const stripped = input.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  return stripped || fallback;
}

function clampAspect(w?: number | null, h?: number | null): number {
  if (!w || !h || w <= 0 || h <= 0) return 1.25;
  const ratio = w / h;
  return Math.min(2.2, Math.max(0.5, Number(ratio.toFixed(2))));
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 1. Art Institute of Chicago (CC0)
async function fetchAIC(query: string, limit: number, pageNum = 1): Promise<ArtworkSummary[]> {
  try {
    const page = query
      ? pageNum
      : ((Math.floor(Math.random() * 30) + pageNum) % 45) + 1;
    const url = new URL("https://api.artic.edu/api/v1/artworks/search");
    if (query) url.searchParams.set("q", query);
    url.searchParams.set("query[term][is_public_domain]", "true");
    url.searchParams.set(
      "fields",
      "id,title,artist_title,artist_display,date_display,image_id,thumbnail,medium_display,classification_title"
    );
    url.searchParams.set("page", String(page));
    url.searchParams.set("limit", String(limit));

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5500),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.data) ? data.data : [];

    return items
      .filter((item: Record<string, unknown>) => Boolean(item.image_id))
      .map((item: Record<string, unknown>) => {
        const imageId = String(item.image_id);
        const thumb = item.thumbnail as { width?: number; height?: number } | undefined;
        const artistRaw =
          (item.artist_title as string) ||
          (item.artist_display as string)?.split("\n")[0];
        return {
          id: `aic:${item.id}`,
          source: "aic" as const,
          sourceId: String(item.id),
          title: cleanText(item.title as string, "Untitled"),
          artist: cleanText(artistRaw, "Unknown Artist"),
          date: cleanText(item.date_display as string, ""),
          museum: "Art Institute of Chicago",
          imageUrl: `https://www.artic.edu/iiif/2/${imageId}/full/900,/0/default.jpg`,
          thumbnailUrl: `https://www.artic.edu/iiif/2/${imageId}/full/500,/0/default.jpg`,
          aspectRatio: clampAspect(thumb?.width, thumb?.height),
          medium: cleanText(item.medium_display as string, ""),
          externalUrl: `https://www.artic.edu/artworks/${item.id}`,
        };
      });
  } catch {
    return [];
  }
}

async function fetchAICById(id: string): Promise<ArtworkSummary | null> {
  try {
    const res = await fetch(
      `https://api.artic.edu/api/v1/artworks/${encodeURIComponent(id)}?fields=id,title,artist_title,artist_display,date_display,image_id,thumbnail,medium_display`,
      { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const item = json?.data;
    if (!item?.image_id) return null;
    const thumb = item.thumbnail as { width?: number; height?: number } | undefined;
    return {
      id: `aic:${item.id}`,
      source: "aic",
      sourceId: String(item.id),
      title: cleanText(item.title, "Untitled"),
      artist: cleanText(item.artist_title || item.artist_display?.split("\n")[0], "Unknown Artist"),
      date: cleanText(item.date_display, ""),
      museum: "Art Institute of Chicago",
      imageUrl: `https://www.artic.edu/iiif/2/${item.image_id}/full/1000,/0/default.jpg`,
      thumbnailUrl: `https://www.artic.edu/iiif/2/${item.image_id}/full/500,/0/default.jpg`,
      aspectRatio: clampAspect(thumb?.width, thumb?.height),
      medium: cleanText(item.medium_display, ""),
      externalUrl: `https://www.artic.edu/artworks/${item.id}`,
    };
  } catch {
    return null;
  }
}

// 2. Cleveland Museum of Art (CC0)
async function fetchCMA(query: string, limit: number, pageNum = 1): Promise<ArtworkSummary[]> {
  try {
    const skip = query
      ? (pageNum - 1) * limit
      : Math.floor(Math.random() * 400) + (pageNum - 1) * limit;
    const url = new URL("https://openaccess-api.clevelandart.org/api/artworks/");
    url.searchParams.set("cc0", "1");
    url.searchParams.set("has_image", "1");
    if (!query) url.searchParams.set("type", "Painting");
    if (query) url.searchParams.set("q", query);
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("skip", String(skip));

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5500),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.data) ? data.data : [];

    return items
      .filter((item: Record<string, unknown>) => {
        const imgs = item.images as { web?: { url?: string } } | undefined;
        return Boolean(imgs?.web?.url);
      })
      .map((item: Record<string, unknown>) => {
        const imgs = item.images as {
          web: { url: string; width?: number; height?: number };
        };
        const creators = item.creators as Array<{ description?: string }> | undefined;
        const artistRaw = creators?.[0]?.description?.replace(/\s*\(.*?\)\s*/g, "").trim();
        return {
          id: `cma:${item.id}`,
          source: "cma" as const,
          sourceId: String(item.id),
          title: cleanText(item.title as string, "Untitled"),
          artist: cleanText(artistRaw, "Unknown Artist"),
          date: cleanText(item.creation_date as string, ""),
          museum: "Cleveland Museum of Art",
          imageUrl: imgs.web.url,
          thumbnailUrl: imgs.web.url,
          aspectRatio: clampAspect(Number(imgs.web.width), Number(imgs.web.height)),
          medium: cleanText(item.technique as string, ""),
          externalUrl: item.url ? String(item.url) : undefined,
        };
      });
  } catch {
    return [];
  }
}

async function fetchCMAById(id: string): Promise<ArtworkSummary | null> {
  try {
    const res = await fetch(
      `https://openaccess-api.clevelandart.org/api/artworks/${encodeURIComponent(id)}`,
      { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const item = json?.data;
    const web = item?.images?.web;
    if (!web?.url) return null;
    const artistRaw = item.creators?.[0]?.description?.replace(/\s*\(.*?\)\s*/g, "").trim();
    return {
      id: `cma:${item.id}`,
      source: "cma",
      sourceId: String(item.id),
      title: cleanText(item.title, "Untitled"),
      artist: cleanText(artistRaw, "Unknown Artist"),
      date: cleanText(item.creation_date, ""),
      museum: "Cleveland Museum of Art",
      imageUrl: web.url,
      thumbnailUrl: web.url,
      aspectRatio: clampAspect(Number(web.width), Number(web.height)),
      medium: cleanText(item.technique, ""),
      externalUrl: item.url,
    };
  } catch {
    return null;
  }
}

// 3. The Metropolitan Museum of Art (CC0)
async function fetchMetById(id: string): Promise<ArtworkSummary | null> {
  try {
    const res = await fetch(
      `https://collectionapi.metmuseum.org/public/collection/v1/objects/${encodeURIComponent(id)}`,
      { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;
    const item = await res.json();
    if (!item?.isPublicDomain || !item?.primaryImageSmall) return null;
    return {
      id: `met:${item.objectID}`,
      source: "met",
      sourceId: String(item.objectID),
      title: cleanText(item.title, "Untitled"),
      artist: cleanText(item.artistDisplayName, "Unknown Artist"),
      date: cleanText(item.objectDate, ""),
      museum: "The Metropolitan Museum of Art",
      imageUrl: item.primaryImageSmall,
      thumbnailUrl: item.primaryImageSmall,
      aspectRatio: 1.15,
      medium: cleanText(item.medium, ""),
      externalUrl: item.objectURL,
    };
  } catch {
    return null;
  }
}

async function fetchMet(query: string, limit: number): Promise<ArtworkSummary[]> {
  try {
    const searchUrl = new URL(
      "https://collectionapi.metmuseum.org/public/collection/v1/search"
    );
    searchUrl.searchParams.set("hasImages", "true");
    searchUrl.searchParams.set("isPublicDomain", "true");
    searchUrl.searchParams.set("medium", "Paintings");
    searchUrl.searchParams.set("q", query || "painting");

    const res = await fetch(searchUrl.toString(), {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    const ids: number[] = Array.isArray(data?.objectIDs) ? data.objectIDs : [];
    if (ids.length === 0) return [];

    const pool = query ? ids.slice(0, 40) : shuffle(ids.slice(0, 250));
    const picked = pool.slice(0, limit);
    const settled = await Promise.all(picked.map((id) => fetchMetById(String(id))));
    return settled.filter((item): item is ArtworkSummary => item !== null);
  } catch {
    return [];
  }
}

// 4. Wikimedia Commons (shared helper for Wikimedia, Google Art Project & Walters)
function mapWikimediaPage(
  page: Record<string, unknown>,
  source: MuseumSource,
  museumLabel: string,
  pageIdOverride?: string
): ArtworkSummary | null {
  const infoList = page.imageinfo as Array<Record<string, unknown>> | undefined;
  const info = infoList?.[0];
  if (!info?.thumburl && !info?.url) return null;

  const mime = String(info.url || "").toLowerCase();
  if (!mime.endsWith(".jpg") && !mime.endsWith(".jpeg") && !mime.endsWith(".png")) {
    return null;
  }

  const pageId = pageIdOverride ?? String(page.pageid);
  const meta = info.extmetadata as Record<string, { value?: string }> | undefined;
  const titleRaw =
    meta?.ObjectName?.value ||
    String(page.title || "")
      .replace(/^File:/, "")
      .replace(/\.[a-zA-Z]+$/, "")
      .replace(/\s*-\s*Google Art Project$/i, "");
  const thumbUrl = String(info.thumburl || info.url);

  return {
    id: `${source}:${pageId}`,
    source,
    sourceId: pageId,
    title: cleanText(titleRaw, "Untitled").slice(0, 90),
    artist: cleanText(meta?.Artist?.value, "Unknown Artist").slice(0, 70),
    date: cleanText(meta?.DateTimeOriginal?.value, "").slice(0, 30),
    museum: museumLabel,
    imageUrl: thumbUrl,
    thumbnailUrl: thumbUrl,
    aspectRatio: clampAspect(Number(info.width), Number(info.height)),
    externalUrl: info.descriptionurl ? String(info.descriptionurl) : undefined,
  };
}

async function fetchWikimediaQuery(
  params: Record<string, string>,
  source: MuseumSource,
  museumLabel: string
): Promise<ArtworkSummary[]> {
  try {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("prop", "imageinfo");
    url.searchParams.set("iiprop", "url|size|extmetadata");
    url.searchParams.set("iiurlwidth", "900");
    url.searchParams.set("format", "json");
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5500),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    const pages = data?.query?.pages;
    if (!pages) return [];

    const results: ArtworkSummary[] = [];
    for (const page of Object.values(pages) as Array<Record<string, unknown>>) {
      const mapped = mapWikimediaPage(page, source, museumLabel);
      if (mapped) results.push(mapped);
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchWikimediaPageById(
  pageId: string,
  source: MuseumSource,
  museumLabel: string
): Promise<ArtworkSummary | null> {
  try {
    const url = new URL("https://commons.wikimedia.org/w/api.php");
    url.searchParams.set("action", "query");
    url.searchParams.set("pageids", pageId);
    url.searchParams.set("prop", "imageinfo");
    url.searchParams.set("iiprop", "url|size|extmetadata");
    url.searchParams.set("iiurlwidth", "1000");
    url.searchParams.set("format", "json");

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const page = data?.query?.pages?.[pageId] as Record<string, unknown> | undefined;
    if (!page) return null;
    return mapWikimediaPage(page, source, museumLabel, pageId);
  } catch {
    return null;
  }
}

async function fetchWikimedia(query: string, limit: number): Promise<ArtworkSummary[]> {
  const randomThemes = [
    "oil on canvas painting",
    "impressionism painting",
    "renaissance painting",
    "landscape painting",
    "baroque painting",
    "van gogh",
    "monet",
    "vermeer",
  ];
  const searchTerm = query
    ? `${query} painting`
    : randomThemes[Math.floor(Math.random() * randomThemes.length)];

  return fetchWikimediaQuery(
    {
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: searchTerm,
      gsrlimit: String(limit),
    },
    "wikimedia",
    "Wikimedia Commons"
  );
}

// 5. Google Art Project (via Wikimedia Commons high-res scans)
async function fetchGoogleArtProject(
  query: string,
  limit: number,
  pageNum = 1
): Promise<ArtworkSummary[]> {
  const themes = [
    "painting",
    "oil on canvas",
    "landscape",
    "portrait",
    "impressionism",
    "renaissance",
  ];
  const searchTerm = query
    ? `intitle:"Google Art Project" ${query}`
    : `intitle:"Google Art Project" ${themes[Math.floor(Math.random() * themes.length)]}`;
  const offset = query
    ? (pageNum - 1) * limit
    : Math.floor(Math.random() * 40) + (pageNum - 1) * limit;

  return fetchWikimediaQuery(
    {
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: searchTerm,
      gsrlimit: String(limit),
      gsroffset: String(offset),
    },
    "google_art",
    "Google Art Project"
  );
}

// 6. Walters Art Museum (via Wikimedia Commons CC0 collection)
async function fetchWalters(query: string, limit: number): Promise<ArtworkSummary[]> {
  if (query) {
    return fetchWikimediaQuery(
      {
        generator: "search",
        gsrnamespace: "6",
        gsrsearch: `incategory:"Paintings_in_the_Walters_Art_Museum" ${query}`,
        gsrlimit: String(limit),
      },
      "walters",
      "Walters Art Museum"
    );
  }

  const batch = await fetchWikimediaQuery(
    {
      generator: "categorymembers",
      gcmtitle: "Category:Paintings_in_the_Walters_Art_Museum",
      gcmtype: "file",
      gcmlimit: "24",
    },
    "walters",
    "Walters Art Museum"
  );
  return shuffle(batch).slice(0, limit);
}

// 7. Rijksmuseum (Linked Art Search API + IIIF)
async function fetchJsonLd(url: string, timeoutMs = 4500): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/ld+json, application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function fetchRijksmuseumById(id: string): Promise<ArtworkSummary | null> {
  const obj = await fetchJsonLd(`https://id.rijksmuseum.nl/${encodeURIComponent(id)}`, 5500);
  if (!obj) return null;

  const shows = obj.shows as Array<{ id?: string }> | undefined;
  const visualUrl = shows?.[0]?.id;
  if (!visualUrl) return null;

  const visual = await fetchJsonLd(visualUrl, 4500);
  const digitallyShownBy = visual?.digitally_shown_by as Array<{ id?: string }> | undefined;
  const digitalUrl = digitallyShownBy?.[0]?.id;
  if (!digitalUrl) return null;

  const digital = await fetchJsonLd(digitalUrl, 4500);
  const accessPoints = digital?.access_point as Array<{ id?: string }> | undefined;
  const rawImg = accessPoints?.[0]?.id;
  if (!rawImg) return null;

  const imageUrl = rawImg.includes("iiif.micr.io")
    ? rawImg.replace("/full/max/", "/full/1000,/")
    : rawImg;
  const thumbnailUrl = rawImg.includes("iiif.micr.io")
    ? rawImg.replace("/full/max/", "/full/500,/")
    : rawImg;

  const names = (obj.identified_by as Array<Record<string, unknown>> | undefined)?.filter(
    (n) => n.type === "Name" && typeof n.content === "string"
  );
  const enName = names?.find((n) =>
    Array.isArray(n.language) &&
    n.language.some((l: Record<string, unknown>) => String(l.id || "").endsWith("300388277"))
  );
  const titleRaw = (enName?.content || names?.[0]?.content) as string | undefined;

  const producedBy = obj.produced_by as Record<string, unknown> | undefined;
  const refs = producedBy?.referred_to_by as Array<{ content?: string }> | undefined;
  const artistRaw = refs?.[0]?.content;

  const timespan = producedBy?.timespan as Record<string, unknown> | undefined;
  const dateNames = timespan?.identified_by as Array<{ content?: string }> | undefined;
  const dateRaw =
    dateNames?.[0]?.content ||
    (typeof timespan?.begin_of_the_begin === "string"
      ? timespan.begin_of_the_begin.slice(0, 4)
      : "");

  return {
    id: `rijksmuseum:${id}`,
    source: "rijksmuseum",
    sourceId: id,
    title: cleanText(titleRaw, "Untitled").slice(0, 90),
    artist: cleanText(artistRaw, "Unknown Artist").slice(0, 70),
    date: cleanText(dateRaw, "").slice(0, 30),
    museum: "Rijksmuseum",
    imageUrl,
    thumbnailUrl,
    aspectRatio: 1.2,
    externalUrl: `https://www.rijksmuseum.nl/en/collection`,
  };
}

async function fetchRijksmuseum(
  query: string,
  limit: number,
  pageNum = 1
): Promise<ArtworkSummary[]> {
  try {
    const url = new URL("https://data.rijksmuseum.nl/search/collection");
    url.searchParams.set("type", "painting");
    url.searchParams.set("imageAvailable", "true");
    if (query) url.searchParams.set("title", query);

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(5500),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items: Array<{ id?: string }> = Array.isArray(data?.orderedItems)
      ? data.orderedItems
      : [];
    if (items.length === 0) return [];

    const pool = query
      ? items.slice((pageNum - 1) * limit, pageNum * limit)
      : shuffle(items).slice(0, limit);

    const ids = pool
      .map((item) => String(item.id || "").split("/").pop() || "")
      .filter(Boolean);

    const settled = await Promise.all(ids.map((id) => fetchRijksmuseumById(id)));
    return settled.filter((item): item is ArtworkSummary => item !== null);
  } catch {
    return [];
  }
}

export async function searchAllMuseums(
  query: string,
  page = 1
): Promise<ArtworkSummary[]> {
  const q = query.trim();
  const [aic, cma, met, wiki, googleArt, rijks, walters] = await Promise.all([
    fetchAIC(q, 8, page),
    fetchCMA(q, 8, page),
    fetchMet(q, 5),
    fetchWikimedia(q, 6),
    fetchGoogleArtProject(q, 8, page),
    fetchRijksmuseum(q, 6, page),
    fetchWalters(q, 6),
  ]);

  const combined = [
    ...aic,
    ...cma,
    ...met,
    ...wiki,
    ...googleArt,
    ...rijks,
    ...walters,
  ];
  const seen = new Set<string>();
  const unique = combined.filter((item) => {
    const key = `${item.title.toLowerCase().slice(0, 28)}-${item.source}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return shuffle(unique);
}

export async function getArtworkBySourceAndId(
  source: MuseumSource,
  id: string
): Promise<ArtworkSummary | null> {
  switch (source) {
    case "aic":
      return fetchAICById(id);
    case "cma":
      return fetchCMAById(id);
    case "met":
      return fetchMetById(id);
    case "wikimedia":
      return fetchWikimediaPageById(id, "wikimedia", "Wikimedia Commons");
    case "google_art":
      return fetchWikimediaPageById(id, "google_art", "Google Art Project");
    case "walters":
      return fetchWikimediaPageById(id, "walters", "Walters Art Museum");
    case "rijksmuseum":
      return fetchRijksmuseumById(id);
    default:
      return null;
  }
}

export function getProxiedImageUrl(rawUrl: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}
