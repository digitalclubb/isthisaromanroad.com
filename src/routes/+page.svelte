<script lang="ts">
import { onMount, tick, untrack } from "svelte";
import { jsonLd, SITE } from "#lib/breadcrumbs.js";
import AboutRoads from "#lib/components/AboutRoads.svelte";
import Answer from "#lib/components/Answer.svelte";
import AskAgain from "#lib/components/AskAgain.svelte";
import Listening from "#lib/components/Listening.svelte";
import RoadMap from "#lib/components/Map.svelte";
import Question from "#lib/components/Question.svelte";
import RoadStory from "#lib/components/RoadStory.svelte";
import ShareCard from "#lib/components/ShareCard.svelte";
import SiteFooter from "#lib/components/SiteFooter.svelte";
import Wordmark from "#lib/components/Wordmark.svelte";
import { errorMessage, UserFacingError } from "#lib/errors.js";
import { answerTierFor, roadNarrative, roadSubtitle } from "#lib/format.js";
import { type GeocodeResult, geocode } from "#lib/geocode.js";
import { roadKey } from "#lib/road-key.js";
import { ROAD_LIST } from "#lib/road-list.js";
import type { LookupResult, RoadFeature, RoadIndex } from "#lib/roads.js";
import { rasterise, shareOrDownload } from "#lib/share.js";
import type { findStoryFor } from "#lib/stories.js";
import { goto, snapshot } from "$app/navigation";
import { page } from "$app/state";

// The bare wordmark is a brand name nobody searches for. Keep it at the front
// so the identity survives, then say what the page does in the words people
// actually type ("roman roads map", "roman roads near me").
const TITLE = "Is This a Roman Road? Roman Roads Map and Finder";
// The share card and the schema entity keep the bare wordmark. A social card
// headlined "Roman Roads Map and Finder" reads as SEO furniture; the keyword
// tail belongs in <title> and nowhere else.
const NAME = "Is this a Roman road?";
const DESCRIPTION =
	"Tap once and find out whether you are standing on a Roman road, from Britain to Syria. Live map of the empire’s network, with histories of its great roads.";

/**
 * Answers to the questions people actually search. Rendered visibly by
 * AboutRoads and emitted as FAQPage JSON-LD from the same array, so the two
 * cannot disagree.
 */
const FAQ = [
	{
		q: "How do I know if I am on a Roman road?",
		a: "Compare your position against a surveyed map of the network. This site does that: it checks your coordinates against the Itiner-e academic survey and tells you whether you are on the line, near it or a long way from the nearest one.",
	},
	{
		q: "Are Roman roads always straight?",
		a: "Usually but not always. Roman surveyors worked between fixed sighting points and held a straight alignment across obstacles, which is why Roman roads take hills head on. But they bend where the ground demands it, and plenty of straight British roads are enclosure roads or turnpikes rather than Roman work.",
	},
	{
		q: "Which modern roads follow Roman roads?",
		a: "Many do. The A5 follows Watling Street from London to Shrewsbury, the A2 follows it from Dover to London, the A46 runs along the Fosse Way between Leicester and Lincoln, the A68 follows Dere Street north of Corbridge, and the B2068 in Kent follows Stone Street almost exactly.",
	},
	{
		q: "Does this work outside Britain?",
		a: "Yes. The underlying survey covers the whole empire, so the site will answer anywhere from Scotland to Syria. Britain’s named roads and the great roads of the empire, from the Via Appia to the Via Nova Traiana in Jordan, have their own histories; elsewhere you get the survey’s own record of the road.",
	},
];

type Phase = "idle" | "listening" | "answered" | "error";

let phase = $state<Phase>("idle");
let result = $state<LookupResult | null>(null);
let userPoint = $state<[number, number] | null>(null);
// Radius of the location fix in metres; 0 for a searched place.
let accuracy = $state(0);
// What a search matched, best first; empty when the answer is for "here".
let places = $state.raw<GeocodeResult[]>([]);
let chosen = $state(0);
let answeredAt = 0;
const place = $derived(places[chosen] ?? null);
let error = $state<string | null>(null);

let idx = $state<RoadIndex | null>(null);
let pendingIndex: Promise<RoadIndex> | null = null;
let storyFor = $state<typeof findStoryFor | null>(null);

// Each user action increments this. In-flight promises bail if their token
// doesn't match the current one — fixes the race where a slow geolocation
// resolves after the user has hit "ask again".
let requestId = 0;

