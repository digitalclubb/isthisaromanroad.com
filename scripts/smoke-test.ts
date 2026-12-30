/**
 * Smoke test the partitioned road index against known locations across the
 * Roman world. Drives the same lazy, cell-based RoadIndex the browser uses,
 * but backed by a filesystem `fetch` shim that reads static/roads/.
 * Usage: node --experimental-strip-types scripts/smoke-test.ts
 */
import { readdir, readFile } from "node:fs/promises";
import {
	answerTierFor,
	bearingToCompass,
	formatDistance,
	roughDistance,
} from "../src/lib/format.ts";
import { ROAD_LIST } from "../src/lib/road-list.ts";
import { type CellFetch, loadRoadIndex } from "../src/lib/roads.ts";
import { STORIES, segmentsForStory } from "../src/lib/stories.ts";

// Map the index's request URLs (`<baseUrl>/...`) onto files on disk.
const fsFetch: CellFetch = async (url) => {
	try {
		const body = await readFile(url, "utf8");
		return { ok: true, status: 200, json: async () => JSON.parse(body) };
	} catch {
		return { ok: false, status: 404, json: async () => null };
	}
};

const idx = await loadRoadIndex(fsFetch, "static/roads");

const cases: Array<{ name: string; lng: number; lat: number }> = [
	// Watling Street (now A2) somewhere east of London
	{ name: "A2 near Bexley (Watling St)", lng: 0.1487, lat: 51.4416 },
	// Fosse Way near Cirencester
	{ name: "Cirencester (Corinium)", lng: -1.9684, lat: 51.7194 },
	// Ermine Street near Lincoln
	{ name: "Lincoln (Lindum)", lng: -0.5406, lat: 53.2307 },
	// Edinburgh — way north of Roman Britain proper
	{ name: "Edinburgh", lng: -3.1883, lat: 55.9533 },
	// Rome — the hub of every road
	{ name: "Rome (Via Appia)", lng: 12.4922, lat: 41.8902 },
	// Pompeii
	{ name: "Pompeii", lng: 14.4849, lat: 40.7497 },
	// Carthage, North Africa
	{ name: "Carthage (Tunis)", lng: 10.3233, lat: 36.8528 },
	// Antioch, Roman East
	{ name: "Antakya (Antioch)", lng: 36.1611, lat: 36.2 },
	// Mid-Atlantic — nowhere near a road
	{ name: "Mid-Atlantic (no road)", lng: -40, lat: 35 },
];

console.log(`Loaded manifest. Probing ${cases.length} locations…\n`);

for (const { name, lng, lat } of cases) {
	const r = await idx.findNearest(lng, lat);
	if (!r) {
		console.log(`${name}: no road found`);
		continue;
	}
	const tier = answerTierFor(r.distanceMeters, r.road.properties.certainty);
	const segs = await idx.segmentsOfRoad(r.road);
	console.log(
		`${name}: ${tier.padEnd(8)} ${r.distanceMeters.toFixed(0).padStart(7)}m ${bearingToCompass(r.bearingFromUser)} | ${r.road.properties.itinerary ?? r.road.properties.name ?? "(unnamed)"} | ${segs.length} segs | ${r.road.properties.certainty ?? "?"}`,
	);
}

console.log(`\nFeatures pulled into memory: ${idx.loadedFeatureCount}`);

// An answer must not depend on what was looked up before it: the warm index
// above has roads from nine places in memory, a fresh one has none.
for (const { name, lng, lat } of cases) {
	const warm = await idx.findNearest(lng, lat);
	const cold = await (await loadRoadIndex(fsFetch, "static/roads")).findNearest(lng, lat);
	if (warm?.road.id !== cold?.road.id || warm?.distanceMeters !== cold?.distanceMeters) {
		console.error(`\n${name}: the answer changed after earlier lookups`);
		process.exit(1);
	}
}

// A vague location fix can't support a yes, and a good one must not lose it.
const tiers = [
	[5, "Certain", 8, "walking"],
	[5, "Certain", 60, "on"],
	[5, "Certain", 3000, "unsure"],
	[2000, "Certain", 3000, "unsure"],
	[2000, "Certain", 100, "far"],
	[120, "Conjectured", 20, "on"],
	[300, "Certain", 0, "close"],
	[60_000, "Certain", 10, "out"],
	[60_000, "Certain", 100_000, "unsure"],
] as const;
for (const [metres, certainty, accuracy, want] of tiers) {
	const got = answerTierFor(metres, certainty, accuracy);
	if (got !== want) {
		console.error(`\n${metres} m, ${certainty}, ±${accuracy} m: ${got}, expected ${want}`);
		process.exit(1);
	}
}

