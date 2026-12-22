import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, test } from "vitest";

const CHECK = "standards/check-standards.mjs";
const PULL = "standards/pull-standards.mjs";
const MIGRATIONS = "standards/migrations/README.md";
const BLOCK = "<!-- standards:start -->\nshared\n<!-- standards:end -->";
const OLD_BLOCK = BLOCK.replace("shared", "older");
const SHARED = {
	"common.txt": "common\n",
	"docs/guide.txt": "guide\n",
	"agents.md": BLOCK,
};

// A git hook exports GIT_DIR and friends, which would point git at this repository.
const env = {
	...Object.fromEntries(
		Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
	),
	GIT_CONFIG_GLOBAL: devNull,
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "Fixture",
	GIT_AUTHOR_EMAIL: "fixture@example.com",
	GIT_COMMITTER_NAME: "Fixture",
	GIT_COMMITTER_EMAIL: "fixture@example.com",
};

const packageJson = (standards: object) =>
	JSON.stringify({
		standards: { stack: "next", migration: "0000", base: "abc", ...standards },
	});

const folders: string[] = [];

afterEach(() => {
	folders
		.splice(0)
		.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true }));
});

/** A git repository in a temporary folder, with these files committed. */
const createRepository = (files: Record<string, string>) => {
	const root = fs.mkdtempSync(join(tmpdir(), "standards-"));
	folders.push(root);
	const path = (file: string) => join(root, file);
	const read = (file: string) => fs.readFileSync(path(file), "utf8");
	const write = (file: string, text: string) => {
		fs.mkdirSync(dirname(path(file)), { recursive: true });
		fs.writeFileSync(path(file), text);
	};
	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
	const commit = () => {
		git("add", "--all");
		git("commit", "--quiet", "--allow-empty", "--message", "change");
	};
	/** Every file with its content, to tell that nothing changed. */
	const snapshot = () =>
		fs
			.globSync("**", { cwd: root })
			.sort()
			.map((file) => [file, fs.statSync(path(file)).isFile() && read(file)]);
	const run = (script: string, ...args: string[]) => {
		const result = spawnSync(process.execPath, [path(script), ...args], {
			encoding: "utf8",
			env,
		});
		return { status: result.status, output: result.stdout + result.stderr };
	};
	git("init", "--quiet");
	Object.entries(files).forEach(([file, text]) => write(file, text));
	commit();
	return { root, path, read, write, git, commit, snapshot, run };
};

type Repository = ReturnType<typeof createRepository>;

/** The next boilerplate: the two scripts and its shared files, hashed by --update. */
const createBoilerplate = () => {
	const files = [...Object.keys(SHARED), CHECK, MIGRATIONS].map((path) => ({
		path,
		stacks: ["next"],
		block: path === "agents.md",
	}));
	const boilerplate = createRepository({
		...SHARED,
		[CHECK]: fs.readFileSync(CHECK, "utf8"),
		[PULL]: fs.readFileSync(PULL, "utf8"),
		[MIGRATIONS]: "# Migrations\n",
		"standards/manifest.json": JSON.stringify({
			repositories: { next: "example/boilerplate-next" },
			files,
		}),
		"package.json": packageJson({ base: null }),
	});
	boilerplate.run(CHECK, "--update");
	boilerplate.commit();
	return boilerplate;
};

const createApp = (
	files: Record<string, string> = {},
	exclude: string[] = [],
) => createRepository({ "package.json": packageJson({ exclude }), ...files });

describe("check-standards", () => {
	test.each([
		["fails on a changed shared file", [], 1],
		["passes over a changed file in standards.exclude", ["common.txt"], 0],
	])("%s", (_case, exclude, status) => {
		const app = createApp({}, exclude);
		createBoilerplate().run(PULL, app.root);
		app.write("common.txt", "edited\n");

		const result = app.run(CHECK);

		expect(result.status).toBe(status);
		expect(result.output).toContain("common.txt");
	});
});

describe("standards:pull", { timeout: 30_000 }, () => {
	test("leaves an excluded file alone and lists the files it replaced", () => {
		const app = createApp(
			{ "common.txt": "mine\n", "docs/guide.txt": "mine\n" },
			["docs/guide.txt"],
		);

		const result = createBoilerplate().run(PULL, app.root);

		expect(app.read("docs/guide.txt")).toBe("mine\n");
		expect(app.read("common.txt")).toBe("common\n");
		expect(result.output).toMatch(/REPLACED[^\n]*\n {2}common\.txt\n/);
	});

	test.each([
		[`Before.\n\n${OLD_BLOCK}\n\nAfter.\n`, `Before.\n\n${BLOCK}\n\nAfter.\n`],
		["Mine.\n", `Mine.\n\n${BLOCK}\n`],
	])("keeps the app's own text around the shared block of %j", (text, kept) => {
		const app = createApp({ "agents.md": text });

		createBoilerplate().run(PULL, app.root);

		expect(app.read("agents.md")).toBe(kept);
	});

	type Setup = (app: Repository, outside: Repository) => void;

	const leave =
		(file: string, text: string): Setup =>
		(app) =>
			app.write(file, text);
	const hide =
		(flag: string): Setup =>
		(app) => {
			app.write("common.txt", "older\n");
			app.commit();
			app.git("update-index", flag, "common.txt");
			app.write("common.txt", "mine\n");
		};
	const ignore: Setup = (app) => {
		app.write(".git/info/exclude", "common.txt\n");
		app.write("common.txt", "mine\n");
	};
	const link =
		(from: string, to: string): Setup =>
		(app, outside) => {
			fs.symlinkSync(outside.path(to), app.path(from));
			app.commit();
		};
	const edit: Setup = (app) =>
		app.write("package.json", `${app.read("package.json")}\n`);
	const HIDDEN = "common.txt isn't committed";

	test.each<[string, Setup, string]>([
		["an uncommitted change", edit, "uncommitted changes"],
		["an edit hidden by skip-worktree", hide("--skip-worktree"), HIDDEN],
		["an edit hidden by assume-unchanged", hide("--assume-unchanged"), HIDDEN],
		["an untracked file in the way", leave("common.txt", "mine\n"), HIDDEN],
		["an ignored file in the way", ignore, HIDDEN],
		["a linked file", link("common.txt", "common.txt"), "symbolic link"],
		["a linked folder", link("docs", "."), "docs is a symbolic link"],
	])("refuses %s and changes nothing", (_case, setup, message) => {
		const boilerplate = createBoilerplate();
		const outside = createRepository({ "common.txt": "outside\n" });
		const app = createApp();
		setup(app, outside);
		const before = [app.snapshot(), outside.snapshot()];

		const result = boilerplate.run(PULL, app.root);

		expect(result.status).toBe(1);
		expect(result.output).toContain(message);
		expect([app.snapshot(), outside.snapshot()]).toEqual(before);
	});
});
