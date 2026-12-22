import "dotenv/config";
import { defineConfig } from "prisma/config";

import { databaseUrlFrom } from "./src/config/config";

// DATABASE_URL or DB_*; undefined without them, which is enough for `prisma generate`.
const url = databaseUrlFrom(process.env);

export default defineConfig({
	schema: "src/infra/prisma/schema.prisma",
	migrations: {
		path: "src/infra/prisma/migrations",
	},
	// The shadow database is what `pnpm db:drift` applies the migrations to.
	// Prisma wipes it, so it is never one that holds data.
	...(url && {
		datasource: {
			url,
			shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL || undefined,
		},
	}),
});
