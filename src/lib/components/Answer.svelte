<script lang="ts">
import { type AnswerTier, bearingToWords, formatDistance, roadDisplayName } from "#lib/format.js";
import type { LookupResult } from "#lib/roads.js";
import RuleGold from "./RuleGold.svelte";

type Props = {
	result: LookupResult;
	tier: AnswerTier;
	/** Radius of the location fix in metres. */
	accuracy?: number;
	/** The searched place this answers for, or null for where the user stands. */
	place?: string | null;
};
let { result, tier, accuracy = 0, place = null }: Props = $props();

const name = $derived(roadDisplayName(result.road));
const dist = $derived(formatDistance(result.distanceMeters));
const dir = $derived(bearingToWords(result.bearingFromUser));
</script>

<!-- The headline takes focus when the answer lands (see +page.svelte), which
     announces it. A live region inserted with its text already in it does not. -->
<div class="answer">
	{#if place}<p class="place" id="answer-place">{place}</p>{/if}
	{#if tier === "out"}
		<h2 class="word" tabindex="-1" aria-describedby="answer-place answer-detail">Out of reach.</h2>
		<RuleGold animated />
		<p class="sub" id="answer-detail">
			The Romans didn’t build this far.
			The nearest known line is
			{#if name}
				<em class="roman">{name}</em>,
			{:else}
				an unnamed Roman road,
			{/if}
			{dist} {dir}.
		</p>
	{:else if tier === "unsure"}
		<h2 class="word" tabindex="-1" aria-describedby="answer-place answer-detail">Perhaps.</h2>
		<RuleGold animated />
		<p class="sub" id="answer-detail">
			Your location is only known to within {formatDistance(accuracy)}.
			The nearest line is
			{#if name}<em class="roman">{name}</em>.{:else}an unnamed Roman road.{/if}
		</p>
	{:else if tier === "walking"}
		<h2 class="word" tabindex="-1" aria-describedby="answer-place answer-detail">Yes.</h2>
		<RuleGold animated />
		<p class="sub" id="answer-detail">
			{#if place}It stands{:else}And you’re <em class="emph">walking</em>{/if}
			{place ? "on the line of" : "the line of"}
			{#if name}<em class="roman">{name}</em>.{:else}an unnamed Roman road.{/if}
		</p>
	{:else if tier === "on"}
		<h2 class="word" tabindex="-1" aria-describedby="answer-place answer-detail">Yes.</h2>
		<RuleGold animated />
		<p class="sub" id="answer-detail">
			{place ? "It stands" : "You stand"} on the line of
			{#if name}<em class="roman">{name}</em>.{:else}an unnamed Roman road.{/if}
		</p>
	{:else if tier === "close"}
		<h2 class="word" tabindex="-1" aria-describedby="answer-place answer-detail">Nearly.</h2>
		<RuleGold animated />
		<p class="sub" id="answer-detail">
			Close to
			{#if name}<em class="roman">{name}</em>,{:else}an unnamed Roman road,{/if}
			{dist} {dir}.
		</p>
	{:else}
		<h2 class="word" tabindex="-1" aria-describedby="answer-place answer-detail">Probably not.</h2>
		<RuleGold animated />
		<p class="sub" id="answer-detail">
			The nearest is
			{#if name}<em class="roman">{name}</em>,{:else}an unnamed Roman road,{/if}
			{dist} {dir}.
		</p>
	{/if}
</div>

<style>
	.answer {
		text-align: left;
		padding: clamp(1rem, 3vh, 1.5rem) 0 0;
	}
	.place {
		font-family: var(--font-display);
		font-style: italic;
		font-weight: 500;
		font-size: clamp(1.1rem, 3.8vw, 1.4rem);
		line-height: 1.3;
		color: var(--ink);
		margin: 0 0 0.4rem;
	}
	.word {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(4rem, 18vw, 8.5rem);
		line-height: 0.92;
		letter-spacing: -0.04em;
		color: var(--ink);
		margin: 0 0 0.7rem;
		transform-origin: left center;
		animation: inscribe 720ms var(--ease-out) both;
	}
	.sub {
		font-family: var(--font-display);
		font-style: italic;
		font-weight: 500;
		font-size: clamp(1.1rem, 3.8vw, 1.4rem);
		line-height: 1.5;
		color: var(--ink-soft);
		margin: 1.1rem 0 0;
		max-width: 32ch;
		animation: fadeUp 700ms var(--ease-out) 600ms both;
	}
	.roman {
		font-style: italic;
		/* Cormorant Garamond doesn't ship the `smcp` feature; leave
		   font-feature-settings off so the browser can synthesize small caps
		   from the loaded glyphs. (Listing "smcp" would *block* synthesis.) */
		font-variant-caps: small-caps;
		font-weight: 500;
		color: var(--ink);
		letter-spacing: 0.04em;
		border-bottom: 1px solid var(--gold);
		padding-bottom: 1px;
	}
	.emph {
		font-style: italic;
		color: var(--brand);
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
	/*
	 * Inscribe is transform-only (scaleX) — visually approximates the
	 * "settling from looser to tighter" effect of the previous
	 * letter-spacing animation without triggering layout each frame.
	 * scaleX is compositor-only; letter-spacing isn't.
	 */
	@keyframes inscribe {
		from {
			opacity: 0;
			transform: scaleX(1.018);
		}
		to {
			opacity: 1;
			transform: scaleX(1);
		}
	}
</style>
