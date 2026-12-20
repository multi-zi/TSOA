import type { LayerId } from "@/types/artwork";

export interface OklabColor {
  L: number; // 0..1 perceptual lightness
  a: number; // green (-) to red (+)
  b: number; // blue (-) to yellow (+)
}

export interface PigmentAnchor {
  id: string;
  name: string;
  layer: LayerId;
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
  const dL = (c1.L - c2.L) * 0.38;
  const da = c1.a - c2.a;
  const db = c1.b - c2.b;
  return dL * dL + da * da + db * db;
}

function makeAnchor(
  id: string,
  name: string,
  layer: LayerId,
  rgb: [number, number, number],
  opts?: { achromaticRole?: "black" | "gray" | "white" }
): PigmentAnchor {
  return {
    id,
    name,
    layer,
    rgb,
    lab: rgbToOklab(rgb[0], rgb[1], rgb[2]),
    achromaticRole: opts?.achromaticRole,
  };
}

/**
 * 26 curated painting pigment anchors mapped to the 5 continuous electronic layers:
 * - drums: true achromatic blacks, grays, whites
 * - bass: dark chromatic shadows
 * - pad: broad warm/mid harmonic body (ochre, terracotta, forest, slate, carmine)
 * - lead: vivid focal accents (vermilion, gold, lemon, emerald, ultramarine, magenta)
 * - fx: ethereal/atmospheric highlights (sky blue, lavender, cream, viridian)
 */
export const PIGMENT_ANCHORS: PigmentAnchor[] = [
  // Ritmo / Percussioni (Acromatici)
  makeAnchor("ivory-black", "Nero Avorio", "drums", [20, 20, 22], { achromaticRole: "black" }),
  makeAnchor("charcoal-gray", "Grigio Antracite", "drums", [64, 65, 67], { achromaticRole: "gray" }),
  makeAnchor("mid-gray", "Grigio Medio", "drums", [118, 119, 121], { achromaticRole: "gray" }),
  makeAnchor("ash-gray", "Grigio Cenere", "drums", [176, 176, 175], { achromaticRole: "gray" }),
  makeAnchor("titanium-white", "Bianco Titanio", "drums", [240, 238, 234], { achromaticRole: "white" }),

  // Basso (Ombre & Colori scuri)
  makeAnchor("shadow-indigo", "Blu Notte", "bass", [24, 32, 62]),
  makeAnchor("shadow-umber", "Terra d'Ombra", "bass", [54, 38, 28]),
  makeAnchor("shadow-forest", "Verde Cupo", "bass", [24, 48, 34]),
  makeAnchor("shadow-bordeaux", "Bordeaux Scuro", "bass", [62, 22, 32]),

  // Tappeto / Pad (Corpo armonico caldo/medio)
  makeAnchor("forest-green", "Verde Bosco", "pad", [34, 74, 48]),
  makeAnchor("sage-green", "Verde Salvia", "pad", [108, 134, 102]),
  makeAnchor("carmine", "Rosso Carminio", "pad", [138, 36, 48]),
  makeAnchor("terracotta", "Terracotta", "pad", [198, 102, 58]),
  makeAnchor("burnt-sienna", "Terra di Siena", "pad", [132, 74, 52]),
  makeAnchor("slate-blue", "Blu Ardesia", "pad", [78, 98, 124]),
  makeAnchor("yellow-ochre", "Ocra Gialla", "pad", [176, 132, 66]),

  // Melodia / Arpeggio (Accenti vividi)
  makeAnchor("vermilion", "Rosso Vermiglio", "lead", [202, 58, 42]),
  makeAnchor("emerald-green", "Verde Smeraldo", "lead", [46, 142, 92]),
  makeAnchor("ultramarine", "Blu Oltremare", "lead", [36, 66, 142]),
  makeAnchor("cerulean", "Blu Ceruleo", "lead", [44, 138, 172]),
  makeAnchor("gold-yellow", "Giallo Oro", "lead", [222, 178, 38]),
  makeAnchor("lemon-yellow", "Giallo Limone", "lead", [232, 218, 92]),
  makeAnchor("magenta-rose", "Magenta / Rosa", "lead", [182, 72, 118]),

  // Atmosfera / FX (Luci eteree & velature)
  makeAnchor("sky-blue", "Azzurro Cielo", "fx", [142, 166, 178]),
  makeAnchor("viridian", "Verde Veronese", "fx", [52, 155, 142]),
  makeAnchor("violet-indigo", "Viola / Indaco", "fx", [96, 68, 138]),
  makeAnchor("warm-cream", "Crema Dorato", "fx", [210, 188, 138]),
];

export interface PigmentClassification {
  layer: LayerId;
  anchor: PigmentAnchor;
  secondaryLayer: LayerId | null;
  secondaryWeight: number;
  chroma: number;
  achromaticRole?: "black" | "gray" | "white";
}

export function classifyPixelPigment(r: number, g: number, b: number): PigmentClassification {
  const lab = rgbToOklab(r, g, b);
  const chroma = Math.sqrt(lab.a * lab.a + lab.b * lab.b);

  if (chroma < 0.02) {
    const role: "black" | "gray" | "white" =
      lab.L < 0.34 ? "black" : lab.L > 0.76 ? "white" : "gray";
    const anchorIdx = role === "black" ? 0 : role === "white" ? 4 : 2;
    return {
      layer: "drums",
      anchor: PIGMENT_ANCHORS[anchorIdx],
      secondaryLayer: null,
      secondaryWeight: 0,
      chroma,
      achromaticRole: role,
    };
  }

  if (lab.L < 0.42 && chroma >= 0.022) {
    let bestBass = PIGMENT_ANCHORS[5];
    let bestBassDist = Infinity;
    for (const anchor of PIGMENT_ANCHORS) {
      if (anchor.layer !== "bass") continue;
      const d = oklabDistSq(lab, anchor.lab);
      if (d < bestBassDist) {
        bestBassDist = d;
        bestBass = anchor;
      }
    }
    return {
      layer: "bass",
      anchor: bestBass,
      secondaryLayer: null,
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
    if (anchor.layer === "bass") continue;
    let d = oklabDistSq(lab, anchor.lab);
    if (anchor.layer === "drums" && chroma > 0.032) {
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

  let secondaryLayer: LayerId | null = null;
  let secondaryWeight = 0;
  if (chroma >= 0.032 && second.layer !== best.layer && secondDist > 0) {
    const ratio = Math.sqrt(bestDist) / Math.sqrt(secondDist);
    if (ratio > 0.72) {
      secondaryLayer = second.layer;
      secondaryWeight = Math.min(0.4, (ratio - 0.72) * 1.4);
    }
  }

  return {
    layer: best.layer,
    anchor: best,
    secondaryLayer,
    secondaryWeight,
    chroma,
    achromaticRole: best.achromaticRole,
  };
}
