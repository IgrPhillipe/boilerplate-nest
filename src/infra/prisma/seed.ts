import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import "dotenv/config";

import { validateEnv } from "../../config";
import { PrismaClient } from "./generated/client";

const { DATABASE_URL } = validateEnv(process.env);

const adapter = new PrismaPg({ connectionString: DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const main = async () => {
	const email = process.env.ADMIN_EMAIL!;
	const rawPassword = process.env.ADMIN_PASSWORD!;
	const password = await hash(rawPassword);

	await prisma.user.upsert({
		where: { email },
		update: { role: "ADMIN" },
		create: { name: "Admin", email, password, role: "ADMIN" },
	});

	console.log(`Seed completed: ${email} / ${rawPassword}`);
};

main()
	.catch((error: unknown) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
