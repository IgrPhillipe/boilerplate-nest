import { PrismaPg } from "@prisma/adapter-pg";

/**
 * The driver adapter of a database URL. The adapter ignores the `?schema=` the
 * Prisma CLI migrates, so it is passed on here.
 */
export const createPrismaAdapter = (url: string) =>
	new PrismaPg(
		{ connectionString: url },
		{ schema: new URL(url).searchParams.get("schema") ?? undefined },
	);