async function ensureIndex(): Promise<RoadIndex> {
	if (idx) {
		// The story failed to download last time: try again behind the answer.
		if (!storyFor) {
			import("#lib/stories.js").then(
				(m) => {
					storyFor = m.findStoryFor;
				},
				() => {},
			);
		}
		return idx;
	}
	if (!pendingIndex) {
		// Every answer draws a map, so start on its 300 KB while the phone is
		// still finding itself. Map.svelte handles a failure.
		import("maplibre-gl").catch(() => {});
		pendingIndex = Promise.all([
			import("#lib/roads.js").then((m) => m.loadRoadIndex()),
			// Optional: without it the answer falls back to the survey's record.
			import("#lib/stories.js").catch(() => null),
		])
			.then(([built, stories]) => {
				storyFor = stories?.findStoryFor ?? null;
				idx = built;
				return built;
			})
			.catch((e) => {
				pendingIndex = null;
				throw e;
			});
	}
	return pendingIndex;
}

// Fetch the lookup code once the page is quiet, not on the tap: the tap may
// come in a dead spot, and some browsers remember a failed import.
onMount(() => {
	const warm = () => {
		import("#lib/roads.js").catch(() => {});
		import("#lib/stories.js").catch(() => {});
	};
	if ("requestIdleCallback" in window) requestIdleCallback(warm);
	else setTimeout(warm, 1500);
});

function getGeolocation(): Promise<GeolocationPosition> {
	return new Promise((resolve, reject) => {
		if (typeof navigator === "undefined" || !navigator.geolocation) {
			reject(new UserFacingError("Your browser doesn’t support geolocation."));
			return;
		}
		navigator.geolocation.getCurrentPosition(
			resolve,
			(err) => {
				const msg =
					err.code === err.PERMISSION_DENIED
						? "Location permission denied. Try searching a place instead."
						: err.code === err.POSITION_UNAVAILABLE
							? "Your location couldn’t be determined."
							: "Locating timed out. Try again or search a place.";
				reject(new UserFacingError(msg));
			},
			{ enableHighAccuracy: true, maximumAge: 30_000, timeout: 15_000 },
		);
	});
}

/**
 * An answer gets its own history entry, so the back gesture returns to the
 * question. Without one it left the site, and closed the installed app.
 */
function openAnswer() {
	if (!page.state.asked) goto("", { state: { asked: true }, shallow: true, persistState: true });
}

let opened = false;
$effect(() => {
	if (page.state.asked) opened = true;
	else if (opened) {
		opened = false;
		untrack(clear);
	}
});

/** Screen readers and keyboards follow the page from question to answer. */
async function focusOn(selector: string) {
	await tick();
	document.querySelector<HTMLElement>(selector)?.focus();
}

async function askHere() {
	openAnswer();
	const id = ++requestId;
	phase = "listening";
	error = null;
	try {
		const [i, pos] = await Promise.all([ensureIndex(), getGeolocation()]);
		if (id !== requestId) return;
		userPoint = [pos.coords.longitude, pos.coords.latitude];
		accuracy = pos.coords.accuracy;
		places = [];
		const r = await i.findNearest(pos.coords.longitude, pos.coords.latitude);
		if (id !== requestId) return;
		result = r;
		answeredAt = Date.now();
		phase = "answered";
		focusOn(".word");
	} catch (e) {
		if (id !== requestId) return;
		error = errorMessage(e);
		result = null;
		phase = "error";
		focusOn(".word");
	}
}

async function askForPlace(query: string) {
	openAnswer();
	const id = ++requestId;
	phase = "listening";
	error = null;
	try {
		const [i, hits] = await Promise.all([ensureIndex(), geocode(query)]);
		if (id !== requestId) return;
		if (hits.length === 0) throw new UserFacingError(`No place matched "${query}".`);
		await answerPlace(i, hits, 0, id);
	} catch (e) {
		if (id !== requestId) return;
		error = errorMessage(e);
		result = null;
		phase = "error";
		focusOn(".word");
	}
}

async function answerPlace(i: RoadIndex, hits: GeocodeResult[], choice: number, id: number) {
	const hit = hits[choice];
	const r = await i.findNearest(hit.lng, hit.lat);
	if (id !== requestId) return;
	userPoint = [hit.lng, hit.lat];
	accuracy = 0;
	places = hits;
	chosen = choice;
	result = r;
	answeredAt = Date.now();
	phase = "answered";
	focusOn(".word");
}

