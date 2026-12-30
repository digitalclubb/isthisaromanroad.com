/** An error whose message was written for the person using the site. */
export class UserFacingError extends Error {}

/**
 * What to tell the user about a failure. Anything not written for them (a
 * browser's "Failed to fetch", a status code) becomes one plain sentence.
 */
export function errorMessage(e: unknown): string {
	return e instanceof UserFacingError
		? e.message
		: "The road data couldn’t be reached. Check your signal and ask again.";
}
