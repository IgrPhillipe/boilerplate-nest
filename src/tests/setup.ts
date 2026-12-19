import "reflect-metadata";
import { afterEach, beforeEach, vi } from "vitest";

import { NOW, TIME_ZONE } from "@/tests/fixtures/clock";

// Both projects run in the same zone; a test never relies on the machine's.
process.env.TZ = TIME_ZONE;

// Every test starts at the same instant and the clock then ticks forward, so
// code that measures elapsed time still works. Only `Date` is faked: timers,
// the database driver and Vitest's own timeouts keep running for real.
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"], now: NOW, shouldAdvanceTime: true });
});

afterEach(() => {
	vi.useRealTimers();
});
