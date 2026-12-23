import { createHash } from "node:crypto";

import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

import { DomainException, ErrorCode } from "@/common/errors";
import { normalizeEmail } from "@/common/utils";
import type { Env } from "@/config";

const LIMIT_PER_EMAIL = 10;
const WINDOW_MS = 15 * 60_000;
/** Past it the oldest window is dropped, so memory is bounded. */
const MAX_WINDOWS = 100_000;

type Window = { attempts: number; resetsAt: number };

/**
 * Limits failed logins per email and client address, and per address over every
 * email. The counts are in the memory of this instance.
 */
@Injectable()
export class LoginAttempts {
	/** Oldest first: they all last the same, so the first is also the next to end. */
	private readonly windows = new Map<string, Window>();
	private readonly limitPerAddress: number;

	constructor(config: ConfigService<Env, true>) {
		this.limitPerAddress = config.get("LOGIN_FAILURE_LIMIT_PER_IP", {
			infer: true,
		});
	}

	/**
	 * Runs `verify`, which returns null when the password is wrong, or throws a
	 * 429 past a limit. An attempt counts before the check, so guesses sent
	 * together don't all pass, and is given back unless the password is wrong.
	 */
	async run<T>(
		{ email, address = "unknown" }: { email: string; address?: string },
		verify: () => Promise<T | null>,
	): Promise<T | null> {
		// Hashed, since an email in a login body can be as long as the body.
		const emailHash = createHash("sha256")
			.update(normalizeEmail(email))
			.digest("base64");
		const perAddress = this.openWindow(address, this.limitPerAddress);
		const perEmail = this.openWindow(
			`${address} ${emailHash}`,
			LIMIT_PER_EMAIL,
		);

		perAddress.attempts += 1;
		perEmail.attempts += 1;
		let wrongPassword = false;
		try {
			const result = await verify();
			wrongPassword = result === null;
			return result;
		} finally {
			if (!wrongPassword) {
				perAddress.attempts -= 1;
				perEmail.attempts -= 1;
			}
		}
	}

	/** The current window of a key, or a 429 when it is full. */
	private openWindow(key: string, limit: number): Window {
		const now = Date.now();
		for (const [oldest, { resetsAt }] of this.windows) {
			if (resetsAt > now && this.windows.size < MAX_WINDOWS) break;
			this.windows.delete(oldest);
		}

		const window = this.windows.get(key) ?? {
			attempts: 0,
			resetsAt: now + WINDOW_MS,
		};
		if (window.attempts >= limit) {
			const seconds = Math.ceil((window.resetsAt - now) / 1000);
			throw new DomainException({
				status: HttpStatus.TOO_MANY_REQUESTS,
				code: ErrorCode.TOO_MANY_REQUESTS,
				message: "Too many failed attempts. Try again later.",
				details: { retryAfterSeconds: seconds },
				headers: { "Retry-After": String(seconds) },
			});
		}
		this.windows.set(key, window);
		return window;
	}
}
