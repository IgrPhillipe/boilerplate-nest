import "dotenv/config";
import { defineConfig } from "prisma/config";

import { databaseUrlFrom } from "./src/config/config";

// DATABASE_URL or DB_*; undefined without them, which is enough for `prisma generate`.
// The arguments tell Studio apart, which reads SSL its own way.
const url = databaseUrlFrom(process.env, process.argv.slice(2));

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
