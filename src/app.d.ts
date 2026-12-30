declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** Set on the history entry an answer opens, so Back closes it. */
			asked?: boolean;
		}
		// interface Platform {}
	}
}

export {};
