type Window = { failures: number; resetsAt: number };

type Limits = {
	/** Failures a key may have in one window. */
	limit: number;
	windowMs: number;
	/** Keys kept at once; past it the oldest window is dropped, so memory is bounded. */
	maxKeys: number;
};

/** Seconds to wait when only attempts still being checked fill a limit: they end soon. */
const PENDING_RETRY_AFTER = 1;

/**
 * Failures per key in a window that starts at the first one, and the attempts
 * still being checked, in the memory of this instance.
 */
export class FailureCounter {
	/** Oldest window first: they all last the same, so it also ends first. */
	private readonly windows = new Map<string, Window>();
	private readonly pending = new Map<string, number>();

	constructor(private readonly limits: Limits) {}

	/**
	 * Seconds until the key is below its limit again, or 0 when it is now. A
	 * pending attempt may still fail, so it takes up a place like a failure.
	 */
	retryAfter(key: string): number {
		const { limit } = this.limits;
		const window = this.openWindow(key);
		if (window && window.failures >= limit) {
			return Math.ceil((window.resetsAt - Date.now()) / 1000);
		}

		const taken = (window?.failures ?? 0) + (this.pending.get(key) ?? 0);
		return taken >= limit ? PENDING_RETRY_AFTER : 0;
	}

	start(key: string): void {
		this.pending.set(key, (this.pending.get(key) ?? 0) + 1);
	}

	finish(key: string): void {
		const left = (this.pending.get(key) ?? 0) - 1;
		if (left > 0) this.pending.set(key, left);
		else this.pending.delete(key);
	}

	add(key: string): void {
		const window = this.openWindow(key);
		if (window) {
			window.failures += 1;
			return;
		}

		// Deleted first, so that the new window goes to the end of the map.
		this.windows.delete(key);
		this.windows.set(key, {
			failures: 1,
			resetsAt: Date.now() + this.limits.windowMs,
		});
		this.dropOldest();
	}

	clear(key: string): void {
		this.windows.delete(key);
	}

	clearAll(): void {
		this.windows.clear();
		this.pending.clear();
	}

	private openWindow(key: string): Window | undefined {
		const window = this.windows.get(key);
		return window && window.resetsAt > Date.now() ? window : undefined;
	}

	/** Drops the windows that ended, and the oldest ones past `maxKeys`. */
	private dropOldest(): void {
		const now = Date.now();
		for (const [key, { resetsAt }] of this.windows) {
			if (resetsAt > now && this.windows.size <= this.limits.maxKeys) return;
			this.windows.delete(key);
		}
	}
}