/** The search matched a different Newport: answer for the one they meant. */
async function choosePlace(choice: number) {
	const id = ++requestId;
	const hits = places;
	phase = "listening";
	try {
		await answerPlace(await ensureIndex(), hits, choice, id);
	} catch (e) {
		if (id !== requestId) return;
		error = errorMessage(e);
		result = null;
		phase = "error";
		focusOn(".word");
	}
}

// Going back takes a moment, and a second tap in that moment would go back
// twice and leave the site.
let closing = false;

function reset() {
	if (closing) return;
	if (page.state.asked) {
		closing = true;
		history.back();
	} else clear();
}

// A phone may reload a forgotten tab hours later, somewhere else entirely.
const HERE_EXPIRES_MS = 30 * 60_000;

// Reading "More on Watling Street" and coming back should find the answer
// still there. Kept in sessionStorage by SvelteKit; never leaves the device.
snapshot({
	id: "answer",
	capture: () =>
		phase === "answered"
			? $state.snapshot({ result, userPoint, accuracy, places, chosen, answeredAt })
			: null,
	restore: (saved) => {
		if (!saved || !page.state.asked) return;
		if (saved.places.length === 0 && Date.now() - saved.answeredAt > HERE_EXPIRES_MS) return;
		requestId++;
		({ result, userPoint, accuracy, places, chosen, answeredAt } = saved);
		phase = "answered";
		// For the story and the rest of the road's line; the answer stands without.
		ensureIndex().catch(() => {});
	},
});

function clear() {
	requestId++;
	closing = false;
	phase = "idle";
	focusOn(".ask");
	result = null;
	userPoint = null;
	places = [];
	error = null;
}

let shareCardEl: HTMLDivElement | undefined = $state();
let sharing = $state(false);
let shareError = $state<string | null>(null);

async function share() {
	if (!shareCardEl || sharing) return;
	sharing = true;
	shareError = null;
	try {
		const blob = await rasterise(shareCardEl, 1200, 630);
		await shareOrDownload(blob, "is-this-a-roman-road.png");
	} catch (e) {
		shareError = e instanceof Error ? e.message : "Couldn’t prepare the share image.";
	} finally {
		sharing = false;
	}
}

// Honours physical proximity, the road's own reconstructive certainty and how
// well the phone knows where it is. See `answerTierFor` in src/lib/format.ts.
const tier = $derived(
	result ? answerTierFor(result.distanceMeters, result.road.properties.certainty, accuracy) : null,
);
const minimised = $derived(phase !== "idle");
const story = $derived(result && storyFor ? storyFor(result.road) : null);

// Whole road: every Itiner-e segment that shares the matched road's
// canonical key. Used for the map overlay and the share-card sketch so
// the user sees the line in its entirety, not just the nearest slice.
// Assembling it pulls in the road's other cells, so it's async: show the
// matched segment immediately, then widen to the whole road when it lands.
let roadSegments = $state<RoadFeature[]>([]);
$effect(() => {
	const current = result;
	const i = idx;
	if (!current) {
		roadSegments = [];
		return;
	}
	roadSegments = [current.road];
	if (i) {
		i.segmentsOfRoad(current.road).then((segs) => {
			// Guard against a slow assembly resolving after the user moved on.
			if (result === current) roadSegments = segs;
		});
	}
});
const matchedRoadKey = $derived(result ? roadKey(result.road) || null : null);
</script>

<svelte:head>
	<title>{TITLE}</title>
	<meta name="description" content={DESCRIPTION} />
	<link rel="canonical" href="{SITE}/" />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={NAME} />
	<meta property="og:description" content={DESCRIPTION} />
	<meta property="og:url" content="{SITE}/" />
	<meta property="og:image" content="{SITE}/og.png" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={NAME} />
	<meta name="twitter:description" content={DESCRIPTION} />
	<meta name="twitter:image" content="{SITE}/og.png" />
	{@html `<script type="application/ld+json">${jsonLd([
		{
			"@context": "https://schema.org",
			"@type": "WebApplication",
			name: NAME,
			description: DESCRIPTION,
			url: `${SITE}/`,
			applicationCategory: "TravelApplication",
			operatingSystem: "Any",
			offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" },
			about: { "@type": "Thing", name: "Roman roads" },
		},
		{
			"@context": "https://schema.org",
			"@type": "FAQPage",
			mainEntity: FAQ.map((f) => ({
				"@type": "Question",
				name: f.q,
				acceptedAnswer: { "@type": "Answer", text: f.a },
			})),
		},
	])}</` + `script>`}
