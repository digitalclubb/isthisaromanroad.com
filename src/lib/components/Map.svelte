<script lang="ts">
import type { Feature, LineString, MultiLineString } from "geojson";
import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
// MapLibre 6 loads its worker from a file beside its own module, which the
// bundler doesn't emit. `?url` makes Vite ship it as a hashed asset.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { onMount } from "svelte";
import { buildStyle, type StyleVariant } from "#lib/map/style-parchment.js";
import { PALETTE } from "#lib/theme.js";

type Props = {
	userPoint: [number, number] | null;
	roadSegments: Array<Feature<LineString | MultiLineString>>;
	matchedRoadKey: string | null;
	pointOnRoad: [number, number] | null;
	/**
	 * Cap on interactive zoom. The country and county overview pages pass a
	 * value because they render geometry simplified to a 500 m tolerance: at
	 * street zoom the user would be looking at a line that is deliberately
	 * wrong. Undefined leaves MapLibre's default, which is what the app and the
	 * road pages want, since those draw full-resolution geometry.
	 */
	maxZoom?: number;
};

const { userPoint, roadSegments, matchedRoadKey, pointOnRoad, maxZoom }: Props = $props();

let container: HTMLDivElement;
let map: MaplibreMap | null = null;
let loaded = $state(false);
let failed = $state(false);

let roadColour: string = PALETTE.parchment.brand;
let casingColour: string = PALETTE.parchment.surface;
let drawnRoadKey: string | null = null;
let drawAnimFrame = 0;

onMount(() => {
	let disposed = false;
	const draw = async () => {
		const maplibregl = await import("maplibre-gl");
		if (disposed) return;
		maplibregl.setWorkerUrl(workerUrl);

		const variant: StyleVariant = window.matchMedia("(prefers-color-scheme: dark)").matches
			? "walnut"
			: "parchment";

		map = new maplibregl.Map({
			container,
			style: buildStyle(variant),
			// Neutral starting frame over the heart of the road network. Barely
			// seen: every render path below fitBounds/flyTo to the data at hand.
			center: [12, 43],
			zoom: 3,
			attributionControl: { compact: true },
			maxPitch: 0,
			// One finger scrolls the page and two move the map. The map fills most
			// of a phone's width, so it otherwise traps anyone reading past it.
			cooperativeGestures: true,
			locale: {
				"CooperativeGesturesHandler.MobileHelpText": "Two fingers to move the map",
				"CooperativeGesturesHandler.WindowsHelpText": "Ctrl and scroll to zoom the map",
				"CooperativeGesturesHandler.MacHelpText": "⌘ and scroll to zoom the map",
			},
			...(maxZoom === undefined ? {} : { maxZoom }),
		});
		map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

		// Tile errors are survivable; without its worker the map stays blank.
		map.on("error", (e) => {
			if (!loaded && /worker failed/i.test(e.error?.message ?? "")) failed = true;
		});
		map.on("load", () => {
			if (disposed || !map) return;
			const p = PALETTE[variant];
			const COLOUR_VELLUM = p.surface;
			const COLOUR_TERRACOTTA = p.brand;
			const COLOUR_GOLD = p.gold;
			const COLOUR_VERDIGRIS = p.ok;
			const COLOUR_INK = p.ink;

			// lineMetrics: true is required for the line-gradient + line-progress
			// "draw-on" animation below.
			map.addSource("road", {
				type: "geojson",
				data: emptyFc(),
				lineMetrics: true,
			});
			map.addLayer({
				id: "road-line-casing",
				type: "line",
				source: "road",
				paint: {
					"line-color": COLOUR_VELLUM,
					"line-width": 10,
					"line-opacity": 0.92,
				},
				layout: { "line-cap": "round", "line-join": "round" },
			});
			map.addLayer({
				id: "road-line",
				type: "line",
				source: "road",
				paint: { "line-color": COLOUR_TERRACOTTA, "line-width": 4 },
				layout: { "line-cap": "round", "line-join": "round" },
			});

			// Cache the final colours on the map object so the draw-on animation
			// outside this scope can reach them without re-computing.
			roadColour = COLOUR_TERRACOTTA;
			casingColour = COLOUR_VELLUM;
			map.addSource("point-on-road", { type: "geojson", data: emptyFc() });
			map.addLayer({
				id: "point-on-road-halo",
				type: "circle",
				source: "point-on-road",
				paint: {
					"circle-radius": 16,
					"circle-color": COLOUR_GOLD,
					"circle-opacity": 0.38,
				},
			});
			map.addLayer({
				id: "point-on-road",
				type: "circle",
				source: "point-on-road",
				paint: {
					"circle-radius": 6,
					"circle-color": COLOUR_INK,
					"circle-stroke-color": COLOUR_GOLD,
					"circle-stroke-width": 2.5,
				},
			});
			map.addSource("user", { type: "geojson", data: emptyFc() });
			map.addLayer({
				id: "user-halo",
				type: "circle",
				source: "user",
				paint: {
					"circle-radius": 18,
					"circle-color": COLOUR_VERDIGRIS,
					"circle-opacity": 0.22,
				},
			});
			map.addLayer({
				id: "user",
				type: "circle",
				source: "user",
				paint: {
					"circle-radius": 7,
					"circle-color": COLOUR_VERDIGRIS,
					"circle-stroke-color": COLOUR_VELLUM,
					"circle-stroke-width": 2.5,
				},
			});
			loaded = true;
		});
	};
	// No signal for the library, or no WebGL. The answer above still stands.
	draw().catch(() => {
		if (!disposed) failed = true;
	});

	return () => {
		disposed = true;
		if (drawAnimFrame) cancelAnimationFrame(drawAnimFrame);
		map?.remove();
		map = null;
	};
});

