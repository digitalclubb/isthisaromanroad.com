import { STORIES } from "#lib/stories.js";
import type { PageServerLoad } from "./$types.js";

/**
 * Only the names, for the list of links. The stories themselves run to some
 * 40 KB of prose that the cold load doesn't need, so the page imports them
 * with the road index when a question is asked.
 */
export const load: PageServerLoad = () => ({
	roads: STORIES.map((s) => ({ key: s.key, name: s.name, british: !s.countries })),
});
