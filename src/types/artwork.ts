export type MuseumSource =
  | "aic"
  | "cma"
  | "met"
  | "wikimedia"
  | "google_art"
  | "rijksmuseum"
  | "walters";

export interface ArtworkSummary {
  id: string; // e.g. "aic:27992"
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

export type LegacyChannelId = "melody" | "harmony" | "rhythm" | "ambient";

export type ChromaticChannelId =
  | "strings"
  | "synth"
  | "woodwinds"
  | "keyboards"
  | "bass"
  | "percussion";

export type ChannelId = LegacyChannelId | ChromaticChannelId;

export type MappingMode =
  | "spatial-staff"
  | "pure-synesthesia"
  | "hybrid-arrangement"
  | "electronic-legacy";

export type ArrangementArchetype =
  | "crescendo"
  | "impact"
  | "ambient"
  | "alternating";

export type MusicalScale =
  | "auto"
  | "major"
  | "lydian"
  | "minor"
  | "pentatonic"
  | "dorian"
  | "chromatic";

export type InstrumentPreset =
  | "piano"
  | "harp"
  | "marimba"
  | "rhodes"
  | "strings"
  | "percussion"
  | "pad"
  | "drums"
  | "winds"
  | "orchestral_strings"
  | "guitar"
  | "bass"
  | "keys"
  | "choir_pad"
  | "brass"
  | "synth"
  | "woodwinds"
  | "keyboards";

export interface HslRange {
  hueMin: number; // 0-360
  hueMax: number; // 0-360
  satMin: number; // 0-100
  satMax: number; // 0-100
  lightMin: number; // 0-100
  lightMax: number; // 0-100
}

export interface ChannelConfig {
  id: ChannelId;
  label: string;
  subtitle: string;
  color: string;
  gain: number; // 0 to 1.2
  pan: number; // -1 to 1
  mute: boolean;
  solo: boolean;
  filterFreq: number; // 200 to 16000 Hz
  instrument: InstrumentPreset;
  hsl: HslRange;
}

export interface MixState {
  bpm: number; // 50 to 140
  scale: MusicalScale;
  transpose: number; // -12 to +12 semitones
  reverb: number; // 0 to 1
  delay: number; // 0 to 0.7
  mappingMode: MappingMode;
  drumMode?: "kit" | "drumpad";
  sidechainDepth: number; // 0 to 1
  channels: Record<ChannelId, ChannelConfig>;
}
