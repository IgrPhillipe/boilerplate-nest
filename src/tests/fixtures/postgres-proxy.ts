import {
	type AddressInfo,
	connect,
	createServer,
	type Server,
	type Socket,
} from "node:net";

/**
 * A TCP proxy in front of the test database, so that a test can take the
 * database away from a running app without touching the container.
 */
export const startPostgresProxy = async (databaseUrl: string) => {
	const target = new URL(databaseUrl);
	const sockets = new Set<Socket>();
	let isHanging = false;
	let accepted = 0;
	let open = 0;

	const server: Server = createServer((client) => {
		accepted += 1;
		open += 1;
		client.on("close", () => {
			open -= 1;
		});
		const upstream = connect(Number(target.port), target.hostname);
		for (const [from, to] of [
			[client, upstream],
			[upstream, client],
		]) {
			sockets.add(from);
			from.on("data", (chunk) => {
				if (!isHanging) to.write(chunk);
			});
			from.on("error", () => to.destroy());
			from.on("close", () => {
				sockets.delete(from);
				to.destroy();
			});
		}
	});
	await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));

	const url = new URL(databaseUrl);
	url.hostname = "127.0.0.1";
	url.port = String((server.address() as AddressInfo).port);

	return {
		url: url.toString(),
		/** Keeps every connection open and stops passing data on. */
		hang: () => {
			isHanging = true;
		},
		/**
		 * Passes data on again. What was sent meanwhile stays lost, so a query or a
		 * connection that was waiting for an answer never gets it.
		 */
		resume: () => {
			isHanging = false;
		},
		/** How many connections were ever accepted, and how many are open now. */
		connections: () => ({ accepted, open }),
		/** Closes every connection and refuses new ones. */
		stop: async () => {
			if (!server.listening) return;
			const closed = new Promise((done) => server.close(done));
			for (const socket of sockets) socket.destroy();
			await closed;
		},
	};
};
