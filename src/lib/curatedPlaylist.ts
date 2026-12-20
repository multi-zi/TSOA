import type { ArtworkSummary, MuseumSource } from "@/types/artwork";
import { getArtworkBySourceAndId } from "./museums";

export interface CuratedEntry {
  source: MuseumSource;
  sourceId: string;
}

export const CURATED_ENTRIES: CuratedEntry[] = [
  { source: "met", sourceId: "436535" },   // Van Gogh - Wheat Field with Cypresses
  { source: "aic", sourceId: "28560" },    // Hopper - Nighthawks
  { source: "aic", sourceId: "27992" },    // Seurat - A Sunday on La Grande Jatte
  { source: "aic", sourceId: "111628" },   // Van Gogh - The Bedroom
  { source: "aic", sourceId: "16568" },    // Monet - Water Lilies
  { source: "aic", sourceId: "24306" },    // Hokusai - The Great Wave off Kanagawa
  { source: "aic", sourceId: "87088" },    // Kandinsky - Improvisation No. 30
  { source: "met", sourceId: "437133" },   // Monet - Bridge over a Pond of Water Lilies
  { source: "met", sourceId: "435882" },   // Cézanne - Mont Sainte-Victoire
  { source: "met", sourceId: "436121" },   // Degas - The Dance Class
  { source: "aic", sourceId: "14655" },    // Monet - Arrival of the Normandy Train
  { source: "aic", sourceId: "80607" },    // Monet - Cliff Walk at Pourville
  { source: "met", sourceId: "437329" },   // Pollock - Autumn Rhythm (if open access) or similar
  { source: "met", sourceId: "436524" },   // Van Gogh - Sunflowers / Roses
];

export async function getCuratedPlaylist(): Promise<ArtworkSummary[]> {
  const results = await Promise.all(
    CURATED_ENTRIES.map(async (entry) => {
      try {
        return await getArtworkBySourceAndId(entry.source, entry.sourceId);
      } catch {
        return null;
      }
    })
  );
  return results.filter((item): item is ArtworkSummary => item !== null && Boolean(item.imageUrl));
}
