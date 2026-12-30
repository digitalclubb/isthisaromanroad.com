<script lang="ts">
import "../app.css";

// Preload the three latin webfonts the first screen paints with. Inter sets
// only small print, so it can arrive with the CSS. Vite rewrites
// the `?url` imports to content-hashed asset paths matching the URLs the
// `@font-face` rules from Fontsource will request — so the browser fetches
// in parallel with the CSS instead of waiting for CSS parse to discover
// the @font-face. Eliminates the FOUT (parchment momentarily set in
// Georgia + system sans) that swap+no-preload would otherwise show.
import cormorant500i from "@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-italic.woff2?url";
import cormorant500 from "@fontsource/cormorant-garamond/files/cormorant-garamond-latin-500-normal.woff2?url";
import cormorant700 from "@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff2?url";
import { onMount } from "svelte";
import { beforeNavigate } from "$app/navigation";

const { children } = $props();

// Without signal, open links as whole pages: the worker holds each page's HTML
// but not the data request a client-side navigation makes, which ended in
// "500 Internal Error" on a road page that was already on the phone.
beforeNavigate(({ to, from, type, willUnload, cancel }) => {
	if (navigator.onLine || willUnload || type === "popstate" || !to) return;
	if (to.url.pathname === from?.url.pathname) return;
	cancel();
	location.href = to.url.href;
});

// The PWA service worker (see vite.config.ts for why this isn't injected).
// Absolute path so nested routes register the root-scoped worker. Not built
// in dev, so production only. Updates install in the background and wait;
// a waiting worker is only activated while the app is hidden, and the page
// then reloads before it's seen again, so an answer is never interrupted.
// One left open is restored after the reload (see snapshot in +page.svelte).
// ponytail: activation covers every tab, so a second, visible tab can lose
// old lazy chunks before its deferred reload. Fix in the worker (skipWaiting
// only when all clients are hidden) if multi-tab use ever matters.
onMount(() => {
	if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
	const sw = navigator.serviceWorker;
	sw.register("/sw.js")
		.then((reg) => {
			// A worker already active means any controllerchange is an update,
			// even after a shift-reload left this page uncontrolled.
			if (reg.active) hadController = true;
			document.addEventListener("visibilitychange", () => {
				if (document.hidden) reg.waiting?.postMessage({ type: "SKIP_WAITING" });
			});
		})
		.catch(() => {});
	// First install claims the page (clientsClaim): nothing to reload.
	let hadController = Boolean(sw.controller);
	sw.addEventListener("controllerchange", () => {
		if (!hadController) {
			hadController = true;
			return;
		}
		if (document.hidden) location.reload();
		else document.addEventListener("visibilitychange", () => location.reload(), { once: true });
	});
});
</script>

<svelte:head>
	<link rel="preload" href={cormorant700} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={cormorant500i} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="preload" href={cormorant500} as="font" type="font/woff2" crossorigin="anonymous" />
</svelte:head>

{@render children()}
