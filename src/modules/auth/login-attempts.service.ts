import { createHash } from "node:crypto";

import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { DomainException, ErrorCode } from "@/common/errors";
import { normalizeEmail } from "@/common/utils";
import type { Env } from "@/config";

import { networkOf } from "./client-network";
import { FailureCounter } from "./failure-counter";

/** Wrong passwords allowed per email and client address within the window. */
export const LOGIN_FAILURE_LIMIT = 10;
export const LOGIN_FAILURE_WINDOW_MS = 15 * 60_000;

/** Emails, and addresses, whose failures are kept at once: tens of megabytes at most. */
const MAX_KEYS = 100_000;

type Attempt = {
	email: string;
	/** `req.ip`, which is undefined once the client has disconnected. */
	address: string | undefined;
};

/**
 * Limits wrong passwords twice. Per email and client address, so guessing one
 * account's password stops after LOGIN_FAILURE_LIMIT tries. Per address over
 * every email (LOGIN_FAILURE_LIMIT_PER_IP), so one client can't try many
 * accounts or make the API hash passwords without end. An IPv6 address counts
 * as its /64 in both (see networkOf).
 *
 * Any route that checks a password can use it: import LoginAttemptsModule.
 */
@Injectable()
export class LoginAttempts {
	private readonly perEmail: FailureCounter;
	private readonly perAddress: FailureCounter;

	constructor(config: ConfigService<Env, true>) {
		const window = { windowMs: LOGIN_FAILURE_WINDOW_MS, maxKeys: MAX_KEYS };
		this.perEmail = new FailureCounter({
			...window,
			limit: LOGIN_FAILURE_LIMIT,
		});
		this.perAddress = new FailureCounter({
			...window,
			limit: config.get("LOGIN_FAILURE_LIMIT_PER_IP", { infer: true }),
		});
	}

	/**
	 * Runs `verify`, which returns null when the password is wrong, and returns
	 * its result. Past either limit it throws a 429 instead, so the right
	 * password is refused too. An error thrown by `verify` counts as nothing.
	 *
	 * A success clears the count of its email and address, but not the address's:
	 * one working account would otherwise lift the limit.
	 */
	async run<T>(
		{ email, address = "unknown" }: Attempt,
		verify: () => Promise<T | null>,
	): Promise<T | null> {
		const network = networkOf(address);
		const account = `${digest(normalizeEmail(email))}|${network}`;

		const retryAfter = Math.max(
			this.perEmail.retryAfter(account),
			this.perAddress.retryAfter(network),
		);
		if (retryAfter > 0) throw tooManyAttempts(retryAfter);

		// In the same tick as the check above: attempts still being verified take
		// up places, or requests sent together would all pass.
		this.perEmail.start(account);
		this.perAddress.start(network);
		try {
			const result = await verify();
			if (result === null) {
				this.perEmail.add(account);
				this.perAddress.add(network);
			} else {
				this.perEmail.clear(account);
			}
			return result;
		} finally {
			this.perEmail.finish(account);
			this.perAddress.finish(network);
		}
	}

	/** Forgets every count. */
	clear(): void {
		this.perEmail.clearAll();
		this.perAddress.clearAll();
	}
}

/** A key of fixed size: an email in a login body can be as long as the body. */
const digest = (email: string) =>
	createHash("sha256").update(email).digest("base64");

const tooManyAttempts = (retryAfterSeconds: number) =>
	new DomainException({
		status: HttpStatus.TOO_MANY_REQUESTS,
		code: ErrorCode.TOO_MANY_REQUESTS,
		message: "Too many failed attempts. Try again later.",
		details: { retryAfterSeconds },
		headers: { "Retry-After": String(retryAfterSeconds) },
	});
