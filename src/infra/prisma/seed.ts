import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";

import { validateSeedEnv } from "../../config";
import { PrismaClient } from "./generated/client";

const env = validateSeedEnv(process.env);
const prisma = new PrismaClient({
	adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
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
		console.log(`Seed: ${email} already exists, made sure it is an admin`);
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
	console.log(`Seed: created admin ${email} (password from ADMIN_PASSWORD)`);
};

main()
	.catch((error: unknown) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