function emptyFc(): GeoJSON.FeatureCollection {
	return { type: "FeatureCollection", features: [] };
}

/**
 * Animates the road's line-gradient so the Roman line draws itself onto the
 * parchment from start to end. Uses line-progress (requires lineMetrics on
 * the source). Respects prefers-reduced-motion by snapping to the final
 * solid colour with no animation.
 */
function clearGradient() {
	if (!map) return;
	map.setPaintProperty("road-line", "line-gradient", undefined);
	map.setPaintProperty("road-line-casing", "line-gradient", undefined);
	map.setPaintProperty("road-line", "line-color", roadColour);
	map.setPaintProperty("road-line-casing", "line-color", casingColour);
}

function animateDrawOn() {
	if (!map) return;
	if (drawAnimFrame) cancelAnimationFrame(drawAnimFrame);

	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	if (reduced) {
		// Clear any gradient left over from a prior animated render so
		// `line-color` actually shows. (line-gradient takes precedence.)
		clearGradient();
		return;
	}

	const start = performance.now();
	const duration = 1100;
	const TRANSPARENT = "rgba(0,0,0,0)";

	const step = (now: number) => {
		if (!map) return;
		const t = Math.min(1, (now - start) / duration);
		const eased = 1 - (1 - t) ** 3; // easeOutCubic
		// Clamp the boundary to (0, 1) — step expression with boundary
		// exactly at 1 leaves the very last pixel transparent.
		const cut = Math.max(0.001, Math.min(0.999, eased));
		map.setPaintProperty("road-line", "line-gradient", [
			"step",
			["line-progress"],
			roadColour,
			cut,
			TRANSPARENT,
		]);
		map.setPaintProperty("road-line-casing", "line-gradient", [
			"step",
			["line-progress"],
			casingColour,
			cut,
			TRANSPARENT,
		]);
		if (t < 1) {
			drawAnimFrame = requestAnimationFrame(step);
		} else {
			// Animation complete — drop the gradient and let the solid
			// line-color render the final state cleanly (no clipped end-pixel,
			// no lingering per-frame cost).
			drawAnimFrame = 0;
			clearGradient();
		}
	};
	drawAnimFrame = requestAnimationFrame(step);
}

$effect(() => {
	if (!loaded || !map) return;

	const userSrc = map.getSource("user") as GeoJSONSource | undefined;
	userSrc?.setData(
		userPoint
			? {
					type: "FeatureCollection",
					features: [
						{
							type: "Feature",
							properties: {},
							geometry: { type: "Point", coordinates: userPoint },
						},
					],
				}
			: emptyFc(),
	);

	const roadSrc = map.getSource("road") as GeoJSONSource | undefined;
	roadSrc?.setData(
		roadSegments.length > 0 ? { type: "FeatureCollection", features: roadSegments } : emptyFc(),
	);

	// When the matched road changes (by canonical key, not by which
	// segment within it), draw the new line onto the parchment.
	if (matchedRoadKey && matchedRoadKey !== drawnRoadKey) {
		drawnRoadKey = matchedRoadKey;
		animateDrawOn();
	} else if (!matchedRoadKey) {
		drawnRoadKey = null;
	}

	const ponrSrc = map.getSource("point-on-road") as GeoJSONSource | undefined;
	ponrSrc?.setData(
		pointOnRoad
			? {
					type: "FeatureCollection",
					features: [
						{
							type: "Feature",
							properties: {},
							geometry: { type: "Point", coordinates: pointOnRoad },
						},
					],
				}
			: emptyFc(),
	);
});

