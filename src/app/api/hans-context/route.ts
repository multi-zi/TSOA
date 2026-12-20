import { NextRequest, NextResponse } from "next/server";
import type { HansContextProfile, HansVibe } from "@/types/artwork";

const VALID_VIBES = new Set<HansVibe>([
  "serene",
  "melancholic",
  "dramatic",
  "joyful",
  "mystical",
  "turbulent",
  "dreamy",
  "somber",
  "euphoric",
  "nostalgic",
  "balanced",
]);

const memoryCache = new Map<string, HansContextProfile>();

function fallbackProfile(reason = "Analisi visiva diretta"): HansContextProfile {
  return {
    vibe: "balanced",
    warmthBias: 0,
    tensionBias: 0.35,
    summary: reason,
    source: "visual-fallback",
  };
}

function parseGeminiJson(
  rawText: string,
  source: "gemini-search" | "gemini-vision"
): HansContextProfile {
  const cleaned = rawText
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
  const match = /\{[\s\S]*\}/.exec(cleaned);
  if (!match) {
    return fallbackProfile("Contesto artistico non strutturato; uso lettura visiva.");
  }
  try {
    const parsed = JSON.parse(match[0]) as Partial<HansContextProfile>;
    const vibe: HansVibe =
      parsed.vibe && VALID_VIBES.has(parsed.vibe) ? parsed.vibe : "balanced";
    const warmthBias =
      typeof parsed.warmthBias === "number"
        ? Math.max(-1.5, Math.min(1.5, parsed.warmthBias))
        : 0;
    const tensionBias =
      typeof parsed.tensionBias === "number"
        ? Math.max(0, Math.min(1, parsed.tensionBias))
        : 0.35;
    const summary =
      typeof parsed.summary === "string" && parsed.summary.trim().length > 0
        ? parsed.summary.trim().slice(0, 220)
        : "Atmosfera ricavata dal contesto dell'opera.";
    return { vibe, warmthBias, tensionBias, summary, source };
  } catch {
    return fallbackProfile("Contesto artistico non parsabile; uso lettura visiva.");
  }
}

async function callGemini(
  apiKey: string,
  model: string,
  parts: Array<Record<string, unknown>>,
  useSearch: boolean
): Promise<{ ok: boolean; status: number; text: string }> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const payload: Record<string, unknown> = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: 0.25,
      maxOutputTokens: 280,
    },
  };
  if (useSearch) {
    payload.tools = [{ google_search: {} }];
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    return { ok: false, status: res.status, text: "" };
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text =
    data.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("\n") ?? "";
  return { ok: true, status: 200, text };
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(fallbackProfile("GEMINI_API_KEY non configurata."));
  }

  try {
    const body = (await request.json()) as {
      title?: string;
      artist?: string;
      date?: string;
      imageBase64?: string;
      mimeType?: string;
    };

    const isUpload = Boolean(body.imageBase64);
    const cacheKey = isUpload
      ? ""
      : `${(body.title ?? "").toLowerCase()}::${(body.artist ?? "").toLowerCase()}`;
    if (cacheKey && memoryCache.has(cacheKey)) {
      return NextResponse.json(memoryCache.get(cacheKey));
    }

    const promptText = isUpload
      ? `Analizza questa immagine artistica per estrarre esclusivamente l'atmosfera emotiva (vibe), NON suggerire generi musicali.
Rispondi SOLO con un oggetto JSON valido:
{
  "vibe": "serene" | "melancholic" | "dramatic" | "joyful" | "mystical" | "turbulent" | "dreamy" | "somber" | "euphoric" | "nostalgic" | "balanced",
  "warmthBias": numero tra -1.5 (molto freddo/glaciale) e 1.5 (molto caldo/solare),
  "tensionBias": numero tra 0 (calmo) e 1 (teso/drammatico),
  "summary": "1 frase breve in italiano sull'atmosfera emotiva dell'immagine"
}`
      : `Analizza il significato storico ed emotivo del dipinto "${body.title ?? ""}" di "${body.artist ?? ""}" (${body.date ?? ""}).
Non indicare generi musicali. Restituisci SOLO un oggetto JSON valido:
{
  "vibe": "serene" | "melancholic" | "dramatic" | "joyful" | "mystical" | "turbulent" | "dreamy" | "somber" | "euphoric" | "nostalgic" | "balanced",
  "warmthBias": numero tra -1.5 (molto freddo/cupo) e 1.5 (molto caldo/radioso),
  "tensionBias": numero tra 0 (sereno) e 1 (teso/drammatico/vorticoso),
  "summary": "1 frase breve in italiano sul significato/atmosfera emotiva dell'opera"
}`;

    const parts: Array<Record<string, unknown>> = [{ text: promptText }];
    if (isUpload && body.imageBase64) {
      parts.push({
        inlineData: {
          mimeType: body.mimeType || "image/jpeg",
          data: body.imageBase64,
        },
      });
    }

    // Try Gemini 3.1 Flash-Lite (with Google Search first for artworks; auto-retry without search tool if search quota returns 429)
    let result = await callGemini(apiKey, "gemini-3.1-flash-lite", parts, !isUpload);
    if (!result.ok && !isUpload && (result.status === 429 || result.status === 400)) {
      result = await callGemini(apiKey, "gemini-3.1-flash-lite", parts, false);
    }

    if (!result.ok || !result.text) {
      return NextResponse.json(
        fallbackProfile(`Gemini HTTP ${result.status}; uso lettura visiva.`)
      );
    }

    const profile = parseGeminiJson(
      result.text,
      isUpload ? "gemini-vision" : "gemini-search"
    );
    if (cacheKey) {
      memoryCache.set(cacheKey, profile);
    }
    return NextResponse.json(profile);
  } catch {
    return NextResponse.json(fallbackProfile());
  }
}
