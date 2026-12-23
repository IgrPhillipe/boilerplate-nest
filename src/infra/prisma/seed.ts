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

/** Creates the admin user, or gives the ADMIN role to the one with that email. */
const main = async () => {
	await prisma.user.upsert({
		where: { email: env.ADMIN_EMAIL },
		update: { role: "ADMIN" },
		create: {
			name: "Admin",
			email: env.ADMIN_EMAIL,
			password: await hash(env.ADMIN_PASSWORD),
			role: "ADMIN",
		},
	});
	console.log("Seed: the user of ADMIN_EMAIL is an admin");
};

main()
	.catch((error: unknown) => {
		// A Prisma error can quote the query, and the logs must not keep the email.
		console.error(String(error).replaceAll(env.ADMIN_EMAIL, "[ADMIN_EMAIL]"));
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