const distances = [
	[0.2, true, "1 yard"],
	[40, true, "44 yards"],
	[500, true, "547 yards"],
	[1609, true, "1 mile"],
	[2400, true, "1.5 miles"],
	[16_000, true, "9.9 miles"],
	[40_000, true, "25 miles"],
	[4.26, false, "4.3 m"],
	[999.6, false, "1 km"],
	[9980, false, "10 km"],
] as const;
for (const [metres, miles, want] of distances) {
	const got = formatDistance(metres, miles);
	if (got !== want) {
		console.error(`\nformatDistance(${metres}, ${miles}): "${got}", expected "${want}"`);
		process.exit(1);
	}
}

// The share card must never carry an exact distance.
for (const [metres, miles, want] of [
	[300, true, "under a mile"],
	[1700, true, "about 1 mile"],
	[5230, false, "about 5 km"],
] as const) {
	const got = roughDistance(metres, miles);
	if (got !== want) {
		console.error(`\nroughDistance(${metres}, ${miles}): "${got}", expected "${want}"`);
		process.exit(1);
	}
}

// Near a cell edge, with a far road in this cell and a near one in the next.
for (const [lng, lat, km] of [
	[31.785, 31.019, 3.9],
	[25.008, 44.67, 9.6],
	[-3.725, 51.031, 21],
	[-4.035, 55.157, 19.5],
]) {
	const got = ((await idx.findNearest(lng, lat))?.distanceMeters ?? 0) / 1000;
	if (Math.abs(got - km) > 0.1) {
		console.error(`\n${lng},${lat}: nearest road ${got.toFixed(1)} km away, expected ${km}`);
		process.exit(1);
	}
}

// A dropped download must fail that lookup only, not every later one.
let online = false;
const flaky = await loadRoadIndex(
	(url) => (online || url.endsWith("manifest.json") ? fsFetch(url) : Promise.reject(new Error())),
	"static/roads",
);
const failed = await flaky.findNearest(-1.9684, 51.7194).then(
	() => false,
	() => true,
);
online = true;
if (!failed || !(await flaky.findNearest(-1.9684, 51.7194))) {
	console.error("\nA failed cell download was not retried");
	process.exit(1);
}
console.log("Lookups are independent of each other and retry failed downloads.");

// Every story must keep the segments it was written against. A data rebuild or
// a matcher change that quietly drops some (as a "?" separator once did to the
// Via Claudia Augusta's Augsburg end) fails here instead of shortening a road.
const EXPECTED_SEGMENTS: Record<string, number> = {
	"watling-street": 58,
	"ermine-street": 68,
	"fosse-way": 34,
	"stane-street": 8,
	"akeman-street": 15,
	"dere-street": 18,
	"peddars-way": 9,
	"via-devana": 11,
	"sarn-helen": 16,
	stanegate: 6,
	"king-street": 4,
	"pye-road": 2,
	"devils-highway": 9,
	"ackling-dyke": 4,
	"stone-street": 3,
	"ryknild-street": 13,
	"maiden-way": 1,
	"devils-causeway": 2,
	"high-street": 1,
	"icknield-way": 10,
	"military-way": 5,
	"stainmore-pass": 4,
	"via-appia": 38,
	"via-egnatia": 66,
	"via-domitia": 40,
	"via-aurelia": 15,
	"via-flaminia": 6,
	"via-claudia-augusta": 26,
	"via-traiana": 12,
	"via-belgica": 54,
	"via-nova-traiana": 38,
	"via-sebaste": 38,
};
const byId = new Map<string, GeoJSON.Feature>();
for (const file of await readdir("static/roads/cells")) {
	const cell = JSON.parse(await readFile(`static/roads/cells/${file}`, "utf8"));
	for (const f of cell.features) byId.set(String(f.id), f);
}
const allFeatures = [...byId.values()];
const wrong = STORIES.flatMap((story) => {
	const got = segmentsForStory(story, allFeatures).length;
	return got === EXPECTED_SEGMENTS[story.key]
		? []
		: [`${story.key}: ${got}, expected ${EXPECTED_SEGMENTS[story.key]}`];
});
if (wrong.length > 0) {
	console.error(`\nStory segment counts changed:\n  ${wrong.join("\n  ")}`);
	process.exit(1);
}
const names = STORIES.map((s) => ({ key: s.key, name: s.name, british: !s.countries }));
if (JSON.stringify(names) !== JSON.stringify(ROAD_LIST)) {
	console.error("\nsrc/lib/road-list.ts no longer matches STORIES");
	process.exit(1);
}
console.log(`All ${STORIES.length} stories match their expected segment counts.`);
