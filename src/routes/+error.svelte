<script lang="ts">
import { afterNavigate } from "$app/navigation";
import { page } from "$app/state";

let checking = $state(true);
const missing = $derived(page.status === 404);

// Moving between pages asks the network for data, which fails in a dead spot
// even when the worker holds the whole page. So reload if it is stored: that
// reads the stored copy. Going by the failure rather than navigator.onLine
// also covers one bar of signal and the back gesture.
afterNavigate(async ({ type }) => {
	// "enter" means a full page load failed, so another would only loop.
	const { href } = location;
	const stored = type !== "enter" && !missing && (await isStored());
	if (location.href !== href) return; // moved on while checking
	if (stored) location.reload();
	else checking = false;
});

async function isStored(): Promise<boolean> {
	try {
		const url = location.origin + location.pathname;
		return Boolean(await caches.match(url, { ignoreSearch: true }));
	} catch {
		return false;
	}
}

// Ask first: reloading without signal would swap the app for the browser's
// own offline page, which an installed app has no way back from.
async function retry() {
	try {
		await fetch(location.href, { method: "HEAD" });
		location.reload();
	} catch {
		// Still no signal; the message stands.
	}
}
</script>

<svelte:head>
	<title>{missing ? "No such page" : "Page unavailable"} | Is this a Roman road?</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main>
	{#if missing || !checking}
		<h1>Hmm.</h1>
		<p>
			{missing
				? "There’s no page at this address."
				: "This page couldn’t be reached. Check your signal and try again."}
		</p>
		{#if !missing}
			<button type="button" onclick={retry}>Try again</button>
		{/if}
		<a href="/">Ask the road</a>
	{/if}
</main>

<style>
	main {
		max-width: 36rem;
		margin: 0 auto;
		padding: clamp(3rem, 15vh, 7rem) 1.25rem;
		font-family: var(--font-display);
		font-weight: 500;
		font-size: 1.2rem;
		line-height: 1.5;
		color: var(--ink);
	}
	h1 {
		font-size: clamp(3rem, 14vw, 5rem);
		font-weight: 700;
		line-height: 1;
		margin: 0 0 1rem;
	}
	p {
		margin: 0 0 1rem;
	}
	a,
	button {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		margin-right: 1.5rem;
		text-decoration: underline;
		text-decoration-color: var(--gold);
		text-decoration-thickness: 1px;
		text-underline-offset: 4px;
	}
</style>
