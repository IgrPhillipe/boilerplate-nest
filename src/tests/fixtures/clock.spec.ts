import { describe, expect, test, vi } from "vitest";

import { NOW, TIME_ZONE } from "@/tests/fixtures/clock";

describe("Clock", () => {
	test("starts at NOW and ticks forward when a spec begins", async () => {
		const start = Date.now();

		await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(start));

		expect(start).toBeGreaterThanOrEqual(NOW.getTime());
		expect(start - NOW.getTime()).toBeLessThan(1_000);
	});

	test("runs in TIME_ZONE when the runner starts", () => {
		const hour = new Date(NOW).getHours();

		expect(process.env.TZ).toBe(TIME_ZONE);
		expect(hour).toBe(9);
	});
});
