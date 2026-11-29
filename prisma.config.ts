import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
	schema: "src/infra/prisma/schema.prisma",
	migrations: {
		path: "src/infra/prisma/migrations",
	},
	datasource: {
		url: `postgresql://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:${process.env.DB_PORT}/${process.env.DB_NAME}?schema=public`,
	},
});
