export type MuseumSource =
  | "aic"
  | "cma"
  | "met"
  | "wikimedia"
  | "google_art"
  | "rijksmuseum"
  | "walters"
  | "curated"
  | "upload";

export interface ArtworkSummary {
  id: string;
  source: MuseumSource;
  sourceId: string;
  title: string;
  artist: string;
  date: string;
  museum: string;
  imageUrl: string;
  thumbnailUrl: string;
  aspectRatio: number; // width / height
  medium?: string;
  externalUrl?: string;
}

export type LayerId = "pad" | "bass" | "lead" | "drums" | "fx";
export type ChannelId = LayerId;

export type MusicalScale =
  | "auto"
  | "major"
  | "lydian"
  | "minor"
  | "pentatonic"
  | "dorian"
  | "phrygian";

export type HansVibe =
  | "serene"
  | "melancholic"
  | "dramatic"
  | "joyful"
  | "mystical"
  | "turbulent"
  | "dreamy"
  | "somber"
  | "euphoric"
  | "nostalgic"
  | "balanced";

export interface HansContextProfile {
  vibe: HansVibe;
  warmthBias: number; // -1.5 (very cold/dark) to +1.5 (very warm/radiant)
  tensionBias: number; // 0 (calm) to 1 (tense/dramatic)
  summary: string;
  source: "gemini-search" | "gemini-vision" | "visual-fallback";
}

export interface HslRange {
  hueMin: number; // 0-360
  hueMax: number; // 0-360
  satMin: number; // 0-100
  satMax: number; // 0-100
  lightMin: number; // 0-100
  lightMax: number; // 0-100
}

export interface LayerConfig {
  id: LayerId;
  label: string;
  subtitle: string;
  color: string;
  gain: number; // 0 to 1.2
  pan: number; // -1 to 1
  mute: boolean;
  solo: boolean;
  filterFreq: number; // 200 to 16000 Hz
  hsl: HslRange;
}

export interface MixState {
  bpm: number; // 65 to 145
  scale: MusicalScale;
  transpose: number; // -12 to +12 semitones
  reverb: number; // 0 to 1
  delay: number; // 0 to 0.7
  sidechainDepth: number; // 0 to 1
  drumMode: "kit" | "drumpad";
  channels: Record<LayerId, LayerConfig>;
}
