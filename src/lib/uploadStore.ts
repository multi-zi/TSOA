import type { ArtworkSummary } from "@/types/artwork";

const STORAGE_KEY = "tsoa_uploaded_artwork";

let inMemoryUploadedArtwork: ArtworkSummary | null = null;

export function setUploadedArtwork(artwork: ArtworkSummary): void {
  inMemoryUploadedArtwork = artwork;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(artwork));
  } catch {
    // Keep in-memory reference even if sessionStorage quota is exceeded
  }
}

export function getUploadedArtwork(): ArtworkSummary | null {
  if (inMemoryUploadedArtwork) return inMemoryUploadedArtwork;
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ArtworkSummary;
    if (parsed && parsed.imageUrl) {
      inMemoryUploadedArtwork = parsed;
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

/**
 * Converts a user-selected File into a resized JPEG Data URL (max 1400px) so it
 * fits cleanly in sessionStorage and under Gemini Vision / Vercel body limits.
 */
export async function prepareUploadedArtwork(file: File): Promise<ArtworkSummary | null> {
  if (!file.type.startsWith("image/")) return null;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Impossibile decodificare immagine"));
      el.src = objectUrl;
    });

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 800) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 600) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    const artwork: ArtworkSummary = {
      id: `upload:${Date.now()}`,
      source: "upload",
      sourceId: String(Date.now()),
      title: file.name.replace(/\.[^.]+$/, "") || "Opera Personale",
      artist: "Caricamento Locale",
      date: new Date().getFullYear().toString(),
      museum: "Collezione Personale",
      imageUrl: dataUrl,
      thumbnailUrl: dataUrl,
      aspectRatio: Number((w / h).toFixed(2)),
    };

    setUploadedArtwork(artwork);
    return artwork;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
