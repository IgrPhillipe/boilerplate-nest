import { isIPv6 } from "node:net";

/** `203.0.113.1:50000`, `[2001:db8::1]:50000` or `[2001:db8::1]`, as some proxies write the client. */
const DECORATED = /^(?:\[([^\]]+)\](?::\d+)?|([\d.]+):\d+)$/;

/**
 * What the login limits count a client address as. One IPv6 client usually
 * holds a whole /64 and can use a new address for each request, so an IPv6
 * address counts as its /64. An IPv4-mapped one (`::ffff:203.0.113.1`) counts as
 * its IPv4 address: every mapped address is in the same /64. Brackets are dropped,
 * and so is a port, which changes with each connection. Anything else is returned unchanged.
 */
export const networkOf = (client: string): string => {
	const [, ipv6, ipv4] = DECORATED.exec(client) ?? [];
	const address = ipv6 ?? ipv4 ?? client;
	const [withoutZone = ""] = address.split("%");
	if (!isIPv6(withoutZone)) return address;

	const groups = groupsOf(withoutZone);
	const isMapped =
		groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff;
	if (isMapped) {
		return groups
			.slice(6)
			.flatMap((group) => [group >> 8, group & 0xff])
			.join(".");
	}
	const prefix = groups.slice(0, 4).map((group) => group.toString(16));
	return `${prefix.join(":")}::/64`;
};

/** The eight 16-bit groups of a valid IPv6 address, however it is written. */
const groupsOf = (address: string): number[] => {
	// URL writes the address in one form: hex groups only, with one "::" at most.
	const canonical = new URL(`http://[${address}]`).hostname.slice(1, -1);
	const [head = [], tail = []] = canonical
		.split("::")
		.map((part) =>
			part === "" ? [] : part.split(":").map((group) => parseInt(group, 16)),
		);
	const zeros = Array<number>(8 - head.length - tail.length).fill(0);
	return [...head, ...zeros, ...tail];
};
