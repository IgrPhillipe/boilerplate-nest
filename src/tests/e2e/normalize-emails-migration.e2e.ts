import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { Client } from "pg";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "vitest";

import { normalizeEmail } from "@/common/utils";
import { databaseUrlFrom } from "@/config";

const MIGRATIONS = "src/infra/prisma/migrations";
const MIGRATION = "20261222120000_normalize_user_emails";

type Row = { id: string; email: string; deleted?: boolean };

/** Runs in a schema of its own, stopped right before the migration. */
describe("The migration that normalizes emails", () => {
	const db = new Client({ connectionString: databaseUrlFrom(process.env) });

	/** Sends the whole file as one query, as Prisma does. */
	const apply = (migration: string) =>
		db.query(
			readFileSync(join(MIGRATIONS, migration, "migration.sql"), "utf8"),
		);

	const insert = async (rows: Row[]) => {
		for (const { id, email, deleted = false } of rows) {
			await db.query(
				`INSERT INTO "User" ("id", "email", "password", "updatedAt", "deletedAt")
				VALUES ($1, $2, 'hash', now(), CASE WHEN $3 THEN now() END)`,
				[id, email, deleted],
			);
		}
	};

	const emails = async () => {
		const { rows } = await db.query<{ id: string; email: string }>(
			`SELECT "id", "email" FROM "User" ORDER BY "id"`,
		);
		return rows.map(({ id, email }) => [id, email]);
	};

	beforeAll(() => db.connect());
	beforeEach(async () => {
		await db.query(`
			DROP SCHEMA IF EXISTS email_migration CASCADE;
			CREATE SCHEMA email_migration;
			SET search_path TO email_migration`);
		const earlier = readdirSync(MIGRATIONS, { withFileTypes: true })
			.filter((entry) => entry.isDirectory() && entry.name < MIGRATION)
			.map((entry) => entry.name)
			.sort();
		for (const migration of earlier) await apply(migration);
	});
	afterAll(async () => {
		await db.query("DROP SCHEMA IF EXISTS email_migration CASCADE");
		await db.end();
	});

	test("fails with the number of accounts and changes no row when active accounts share an email", async () => {
		await insert([
			{ id: "1", email: "Ana@example.com" },
			{ id: "2", email: " ana@example.com" },
			{ id: "3", email: "ana@example.com" },
			{ id: "4", email: "BIA@example.com" },
			{ id: "5", email: "bia@example.com" },
			{ id: "6", email: "Caio@example.com" },
			{ id: "7", email: "ANA@example.com", deleted: true },
		]);
		const before = await emails();

		const error = await apply(MIGRATION).catch((cause: unknown) => cause);

		expect(error).toBeInstanceOf(Error);
		expect(String(error)).toContain("5 active accounts share their email");
		expect(JSON.stringify(error) + String(error)).not.toMatch(
			/ana|bia|caio|@example/i,
		);
		expect(await emails()).toEqual(before);
	});

	test("lets an active and a deleted account share an email", async () => {
		await insert([
			{ id: "1", email: "Ana@example.com" },
			{ id: "2", email: "ana@example.com", deleted: true },
			{ id: "3", email: " ANA@example.com", deleted: true },
		]);

		await apply(MIGRATION);

		expect(await emails()).toEqual([
			["1", "ana@example.com"],
			["2", "ana@example.com"],
			["3", "ana@example.com"],
		]);
	});

	test("normalizes active and deleted accounts exactly as the app does", async () => {
		const rows = [
			"user@example.com",
			"  Spaces@Example.com ",
			"\t\n\v\f\rControl@example.com\r\n",
			"JOSÉ@example.com",
			"İI@example.com",
			"ẞS@example.com",
			"ΟΔΟΣ@example.com",
			"\u212AK@example.com",
			"\u00A0Nbsp@example.com\u3000",
			"\uFEFFBom@example.com",
		].flatMap((email, i) => [
			{ id: `active-${i}`, email },
			{ id: `deleted-${i}`, email, deleted: true },
		]);
		await insert(rows);

		await apply(MIGRATION);

		const expected = rows.map(({ id, email }) => [id, normalizeEmail(email)]);
		expect(new Map((await emails()) as [string, string][])).toEqual(
			new Map(expected as [string, string][]),
		);
	});

	test.each(["User@example.com", " user@example.com", "user@example.com\n"])(
		"makes an empty database refuse %j afterwards",
		async (email) => {
			await apply(MIGRATION);

			await expect(insert([{ id: "1", email }])).rejects.toMatchObject({
				constraint: "User_email_normalized_check",
			});
			await insert([{ id: "1", email: normalizeEmail(email) }]);
		},
	);
});
