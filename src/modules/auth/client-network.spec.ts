import { describe, expect, test } from "vitest";

import { networkOf } from "./client-network";

describe("networkOf", () => {
	test.each([
		["2001:db8:0:1::1", "2001:db8:0:1::/64"],
		["2001:db8:0:1:ffff:ffff:ffff:ffff", "2001:db8:0:1::/64"],
		["2001:0DB8:0000:0001::2", "2001:db8:0:1::/64"],
		["2001:db8:0:2::1", "2001:db8:0:2::/64"],
		["[2001:db8:0:1::1]:50000", "2001:db8:0:1::/64"],
		["[2001:db8:0:1::1]", "2001:db8:0:1::/64"],
		["fe80::1%eth0", "fe80:0:0:0::/64"],
		["::1", "0:0:0:0::/64"],
	])("returns the /64 when the address is IPv6 (%s)", (address, network) => {
		expect(networkOf(address)).toBe(network);
	});

	test.each([
		"::ffff:203.0.113.1",
		"::FFFF:cb00:7101",
		"0:0:0:0:0:ffff:cb00:7101",
		"203.0.113.1:50000",
	])("returns the IPv4 address alone when it is sent as %s", (address) => {
		expect(networkOf(address)).toBe("203.0.113.1");
	});

	test.each(["203.0.113.1", "unknown", ""])(
		"returns the address unchanged when it isn't IPv6 (%j)",
		(address) => {
			expect(networkOf(address)).toBe(address);
		},
	);
});
