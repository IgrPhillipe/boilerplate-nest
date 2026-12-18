import { NOW } from "@tests/fixtures/clock";
import "reflect-metadata";
import { afterEach, beforeEach, vi } from "vitest";

// Every test starts at the same instant. Only `Date` is faked, so timers,
// the database driver and Vitest's own timeouts keep running for real.
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
	vi.useRealTimers();
});
