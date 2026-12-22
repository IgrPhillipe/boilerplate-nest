import { hash } from "@node-rs/argon2";
import "dotenv/config";

import { normalizeEmail } from "@/common/utils";
import { validateSeedEnv } from "@/config";

import { createPrismaAdapter } from "./adapter";
import { PrismaClient } from "./generated/client";

const env = validateSeedEnv({
	...process.env,
	// Here and not in config.ts: the Docker image runs that file on its own.
	ADMIN_EMAIL: normalizeEmail(process.env.ADMIN_EMAIL ?? ""),
});
const prisma = new PrismaClient({
	adapter: createPrismaAdapter(env.DATABASE_URL),
});

/** Creates the admin user, or promotes and re-activates it if the email exists. */
const main = async () => {
	const email = env.ADMIN_EMAIL;
	const existing = await prisma.user.findFirst({
		where: { email, deletedAt: null },
	});

	if (existing) {
		await prisma.user.update({
			where: { id: existing.id },
			data: { role: "ADMIN" },
		});
		console.log(
			"Seed: the admin already exists, made sure it has the ADMIN role",
		);
		return;
	}

	await prisma.user.create({
		data: {
			name: "Admin",
			email,
			password: await hash(env.ADMIN_PASSWORD),
			role: "ADMIN",
		},
	});
	console.log("Seed: created the admin from ADMIN_EMAIL and ADMIN_PASSWORD");
};

main()
	.catch((error: unknown) => {
		// A Prisma error can quote the query, and the logs must not keep the email.
		console.error(String(error).replaceAll(env.ADMIN_EMAIL, "[ADMIN_EMAIL]"));
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
