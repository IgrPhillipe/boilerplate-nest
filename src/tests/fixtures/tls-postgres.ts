import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { type AddressInfo, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TLSSocket } from "node:tls";

/** The first message of a client that wants SSL, and of one that wants GSS. */
const SSL_REQUEST = 80877103;
const GSS_REQUEST = 80877104;

/** A CA of its own, so no machine trusts it, and a server certificate for `localhost`. */
const createCertificates = () => {
	const dir = mkdtempSync(join(tmpdir(), "tls-postgres-"));
	const openssl = (args: string) =>
		execFileSync("openssl", args.split(" "), { cwd: dir, stdio: "ignore" });

	openssl(
		"req -x509 -newkey rsa:2048 -nodes -days 2 -keyout ca.key -out ca.crt -subj /CN=test-ca",
	);
	openssl(
		"req -newkey rsa:2048 -nodes -keyout server.key -out server.csr -subj /CN=localhost",
	);
	writeFileSync(
		join(dir, "extensions"),
		"subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n",
	);
	openssl(
		"x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 2 -extfile extensions -out server.crt",
	);

	return {
		ca: join(dir, "ca.crt"),
		key: readFileSync(join(dir, "server.key")),
		cert: readFileSync(join(dir, "server.crt")),
		remove: () => rmSync(dir, { recursive: true, force: true }),
	};
};

/**
 * Stands where Postgres would, up to the first message of the client, and tells
 * how it arrived: inside TLS, which means the client accepted the certificate,
 * or in plain text.
 */
export const startTlsPostgres = async () => {
	const certificates = createCertificates();
	const received: ("tls" | "plain")[] = [];

	/** Answers the SSL request and takes the handshake from there. */
	const upgrade = (socket: Socket) => {
		socket.write("S");
		const secure = new TLSSocket(socket, {
			isServer: true,
			key: certificates.key,
			cert: certificates.cert,
		});
		secure.on("error", () => undefined);
		secure.once("data", () => {
			received.push("tls");
			secure.destroy();
		});
	};

	const handle = (socket: Socket) => {
		const onData = (data: Buffer) => {
			const code = data.length === 8 ? data.readInt32BE(4) : 0;
			if (code === GSS_REQUEST) {
				socket.write("N");
				return;
			}

			socket.off("data", onData);
			if (code === SSL_REQUEST) {
				upgrade(socket);
				return;
			}
			received.push("plain");
			socket.destroy();
		};

		// A client that rejects the certificate drops the connection.
		socket.on("error", () => undefined);
		socket.on("data", onData);
	};

	const server = createServer(handle);
	await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
	const { port } = server.address() as AddressInfo;

	return {
		ca: certificates.ca,
		/** The host must be `localhost`, the name in the certificate. */
		url: (host = "localhost") => `postgresql://app:secret@${host}:${port}/app`,
		/** What arrived since the last call. */
		take: () => [...new Set(received.splice(0))],
		close: async () => {
			await new Promise((closed) => server.close(closed));
			certificates.remove();
		},
	};
};
