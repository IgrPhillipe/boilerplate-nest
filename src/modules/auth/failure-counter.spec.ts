import { beforeEach, describe, expect, test, vi } from "vitest";

import { NOW } from "@/tests/fixtures/clock";

import { FailureCounter } from "./failure-counter";

const LIMIT = 3;
const WINDOW_MS = 60_000;
const MAX_KEYS = 5;

describe("FailureCounter", () => {
	let counter: FailureCounter;

	beforeEach(() => {
		// The shared clock ticks; here each second counts.
		vi.useFakeTimers({ toFake: ["Date"], now: NOW });
		counter = new FailureCounter({
			limit: LIMIT,
			windowMs: WINDOW_MS,
			maxKeys: MAX_KEYS,
		});
	});

	const fail = (times: number, key = "a") => {
		for (let i = 0; i < times; i++) counter.add(key);
	};

	test("blocks a key at the limit, until the window that began at the first failure ends", () => {
		fail(1);
		vi.setSystemTime(NOW.getTime() + 10_000);
		fail(LIMIT - 2);
		const below = counter.retryAfter("a");
		fail(1);

		const atLimit = counter.retryAfter("a");
		vi.setSystemTime(NOW.getTime() + WINDOW_MS);

		expect(below).toBe(0);
		expect(atLimit).toBe(50);
		expect(counter.retryAfter("a")).toBe(0);
	});

	test("starts a new window when a failure comes after the last one ended", () => {
		fail(LIMIT);
		vi.setSystemTime(NOW.getTime() + WINDOW_MS);
		fail(LIMIT - 1);

		expect(counter.retryAfter("a")).toBe(0);
	});

	test("asks to wait a second when pending attempts fill the limit", () => {
		fail(LIMIT - 1);
		counter.start("a");

		const pending = counter.retryAfter("a");
		counter.finish("a");

		expect(pending).toBe(1);
		expect(counter.retryAfter("a")).toBe(0);
	});

	test("keeps pending attempts when the failures are cleared", () => {
		for (let i = 0; i < LIMIT; i++) counter.start("a");

		counter.clear("a");

		expect(counter.retryAfter("a")).toBe(1);
	});

	test("drops the oldest key, and only it, when there are too many", () => {
		fail(LIMIT, "oldest");
		fail(LIMIT, "second");
		for (let i = 2; i < MAX_KEYS; i++) fail(1, `other-${i}`);
		const before = counter.retryAfter("oldest");

		fail(1, "one-too-many");

		expect(before).toBeGreaterThan(0);
		expect(counter.retryAfter("oldest")).toBe(0);
		expect(counter.retryAfter("second")).toBeGreaterThan(0);
	});

	test("drops ended windows first, even the one of a key that fails again", () => {
		fail(1, "renewed");
		fail(1, "ended");
		vi.setSystemTime(NOW.getTime() + WINDOW_MS);
		fail(LIMIT, "renewed");
		for (let i = 1; i < MAX_KEYS; i++) fail(1, `other-${i}`);

		expect(counter.retryAfter("renewed")).toBeGreaterThan(0);
	});
});