// The camera moves only for a new answer. The rest of the road's line arrives
// a moment after the map does, and mustn't pull it back from under a finger.
$effect(() => {
	if (!loaded || !map) return;

	if (userPoint && pointOnRoad) {
		const minX = Math.min(userPoint[0], pointOnRoad[0]);
		const maxX = Math.max(userPoint[0], pointOnRoad[0]);
		const minY = Math.min(userPoint[1], pointOnRoad[1]);
		const maxY = Math.max(userPoint[1], pointOnRoad[1]);
		map.fitBounds(
			[
				[minX, minY],
				[maxX, maxY],
			],
			{ padding: 80, maxZoom: 15, duration: 900 },
		);
	} else if (userPoint) {
		map.flyTo({ center: userPoint, zoom: 13, duration: 900 });
	} else if (roadSegments.length > 0) {
		// Road-only view (no user point): frame the whole road. Used by
		// the per-road SEO pages so they don't land on the default
		// network-wide centre.
		const bbox = bboxOfSegments(roadSegments);
		if (bbox) {
			map.fitBounds(bbox, { padding: 60, maxZoom: 11, duration: 900 });
		}
	}
});

function bboxOfSegments(
	segments: Array<Feature<LineString | MultiLineString>>,
): [[number, number], [number, number]] | null {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const f of segments) {
		const g = f.geometry;
		const lines = g.type === "LineString" ? [g.coordinates] : g.coordinates;
		for (const line of lines) {
			for (const c of line) {
				if (c[0] < minX) minX = c[0];
				if (c[0] > maxX) maxX = c[0];
				if (c[1] < minY) minY = c[1];
				if (c[1] > maxY) maxY = c[1];
			}
		}
	}
	if (minX === Number.POSITIVE_INFINITY) return null;
	return [
		[minX, minY],
		[maxX, maxY],
	];
}
</script>

{#if failed}
	<p class="failed">The map couldn’t be drawn just now.</p>
{/if}
<div
	bind:this={container}
	class={["map", { hidden: failed }]}
	role="group"
	aria-label={pointOnRoad ? "Map of the nearest Roman road" : "Map of the surveyed Roman line"}
></div>

<style>
	.map {
		width: 100%;
		height: 100%;
		min-height: 280px;
		background: var(--bg);
	}
	.hidden {
		display: none;
	}
	.failed {
		height: 100%;
		margin: 0;
		display: grid;
		place-items: center;
		font-family: var(--font-display);
		font-style: italic;
		font-size: 1.1rem;
		color: var(--ink-soft);
	}
	.map :global(.maplibregl-cooperative-gesture-screen) {
		background: color-mix(in srgb, var(--bg) 72%, transparent);
		color: var(--ink);
		font-family: var(--font-display);
		font-style: italic;
		font-weight: 500;
		font-size: 1.35rem;
	}
	.map :global(.maplibregl-ctrl-attrib) {
		font-size: 10px;
		background: rgb(239 228 205 / 0.7);
		color: var(--ink-soft);
		font-family: var(--font-body);
	}
	.map :global(.maplibregl-ctrl-attrib a) {
		color: var(--ink-soft);
		text-decoration-color: var(--gold);
	}
	.map :global(.maplibregl-ctrl-attrib a:hover) {
		color: var(--brand-deep);
	}
	@media (prefers-color-scheme: dark) {
		.map :global(.maplibregl-ctrl-attrib) {
			background: rgb(27 20 16 / 0.75);
		}
		.map :global(.maplibregl-ctrl-attrib a:hover) {
			color: var(--gold-soft);
		}
	}
	.map :global(.maplibregl-ctrl-group) {
		background: var(--surface);
		box-shadow: var(--shadow);
		border-radius: 999px;
		overflow: hidden;
	}
	.map :global(.maplibregl-ctrl-group button) {
		color: var(--ink);
		width: 44px;
		height: 44px;
	}
	.map :global(.maplibregl-ctrl-group button + button) {
		border-top-color: var(--surface-deep);
	}
	.map :global(.maplibregl-ctrl-group button:focus-visible) {
		outline: 3px solid var(--gold);
		outline-offset: -3px;
		border-radius: 22px;
		box-shadow: none;
	}
	/* MapLibre's icons are near-black images, so walnut needs them inverted. */
	@media (prefers-color-scheme: dark) and (forced-colors: none) {
		.map :global(.maplibregl-ctrl-icon),
		.map :global(.maplibregl-ctrl-attrib-button) {
			filter: invert(1) sepia(0.3);
		}
	}
	.map :global(.maplibregl-ctrl-group button:hover) {
		background: var(--surface-deep);
	}
</style>
