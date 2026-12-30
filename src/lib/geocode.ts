/**
 * Thin wrapper over Nominatim geocoding. Free, no API key. Usage policy
 * requires identifying the app via Referer (sent automatically by browsers
 * on production), no more than 1 req/sec, and no heavy parallel use.
 * https://operations.osmfoundation.org/policies/nominatim/
 *
 * If we ever exceed the free tier or want to set a User-Agent, this should
 * move behind a SvelteKit +server.ts route that proxies the request and adds
 * the header (User-Agent can't be set from the browser).
 */

import { UserFacingError } from "./errors.js";

const DEFAULT_TIMEOUT_MS = 10_000;
const ENDPOINT = "https://nominatim.openstreetmap.org/search";

export type GeocodeResult = {
	lat: number;
	lng: number;
	/** Nominatim's full name: "Newport, Telford and Wrekin, England, TF10 7AB, United Kingdom". */
	label: string;
	/** Its first two parts, enough to recognise: "Newport, Telford and Wrekin". */
	short: string;
	/** Town and county only, for the share card; null if neither is known. */
	town: string | null;
};

export async function geocode(query: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
	const merged = signal ? mergeSignals(signal, controller.signal) : controller.signal;

	try {
		const params = new URLSearchParams({
			q: query,
			format: "jsonv2",
			limit: "5",
			addressdetails: "1",
		});
		const res = await fetch(`${ENDPOINT}?${params}`, {
			headers: { Accept: "application/json" },
			signal: merged,
		});
		if (!res.ok) {
			throw new UserFacingError("The place search is busy. Wait a minute, or use your location.");
		}
		const data = (await res.json()) as Array<{
			lat: string;
			lon: string;
			display_name: string;
			address?: Record<string, string>;
		}>;
		// The same place often comes back twice, as a point and as a boundary.
		const same = (a: (typeof data)[number], b: (typeof data)[number]) =>
			a.display_name === b.display_name &&
			Math.abs(Number(a.lat) - Number(b.lat)) < 0.1 &&
			Math.abs(Number(a.lon) - Number(b.lon)) < 0.1;
		const unique = data.filter((d, i) => data.findIndex((o) => same(o, d)) === i);
		return unique.map((d) => ({
			lat: Number.parseFloat(d.lat),
			lng: Number.parseFloat(d.lon),
			label: d.display_name,
			short: d.display_name.split(", ").slice(0, 2).join(", "),
			town: townOf(d.address),
		}));
	} catch (e) {
		if (controller.signal.aborted && !signal?.aborted) {
			throw new UserFacingError("Search timed out. Check your connection and try again.");
		}
		if (e instanceof UserFacingError) throw e;
		throw new UserFacingError(
			"The place search couldn’t be reached. Check your signal and try again.",
		);
	} finally {
		clearTimeout(timer);
	}
}

function townOf(address: Record<string, string> = {}): string | null {
	const town = address.city ?? address.town ?? address.village;
	return [town, address.county].filter(Boolean).join(", ") || null;
}

function mergeSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
	const c = new AbortController();
	const onAbort = () => c.abort();
	a.addEventListener("abort", onAbort, { once: true });
	b.addEventListener("abort", onAbort, { once: true });
	if (a.aborted || b.aborted) c.abort();
	return c.signal;
}
