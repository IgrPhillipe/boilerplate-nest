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
	...(url && { datasource: { url } }),
});
