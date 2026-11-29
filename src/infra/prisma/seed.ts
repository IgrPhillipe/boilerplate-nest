import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";

import { validateEnv } from "../../config";
import { PrismaClient } from "./generated/client";

const { DATABASE_URL } = validateEnv(process.env);

const adapter = new PrismaPg({ connectionString: DATABASE_URL });
const prisma = new PrismaClient({ adapter });

/** Creates the admin user, or promotes it if an active user has that email. */
const main = async () => {
	const email = process.env.ADMIN_EMAIL!;
	const rawPassword = process.env.ADMIN_PASSWORD!;
	const existing = await prisma.user.findFirst({
		where: { email, deletedAt: null },
	});

	if (existing) {
		await prisma.user.update({
			where: { id: existing.id },
			data: { role: "ADMIN" },
		});
	} else {
		await prisma.user.create({
			data: {
				name: "Admin",
				email,
				password: await hash(rawPassword),
				role: "ADMIN",
			},
		});
	}

	console.log(`Seed completed: ${email} / ${rawPassword}`);
};

main()
	.catch((error: unknown) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
