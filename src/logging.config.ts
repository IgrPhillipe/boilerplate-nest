export function getPinoTransport() {
	const transport = process.env.LOG_TRANSPORT ?? "stdout";
	if (transport === "pretty") return { target: "pino-pretty" };
	if (transport === "loki")
		return {
			target: "pino-loki",
			options: {
				host: process.env.LOKI_HOST ?? "http://loki:3100",
				batching: false,
			},
		};
	return undefined;
}
