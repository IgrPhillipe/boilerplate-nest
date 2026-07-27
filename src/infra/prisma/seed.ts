import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import "dotenv/config";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

async function main() {
	const email = process.env.ADMIN_EMAIL!;
	const rawPassword = process.env.ADMIN_PASSWORD!;
	const password = await hash(rawPassword);

	await prisma.user.upsert({
		where: { email },
		update: {},
		create: { name: "Admin", email, password },
	});

	console.log(`Seed completed: ${email} / ${rawPassword}`);
}

main()
	.catch(console.error)
	.finally(() => prisma.$disconnect());