</svelte:head>

<main class={{ answered: phase === "answered" || phase === "error" }}>
	<!-- The cold load is exactly one viewport: wordmark, rule, one CTA.
	     AboutRoads sits below it, inside <main> so the main landmark still
	     contains the page's prose. -->
	<div class="screen">
		<header class={["masthead", { minimised }]}>
			{#if phase !== "idle"}
				<button class="home" type="button" onclick={reset} aria-label="Is this a Roman road? Ask another question">
					<Wordmark minimised />
				</button>
			{/if}
		</header>

		<section class="stage">
			{#if phase === "idle"}
				<Question onAsk={askHere} onSearch={askForPlace} />
			{:else if phase === "listening"}
				<Listening />
			{:else if phase === "answered" && result}
				{#if tier}<Answer {result} {tier} {accuracy} place={place?.short ?? null} />{/if}
				{#if places.length > 1}
					<details class="more elsewhere">
						<summary>A different place?</summary>
						<ul role="list">
							{#each places as p, i (`${p.lat},${p.lng},${i}`)}
								{#if i !== chosen}
									<li><button type="button" onclick={() => choosePlace(i)}>{p.label}</button></li>
								{/if}
							{/each}
						</ul>
					</details>
				{/if}

				<div class="map-frame">
					<RoadMap
						{userPoint}
						{roadSegments}
						{matchedRoadKey}
						pointOnRoad={result.pointOnRoad}
					/>
				</div>

				{#if story}
					<RoadStory {story} />
				{/if}

				{#if !story || result.road.properties.citation || result.road.properties.bibliography}
					<details class="more">
						<summary>{story ? "Source" : "More about this road"}</summary>
						<div class="more-body">
							{#if !story}
								{#if roadSubtitle(result.road)}
									<p class="more-sub">{roadSubtitle(result.road)}</p>
								{/if}
								<p>{roadNarrative(result.road)}</p>
							{/if}
							{#if result.road.properties.citation || result.road.properties.bibliography}
								<p class="cite">
									<small>
										Source: {result.road.properties.citation ?? ""}
										{#if result.road.properties.bibliography}
											· {result.road.properties.bibliography}
										{/if}
									</small>
								</p>
							{/if}
						</div>
					</details>
				{/if}

				<AskAgain
					onAskAgain={reset}
					onShare={share}
					{sharing}
				/>
				{#if shareError}
					<p class="share-error" role="alert">{shareError}</p>
				{/if}
			{:else if phase === "answered" && !result}
				<div class="error">
					<h2 class="word" tabindex="-1" aria-describedby="answer-detail">Beyond the roads.</h2>
					<p class="sub" id="answer-detail">No Roman road for hundreds of miles. You’re well outside the empire’s reach.</p>
				</div>
				<AskAgain onAskAgain={reset} />
			{:else if phase === "error"}
				<div class="error">
					<h2 class="word" tabindex="-1" aria-describedby="answer-detail">Hmm.</h2>
					<p class="sub" id="answer-detail">{error}</p>
				</div>
				<AskAgain onAskAgain={reset} />
			{/if}
		</section>
	</div>

	{#if phase === "idle"}
		<AboutRoads roads={ROAD_LIST} faq={FAQ} />
	{/if}
</main>

<SiteFooter current="home" />

<!-- Off-screen render target for the share card. html-to-image rasterises
     this node into PNG. Kept in the DOM (not display:none) so fonts apply;
     positioned far off-screen and aria-hidden + inert. -->
{#if phase === "answered" && result}
	<div class="share-host" bind:this={shareCardEl} aria-hidden="true" inert>
		{#if tier}
			<ShareCard {result} {tier} {roadSegments} {userPoint} searched={place !== null} town={place?.town ?? null} />
		{/if}
	</div>
{/if}

<style>
	/* .screen holds the cold-load composition and occupies exactly one
	   viewport. main is now just the landmark wrapper, so AboutRoads can sit
	   inside it without competing with the hero for height. */
	.screen {
		min-height: 100dvh;
		display: grid;
		grid-template-rows: auto 1fr;
		gap: 0;
		padding: clamp(1rem, 3vw, 1.75rem);
		max-width: 720px;
		margin: 0 auto;
	}

	.masthead {
		padding-top: clamp(0.5rem, 3vh, 1.5rem);
		transition: padding 400ms var(--ease);
	}
	.masthead.minimised {
		padding-top: 0;
	}
	.home {
		display: inline-flex;
		cursor: pointer;
		/* Expand the hit area without changing the visual position so the tiny
		   minimised wordmark still meets a 44px tap target on mobile. */
		padding: 12px 8px;
		margin: -12px -8px;
	}

	.stage {
		display: flex;
		flex-direction: column;
		justify-content: flex-start;
	}

	/* Vertical-centre the question on the cold load so the page feels like a
	   single thought rather than a UI. Once answered, content stacks naturally
	   from the top. The 1fr row already fills .screen, so no min-height is
	   needed — the old calc() was tuned for a footer that no longer sits in
	   this grid and had silently stopped binding. */
	main:not(.answered) .stage {
		justify-content: center;
	}

	.map-frame {
		margin-top: clamp(1.5rem, 4vh, 2rem);
		height: clamp(280px, 45vh, 460px);
		border-radius: var(--radius);
		overflow: hidden;
		box-shadow: var(--shadow);
		border: 1px solid var(--surface-deep);
		background: var(--surface);
	}

	.more {
		margin-top: clamp(1.25rem, 3vh, 1.75rem);
		font-family: var(--font-body);
		color: var(--ink-soft);
	}
	.more summary {
		font-family: var(--font-display);
		font-size: 0.86rem;
		text-transform: uppercase;
		letter-spacing: 0.16em;
		font-weight: 700;
		cursor: pointer;
		list-style: none;
		/* Bumped from 0.6rem to push towards WCAG 2.2 SC 2.5.5 (AAA, 44px). */
		padding: 0.95rem 0.5rem;
		margin: 0 -0.5rem;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		color: var(--ink-soft);
		transition: color 200ms var(--ease);
		border-radius: 4px;
	}
	.more summary::-webkit-details-marker {
		display: none;
	}
	.more summary::after {
		content: "+";
		font-family: var(--font-display);
		font-size: 1.1rem;
		line-height: 1;
		color: var(--gold);
		transition: transform 240ms var(--ease);
	}
	.more[open] summary::after {
		transform: rotate(45deg);
	}
	.more summary:hover {
		color: var(--ink);
	}
	.more-body {
		padding-top: 0.5rem;
		max-width: 60ch;
		font-size: 0.95rem;
		line-height: 1.6;
		animation: fadeUp 300ms var(--ease-out);
	}
	.more-sub {
		font-style: italic;
		margin: 0 0 0.5rem;
		font-size: 0.85rem;
		text-transform: lowercase;
	}
	.elsewhere {
		margin-top: 0.75rem;
	}
	.elsewhere ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.elsewhere button {
		min-height: 44px;
		padding: 0.4rem 0;
		text-align: left;
		font-family: var(--font-display);
		font-size: 1.05rem;
		line-height: 1.35;
		color: var(--ink);
		text-decoration: underline;
		text-decoration-color: var(--gold);
		text-decoration-thickness: 1px;
		text-underline-offset: 4px;
	}
	.elsewhere button:hover {
		color: var(--brand);
	}
	.cite {
		margin-top: 0.6rem;
		font-size: 0.85rem;
	}

	.error {
		text-align: left;
		animation: fadeUp 500ms var(--ease-out) both;
	}
	.error .word {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(2.8rem, 12vw, 5rem);
		line-height: 1;
		color: var(--ink);
		margin: 0 0 0.5rem;
		letter-spacing: -0.02em;
	}
	.error .sub {
		font-family: var(--font-display);
		font-style: italic;
		color: var(--ink-soft);
		font-size: clamp(1.05rem, 3vw, 1.2rem);
		max-width: 36ch;
		margin: 0.8rem 0 0;
	}


	@keyframes fadeUp {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.share-error {
		text-align: center;
		font-family: var(--font-body);
		font-size: 0.85rem;
		color: var(--warn);
		margin: 0.6rem 0 0;
	}

	:global(.share-host) {
		position: fixed;
		left: -20000px;
		top: 0;
		pointer-events: none;
	}
</style>
