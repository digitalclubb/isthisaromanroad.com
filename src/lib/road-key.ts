/**
 * Which road a segment belongs to. Kept apart from roads.ts so pages that only
 * need a name or a key don't pull in Turf and the lookup code with it.
 */
import type { RoadFeature } from "./roads.js";

/**
 * Itiner-e's `itinerary` field is a comma-separated list of the ancient
 * sources a segment appears in. Some entries are bibliographic *catalogues*
 * shared across the whole empire (the Antonine Itinerary, the Peutinger Table,
 * the Ravenna Cosmography…); others are genuine road names (Watling Street,
 * Via Appia, Via Egnatia). A catalogue is never a road identity — keying on one
 * would lump thousands of unrelated segments together — so we filter them out.
 */
function isCatalogueToken(token: string): boolean {
	const t = token.trim().toLowerCase();
	return t === "" || /^itinerarium\b/.test(t) || /^tabula\b/.test(t) || t.includes("cosmograph");
}

/**
 * The first genuine road-name token in a feature's `itinerary` (catalogues
 * removed), or null if it lists only catalogues. e.g.
 * "Itinerarium Antonini, Watling Street" → "Watling Street";
 * "Tabula Peutingeriana, Itinerarium Antonini" → null.
 */
export function itineraryRoadName(itinerary: string | undefined): string | null {
	if (!itinerary) return null;
	for (const token of itinerary.split(",")) {
		const t = token.trim();
		if (t && !isCatalogueToken(t)) return t;
	}
	return null;
}

/**
 * Normalises a road feature into a grouping key so the many segments of one
 * road can be reassembled. Prefers a real road name from the itinerary; falls
 * back to the segment's own `name` (an "A-B" endpoint label that still groups a
 * point-to-point road's pieces). Returns an empty string when nothing usable
 * remains — `segmentsOfRoad` then returns just the input feature.
 */
export function roadKey(road: RoadFeature): string {
	const roadName = itineraryRoadName(road.properties.itinerary);
	if (roadName) return roadName.toLowerCase();
	return (road.properties.name ?? "").trim().toLowerCase();
}
