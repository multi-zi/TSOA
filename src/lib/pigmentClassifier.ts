import type { ChromaticChannelId } from "@/types/artwork";

export interface OklabColor {
  L: number; // 0..1 perceptual lightness
  a: number; // green (-) to red (+)
  b: number; // blue (-) to yellow (+)
}

export interface PigmentAnchor {
  id: string;
  name: string;
  channel: ChromaticChannelId;
  rgb: [number, number, number];
  lab: OklabColor;
  achromaticRole?: "black" | "gray" | "white";
}

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/**
 * Converts 8-bit sRGB (0..255) to perceptual OKLab space (Björn Ottosson).
 * OKLab preserves perceptual hue linearity across blues, violets, ochres, and muted tones.
 */
export function rgbToOklab(r: number, g: number, b: number): OklabColor {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function oklabDistSq(c1: OklabColor, c2: OklabColor): number {
  const dL = (c1.L - c2.L) * 0.38; // prioritize chromatic hue/direction over lightness gaps
  const da = c1.a - c2.a;
  const db = c1.b - c2.b;
  return dL * dL + da * da + db * db;
}

function makeAnchor(
  id: string,
  name: string,
  channel: ChromaticChannelId,
  rgb: [number, number, number],
  opts?: { achromaticRole?: "black" | "gray" | "white" }
): PigmentAnchor {
  return {
    id,
    name,
    channel,
    rgb,
    lab: rgbToOklab(rgb[0], rgb[1], rgb[2]),
    achromaticRole: opts?.achromaticRole,
  };
}

/**
 * Curated painting pigment anchors in perceptual OKLab space.
 * Covers historical muted pigments (slate blue, pale sky, ochre, olive, terracotta)
 * as well as vivid modern pigments and true achromatic blacks/grays/whites.
 */
export const PIGMENT_ANCHORS: PigmentAnchor[] = [
  // Achromatic / Percussioni (5 lightness steps so neutral/sepia tones never fall into chromatic gaps)
  makeAnchor("ivory-black", "Nero Avorio", "percussion", [20, 20, 22], { achromaticRole: "black" }),
  makeAnchor("charcoal-gray", "Grigio Antracite", "percussion", [64, 65, 67], { achromaticRole: "gray" }),
  makeAnchor("mid-gray", "Grigio Medio", "percussion", [118, 119, 121], { achromaticRole: "gray" }),
  makeAnchor("ash-gray", "Grigio Cenere", "percussion", [176, 176, 175], { achromaticRole: "gray" }),
  makeAnchor("titanium-white", "Bianco Titanio", "percussion", [240, 238, 234], { achromaticRole: "white" }),

  // Ombre & Colori scuri -> Basso Elettrico
  makeAnchor("shadow-indigo", "Blu Notte", "bass", [24, 32, 62]),
  makeAnchor("shadow-umber", "Terra d'Ombra", "bass", [54, 38, 28]),
  makeAnchor("shadow-forest", "Verde Cupo", "bass", [24, 48, 34]),
  makeAnchor("shadow-bordeaux", "Bordeaux Scuro", "bass", [62, 22, 32]),

  // Archi -> Chitarre (Verdi / Smeraldo / Salvia)
  makeAnchor("forest-green", "Verde Bosco", "strings", [34, 74, 48]),
  makeAnchor("emerald-green", "Verde Smeraldo", "strings", [46, 142, 92]),
  makeAnchor("sage-green", "Verde Salvia", "strings", [108, 134, 102]),
  makeAnchor("viridian", "Verde Veronese", "strings", [52, 155, 142]),

  // Sintetizzatori (Rossi / Arancioni / Terracotta / Magenta)
  makeAnchor("vermilion", "Rosso Vermiglio", "synth", [202, 58, 42]),
  makeAnchor("carmine", "Rosso Carminio", "synth", [138, 36, 48]),
  makeAnchor("terracotta", "Terracotta / Arancio", "synth", [198, 102, 58]),
  makeAnchor("burnt-sienna", "Terra di Siena", "synth", [132, 74, 52]),
  makeAnchor("magenta-rose", "Magenta / Rosa", "synth", [182, 72, 118]),

  // Piano & Organo (Ciani / Azzurri / Blu / Viola)
  makeAnchor("sky-blue", "Azzurro Cielo", "woodwinds", [142, 166, 178]),
  makeAnchor("slate-blue", "Blu Ardesia", "woodwinds", [78, 98, 124]),
  makeAnchor("ultramarine", "Blu Oltremare", "woodwinds", [36, 66, 142]),
  makeAnchor("cerulean", "Blu Ceruleo / Ciano", "woodwinds", [44, 138, 172]),
  makeAnchor("violet-indigo", "Viola / Indaco", "woodwinds", [96, 68, 138]),

  // Tastiere & Ance (Gialli / Ori / Ocre)
  makeAnchor("gold-yellow", "Giallo Oro", "keyboards", [222, 178, 38]),
  makeAnchor("yellow-ochre", "Ocra Gialla", "keyboards", [176, 132, 66]),
  makeAnchor("lemon-yellow", "Giallo Limone", "keyboards", [232, 218, 92]),
  makeAnchor("warm-cream", "Crema Dorato", "keyboards", [210, 188, 138]),
];

export interface PigmentClassification {
  channel: ChromaticChannelId;
  anchor: PigmentAnchor;
  secondaryChannel: ChromaticChannelId | null;
  secondaryWeight: number; // 0..0.45 soft blend weight
  chroma: number; // perceptual colorfulness (0..~0.4)
  achromaticRole?: "black" | "gray" | "white";
}

/**
 * Classifies an RGB pixel against curated OKLab pigment anchors.
 * Every pixel maps cleanly to its closest perceptual pigment, preventing
 * muted historical blues/ochres from falling into grays or being dropped.
 */
export function classifyPixelPigment(r: number, g: number, b: number): PigmentClassification {
  const lab = rgbToOklab(r, g, b);
  const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);

  // Strictly achromatic pixels (grays, blacks, whites) always stay in percussion
  if (chroma < 0.02) {
    const role: "black" | "gray" | "white" =
      lab.L < 0.34 ? "black" : lab.L > 0.76 ? "white" : "gray";
    const anchorIdx = role === "black" ? 0 : role === "white" ? 4 : 2;
    return {
      channel: "percussion",
      anchor: PIGMENT_ANCHORS[anchorIdx],
      secondaryChannel: null,
      secondaryWeight: 0,
      chroma,
      achromaticRole: role,
    };
  }

  // Dark chromatic shadows (L < 0.42 in OKLab with real color) -> Basso Elettrico
  if (lab.L < 0.42 && chroma >= 0.022) {
    let bestBass = PIGMENT_ANCHORS[5]; // shadow-indigo
    let bestBassDist = Infinity;
    for (const anchor of PIGMENT_ANCHORS) {
      if (anchor.channel !== "bass") continue;
      const d = oklabDistSq(lab, anchor.lab);
      if (d < bestBassDist) {
        bestBassDist = d;
        bestBass = anchor;
      }
    }
    return {
      channel: "bass",
      anchor: bestBass,
      secondaryChannel: null,
      secondaryWeight: 0,
      chroma,
      achromaticRole: undefined,
    };
  }

  let best = PIGMENT_ANCHORS[0];
  let bestDist = Infinity;
  let second = PIGMENT_ANCHORS[1];
  let secondDist = Infinity;

  for (const anchor of PIGMENT_ANCHORS) {
    if (anchor.channel === "bass") continue;
    let d = oklabDistSq(lab, anchor.lab);
    if (anchor.channel === "percussion" && chroma > 0.032) {
      d += 0.0055;
    }

    if (d < bestDist) {
      second = best;
      secondDist = bestDist;
      best = anchor;
      bestDist = d;
    } else if (d < secondDist) {
      second = anchor;
      secondDist = d;
    }
  }

  let secondaryChannel: ChromaticChannelId | null = null;
  let secondaryWeight = 0;
  if (chroma >= 0.032 && second.channel !== best.channel && secondDist > 0) {
    const ratio = Math.sqrt(bestDist) / Math.sqrt(secondDist);
    if (ratio > 0.72) {
      secondaryChannel = second.channel;
      secondaryWeight = Math.min(0.4, (ratio - 0.72) * 1.4);
    }
  }

  return {
    channel: best.channel,
    anchor: best,
    secondaryChannel,
    secondaryWeight,
    chroma,
    achromaticRole: best.achromaticRole,
  };
}
