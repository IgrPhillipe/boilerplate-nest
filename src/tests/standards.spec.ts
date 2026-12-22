// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { devNull, tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, test } from "vitest";

const SCRIPT = "standards/check-standards.mjs";
const MIGRATION = "standards/migrations/0001-first.md";
const ALL = ["nest", "next", "vite"];
const BLOCK = "<!-- standards:start -->\nshared\n<!-- standards:end -->";
const VALID_MIGRATION =
	"---\ntitle: More\nstacks: [nest, next, vite]\nbreaking: false\n---\n";

/** The shared files of the small project, with their stacks and content. */
const FILES = [
	{ path: SCRIPT, stacks: ALL },
	{
		path: "standards/migrations/README.md",
		stacks: ALL,
		text: "# Migrations\n",
	},
	{
		path: MIGRATION,
		stacks: ALL,
		text: "---\ntitle: First\nstacks: [nest, next, vite]\nbreaking: false\n---\n",
	},
	{ path: "common.txt", stacks: ALL, text: "common\n" },
	{ path: "agents.md", stacks: ALL, text: BLOCK, block: true },
	{ path: "web.txt", stacks: ["next", "vite"], text: "web\n" },
];

const folders: string[] = [];

afterEach(() => {
	folders
		.splice(0)
		.forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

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
	// Next types require it.
	NODE_ENV: "test" as const,
};

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

/** A project in a temporary folder that matches its manifest. */
const createProject = (standards: Record<string, unknown>) => {
	const root = mkdtempSync(join(tmpdir(), "standards-"));
	folders.push(root);
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	};
	const read = (path: string) => readFileSync(join(root, path), "utf8");

	mkdirSync(join(root, "standards"));
	// The test runners start at the repository root.
	copyFileSync(SCRIPT, join(root, SCRIPT));
	const files = FILES.map(({ path, stacks, text, block }) => {
		if (text !== undefined) write(path, text);
		return { path, stacks, block, sha256: hash(read(path)) };
	});
	const repositories = Object.fromEntries(
		ALL.map((stack) => [stack, `example/boilerplate-${stack}`]),
	);
	write("standards/manifest.json", JSON.stringify({ repositories, files }));
	write(
		"package.json",
		JSON.stringify({
			standards: { migration: "0001", base: "abc123", ...standards },
		}),
	);

	const run = (...args: string[]) => {
		const result = spawnSync(process.execPath, [join(root, SCRIPT), ...args], {
			encoding: "utf8",
			env,
		});
		return { status: result.status, output: result.stdout + result.stderr };
	};
	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
	const hashOf = (path: string) => {
		const manifest = JSON.parse(read("standards/manifest.json")) as {
			files: { path: string; sha256: string }[];
		};
		return manifest.files.find((file) => file.path === path)?.sha256;
	};
	const remove = (path: string) => rmSync(join(root, path));
	return { run, git, write, remove, hashOf };
};

/** Commits the project as it is and returns the commit, a base to compare with. */
const commitBase = ({ git }: ReturnType<typeof createProject>) => {
	git("init", "--quiet");
	git("add", ".");
	git("commit", "--quiet", "--message", "base");
	return git("rev-parse", "HEAD");
};

describe("check-standards", () => {
	test("passes a boilerplate stack whose shared files match the manifest", () => {
		const project = createProject({ stack: "next" });

		const result = project.run();

		expect(result).toEqual({
			status: 0,
			output: "standards: next, every shared file matches the manifest.\n",
		});
	});

	test("fails when a shared file of the stack differs from the manifest", () => {
		const project = createProject({ stack: "next" });
		project.write("web.txt", "edited\n");

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain("changed: web.txt");
	});

	test("fails when a shared file of the stack is missing", () => {
		const project = createProject({ stack: "next" });
		project.remove("common.txt");

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain("missing: common.txt");
	});

	test("passes text of its own around the shared block", () => {
		const project = createProject({ stack: "next" });
		project.write("agents.md", `# Own title\n\n${BLOCK}\n\nOwn rules.\n`);

		const result = project.run();

		expect(result.status).toBe(0);
	});

	test("fails when the shared block of a file changes", () => {
		const project = createProject({ stack: "next" });
		project.write("agents.md", `own\n${BLOCK.replace("shared", "edited")}\n`);

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain("changed: agents.md");
	});

	test.each([
		["0002-more.md", VALID_MIGRATION, "not in the manifest"],
		["0003-more.md", VALID_MIGRATION, "migration 0003 should be 0002"],
		["0002-more.md", "# More\n", "the frontmatter needs"],
	])("fails on the migration %s with %j", (name, text, message) => {
		const project = createProject({ stack: "next" });
		project.write(`standards/migrations/${name}`, text);

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain(message);
	});

	test("fails a boilerplate that isn't at the newest migration", () => {
		const project = createProject({
			stack: "next",
			base: null,
			migration: "0000",
		});

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain('must be the newest migration, "0001"');
	});

	test("refuses a change to a merged migration", () => {
		const project = createProject({ stack: "next" });
		const base = commitBase(project);
		project.write(MIGRATION, VALID_MIGRATION);
		project.run("--update");

		const result = project.run("--require-migration", base);

		expect(result.status).toBe(1);
		expect(result.output).toContain("Merged migrations changed");
	});

	test("fails when a file still checked differs in a project with an exclusion", () => {
		const project = createProject({ stack: "next", exclude: ["web.txt"] });
		project.write("common.txt", "edited\n");

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain("changed: common.txt");
	});

	test("fails when a file still checked differs in a project with another stack", () => {
		const project = createProject({ stack: "expo" });
		project.write("common.txt", "edited\n");

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain("changed: common.txt");
	});

	test("skips and lists the excluded files, edited or deleted", () => {
		const project = createProject({
			stack: "next",
			exclude: ["common.txt", "web.txt"],
		});
		project.write("common.txt", "edited\n");
		project.remove("web.txt");

		const result = project.run();

		expect(result.status).toBe(0);
		expect(result.output).toContain("  common.txt\n  web.txt\n");
		expect(result.output).toContain("every checked file matches");
	});

	test("leaves the hashes of excluded files alone on --update", () => {
		const project = createProject({
			stack: "next",
			exclude: ["common.txt", "web.txt"],
		});
		project.write("common.txt", "edited\n");
		project.remove("web.txt");

		const result = project.run("--update");

		expect(result.status).toBe(0);
		expect(project.hashOf("common.txt")).toBe(hash("common\n"));
		expect(project.hashOf("web.txt")).toBe(hash("web\n"));
	});

	test.each([
		["missing.txt", "not in the manifest: missing.txt"],
		["web.txt", "not checked for nest anyway: web.txt"],
		[SCRIPT, `can't be excluded: ${SCRIPT}`],
		[MIGRATION, `can't be excluded: ${MIGRATION}`],
	])("refuses to exclude %s", (path, message) => {
		const project = createProject({ stack: "nest", exclude: [path] });

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain(message);
	});

	test("refuses a path excluded twice", () => {
		const project = createProject({
			stack: "nest",
			exclude: ["common.txt", "common.txt"],
		});

		const result = project.run();

		expect(result.status).toBe(1);
		expect(result.output).toContain("listed twice: common.txt");
	});

	test.each([["common.txt"], [null], [[1]]])(
		"refuses %j as the list of exclusions",
		(exclude) => {
			const project = createProject({ stack: "nest", exclude });

			const result = project.run();

			expect(result.status).toBe(1);
			expect(result.output).toContain("must be an array of paths");
		},
	);

	test("checks only the files all boilerplates share for another stack", () => {
		const project = createProject({ stack: "expo" });
		project.remove("web.txt");

		const result = project.run();

		expect(result.status).toBe(0);
		expect(result.output).toContain(
			'"expo" has no boilerplate (nest, next, vite do), so only the 5 files they all share apply.',
		);
	});

	test("updates only the files all boilerplates share for another stack", () => {
		const project = createProject({ stack: "expo" });
		project.write("common.txt", "edited\n");
		project.write("web.txt", "edited\n");

		const result = project.run("--update");

		expect(result.status).toBe(0);
		expect(project.hashOf("common.txt")).toBe(hash("edited\n"));
		expect(project.hashOf("web.txt")).toBe(hash("web\n"));
	});

	test("asks another stack for a migration when a shared file changes", () => {
		const project = createProject({ stack: "expo" });
		const base = commitBase(project);
		project.write("common.txt", "edited\n");
		project.run("--update");

		const result = project.run("--require-migration", base);

		expect(result.status).toBe(1);
		expect(result.output).toContain("changed without a migration");
	});

	test.each([[undefined], ["Nest"], [""]])(
		"refuses %j as the stack",
		(stack) => {
			const project = createProject({ stack });

			const result = project.run();

			expect(result.status).toBe(1);
			expect(result.output).toContain('"standards.stack" must be');
		},
	);

	test.each([
		["check", []],
		["--update", ["--update"]],
		["--siblings", ["--siblings"]],
		["--require-migration", ["--require-migration", "HEAD"]],
	])("refuses an exclusion in a boilerplate on %s", (_mode, args) => {
		const project = createProject({
			stack: "next",
			base: null,
			exclude: ["common.txt"],
		});
		commitBase(project);

		const result = project.run(...args);

		expect(result.status).toBe(1);
		expect(result.output).toContain('"standards.exclude" must be empty');
		expect(result.output).toContain('set "standards.base"');
	});

	test.each([
		["check", []],
		["--update", ["--update"]],
		["--siblings", ["--siblings"]],
		["--require-migration", ["--require-migration", "HEAD"]],
	])("refuses another stack in a boilerplate on %s", (_mode, args) => {
		const project = createProject({ stack: "nxt", base: null });
		commitBase(project);

		const result = project.run(...args);

		expect(result.status).toBe(1);
		expect(result.output).toContain(
			'"standards.stack" must be nest, next, vite; got "nxt"',
		);
		expect(result.output).toContain('set "standards.base"');
	});
});

const PULL = "standards/pull-standards.mjs";
const SKILL = ".agents/skills/sync/SKILL.md";
const HOOK = ".husky/pre-push";

/** A temporary folder that can become a git repository. */
const createRepository = () => {
	const root = mkdtempSync(join(tmpdir(), "standards-"));
	folders.push(root);
	const path = (file: string) => join(root, file);
	const write = (file: string, text: string) => {
		mkdirSync(dirname(path(file)), { recursive: true });
		writeFileSync(path(file), text);
	};
	const read = (file: string) => readFileSync(path(file), "utf8");
	const git = (...args: string[]) =>
		execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
	const commit = () => {
		git("add", "--all");
		git("commit", "--quiet", "--allow-empty", "--message", "change");
	};
	/** Every file of the folder with its content, to tell that nothing changed. */
	const snapshot = () =>
		readdirSync(root, { recursive: true, encoding: "utf8" })
			.filter((file) => !file.startsWith(".git/") && file !== ".git")
			.sort()
			.map((file) => [
				file,
				statSync(path(file), { throwIfNoEntry: false })?.isFile()
					? read(file)
					: null,
			]);
	git("init", "--quiet");
	return { root, path, write, read, git, commit, snapshot };
};

type Repository = ReturnType<typeof createRepository>;

/** The next boilerplate: an older commit, then the standard as it is now. */
const createBoilerplate = () => {
	const boilerplate = createRepository();
	const { write, read, path, commit } = boilerplate;
	const files = [
		...FILES,
		{ path: SKILL, stacks: ALL, text: "sync\n" },
		{ path: HOOK, stacks: ALL, text: "pnpm check\n" },
	];
	mkdirSync(path("standards"));
	copyFileSync(SCRIPT, path(SCRIPT));
	copyFileSync(PULL, path(PULL));
	write("common.txt", "older\n");
	write("agents.md", BLOCK.replace("shared", "older"));
	commit();
	for (const file of files) {
		if (file.text !== undefined) write(file.path, file.text);
	}
	write("agents.md", `# Boilerplate\n\n${BLOCK}\n`);
	chmodSync(path(HOOK), 0o755);
	mkdirSync(path(".claude/skills"), { recursive: true });
	symlinkSync("../../.agents/skills/sync", path(".claude/skills/sync"));
	const manifest = {
		repositories: Object.fromEntries(
			ALL.map((stack) => [stack, `example/boilerplate-${stack}`]),
		),
		files: files.map(({ path: file, stacks, block }) => ({
			path: file,
			stacks,
			block,
			sha256: hash(block === true ? BLOCK : read(file)),
		})),
	};
	write("standards/manifest.json", JSON.stringify(manifest));
	write(
		"package.json",
		JSON.stringify({
			standards: { stack: "next", migration: "0001", base: null },
		}),
	);
	commit();
	return boilerplate;
};

const PACKAGE = `{
\t"name": "app",
\t"keywords": ["one", "two"],
\t"scripts": {
\t\t"test": "echo {}"
\t}
}
`;

/** An app with these files committed. */
const createApp = (files: Record<string, string> = {}) => {
	const app = createRepository();
	for (const [file, text] of Object.entries({
		"package.json": PACKAGE,
		...files,
	})) {
		app.write(file, text);
	}
	app.commit();
	return app;
};

const packageWith = (standards: Record<string, unknown>) =>
	JSON.stringify({ standards });

const pull = (
	boilerplate: Repository,
	app: { root: string },
	...args: string[]
) => {
	const result = spawnSync(
		process.execPath,
		[boilerplate.path(PULL), app.root, ...args],
		{ encoding: "utf8", env },
	);
	return { status: result.status, output: result.stdout + result.stderr };
};

const checkApp = (app: Repository) =>
	spawnSync(process.execPath, [app.path(SCRIPT)], { encoding: "utf8", env });

describe("standards:pull", { timeout: 30_000 }, () => {
	test("updates an app at an older migration without advancing it", () => {
		const boilerplate = createBoilerplate();
		const app = createApp({
			"package.json": packageWith({
				stack: "next",
				migration: "0001",
				base: "abc123",
			}),
			"common.txt": "older\n",
			[HOOK]: "pnpm check\n",
		});

		const result = pull(boilerplate, app);

		expect(result.status).toBe(0);
		expect(result.output).not.toContain("REPLACED");
		expect(statSync(app.path(HOOK)).mode & 0o111).not.toBe(0);
		expect(app.read("common.txt")).toBe("common\n");
		expect(app.read("web.txt")).toBe("web\n");
		expect(JSON.parse(app.read("package.json"))).toMatchObject({
			standards: {
				migration: "0001",
				base: boilerplate.git("rev-parse", "HEAD"),
			},
		});
		expect(checkApp(app).status).toBe(0);
	});

	test("sets up an app that has no standards field", () => {
		const boilerplate = createBoilerplate();
		const app = createApp({ "common.txt": "mine\n" });

		const result = pull(boilerplate, app, "--stack", "next");

		expect(result.status).toBe(0);
		expect(result.output).toMatch(/REPLACED[^\n]*\n {2}common\.txt\n/);
		expect(app.read("package.json")).toBe(`{
\t"name": "app",
\t"keywords": ["one", "two"],
\t"scripts": {
\t\t"test": "echo {}",
\t\t"standards": "node standards/check-standards.mjs",
\t\t"standards:update": "node standards/check-standards.mjs --update"
\t},
\t"standards": {
\t\t"stack": "next",
\t\t"migration": "0000",
\t\t"base": "${boilerplate.git("rev-parse", "HEAD")}"
\t}
}
`);
		expect(statSync(app.path(HOOK)).mode & 0o111).not.toBe(0);
		expect(readlinkSync(app.path(".claude/skills/sync"))).toBe(
			"../../.agents/skills/sync",
		);
		expect(checkApp(app).status).toBe(0);
	});

	test("changes nothing on a second run", () => {
		const boilerplate = createBoilerplate();
		const app = createApp();
		pull(boilerplate, app, "--stack", "next");
		app.commit();

		const result = pull(boilerplate, app);

		expect(result).toEqual({
			status: 0,
			output: "standards: nothing to change.\n",
		});
		expect(app.git("status", "--porcelain")).toBe("");
	});

	test.each([
		[`# Mine\n\nBefore.\n\n${BLOCK.replace("shared", "older")}\n\nAfter.\n`],
		[
			`Before.\n\n${BLOCK.replace("shared", "older")}\n\nAfter.\n`.replaceAll(
				"\n",
				"\r\n",
			),
		],
		["# Mine\n\nBefore.\n\nAfter.\n"],
	])("keeps the app's own text around the shared block of %j", (text) => {
		const boilerplate = createBoilerplate();
		const app = createApp({ "agents.md": text });

		const result = pull(boilerplate, app, "--stack", "next");

		expect(result.status).toBe(0);
		expect(app.read("agents.md")).toBe(
			text.includes("older")
				? text.replace("older", "shared")
				: `${text}\n${BLOCK}\n`,
		);
	});

	test("leaves the excluded files alone", () => {
		const boilerplate = createBoilerplate();
		const app = createApp({
			"package.json": packageWith({
				stack: "next",
				base: "abc123",
				exclude: ["common.txt", SKILL],
			}),
			"common.txt": "mine\n",
		});

		const result = pull(boilerplate, app);

		expect(result.status).toBe(0);
		expect(app.read("common.txt")).toBe("mine\n");
		expect(existsSync(app.path(".claude/skills/sync"))).toBe(false);
		expect(checkApp(app).status).toBe(0);
	});

	test("copies only the common files to a stack with no boilerplate", () => {
		const boilerplate = createBoilerplate();
		const app = createApp();

		const result = pull(boilerplate, app, "--stack", "expo");

		expect(result.status).toBe(0);
		expect(existsSync(app.path("common.txt"))).toBe(true);
		expect(existsSync(app.path("web.txt"))).toBe(false);
		expect(checkApp(app).status).toBe(0);
	});

	test("lists a file that differs from what the app's manifest says it took", () => {
		const boilerplate = createBoilerplate();
		const app = createApp({
			"package.json": packageWith({ stack: "next", base: "abc123" }),
			"standards/manifest.json": JSON.stringify({
				files: [{ path: "common.txt", sha256: hash("another\n") }],
			}),
			"common.txt": "older\n",
		});

		const result = pull(boilerplate, app);

		expect(result.status).toBe(0);
		expect(result.output).toMatch(/REPLACED[^\n]*\n {2}common\.txt\n$/);
	});

	test("lists a file dropped from the manifest and keeps it", () => {
		const boilerplate = createBoilerplate();
		const app = createApp({
			"package.json": packageWith({ stack: "next", base: "abc123" }),
			"standards/manifest.json": JSON.stringify({
				files: [{ path: "old.txt", sha256: hash("old\n") }],
			}),
			"old.txt": "old\n",
		});

		const result = pull(boilerplate, app);

		expect(result.status).toBe(0);
		expect(result.output).toMatch(/No longer shared[^\n]*\n {2}old\.txt\n/);
		expect(app.read("old.txt")).toBe("old\n");
	});

	type Setup = (app: Repository, boilerplate: Repository) => void;

	test.each<[string, Setup, string]>([
		[
			"a change that isn't committed",
			(app) => app.write("package.json", `${app.read("package.json")}\n`),
			"uncommitted changes",
		],
		[
			"an untracked file in the way",
			(app) => app.write("common.txt", "mine\n"),
			"common.txt isn't committed",
		],
		[
			"an ignored file in the way",
			(app) => {
				app.write(".gitignore", "common.txt\n");
				app.commit();
				app.write("common.txt", "mine\n");
			},
			"common.txt isn't committed",
		],
		[
			"a file marked skip-worktree, whose edits git doesn't show",
			(app) => {
				app.write("common.txt", "older\n");
				app.commit();
				app.git("update-index", "--skip-worktree", "common.txt");
				app.write("common.txt", "mine\n");
			},
			"common.txt isn't committed",
		],
		[
			"a file marked assume-unchanged, whose edits git doesn't show",
			(app) => {
				app.write("common.txt", "older\n");
				app.commit();
				app.git("update-index", "--assume-unchanged", "common.txt");
				app.write("common.txt", "mine\n");
			},
			"common.txt isn't committed",
		],
		[
			"a boilerplate with uncommitted changes",
			(_app, boilerplate) => boilerplate.write("common.txt", "draft\n"),
			"boilerplate has uncommitted changes",
		],
		[
			"a folder that isn't a git repository",
			(app) => rmSync(app.path(".git"), { recursive: true }),
			"Not the root of a git repository",
		],
		[
			"a boilerplate as the project",
			(app) => {
				app.write("package.json", packageWith({ stack: "vite", base: null }));
				app.commit();
			},
			"marks a boilerplate",
		],
		[
			"a project of another boilerplate's stack",
			(app) => {
				app.write("package.json", packageWith({ stack: "nest", base: "abc" }));
				app.commit();
			},
			"takes the standard from example/boilerplate-nest",
		],
		[
			"a shared block with no end",
			(app) => {
				app.write("agents.md", "<!-- standards:start -->\nmine\n");
				app.commit();
			},
			"broken shared block",
		],
	])("refuses %s and changes nothing", (_case, setup, message) => {
		const boilerplate = createBoilerplate();
		const app = createApp({
			"package.json": packageWith({ stack: "next", base: "abc123" }),
		});
		setup(app, boilerplate);
		const before = app.snapshot();

		const result = pull(boilerplate, app);

		expect(result.status).toBe(1);
		expect(result.output).toContain(message);
		expect(app.snapshot()).toEqual(before);
	});

	test("refuses a project whose stack it can't tell", () => {
		const boilerplate = createBoilerplate();
		const app = createApp();
		const before = app.snapshot();

		const result = pull(boilerplate, app);

		expect(result.status).toBe(1);
		expect(result.output).toContain("Can't tell the stack");
		expect(app.snapshot()).toEqual(before);
	});

	test("refuses the boilerplate itself", () => {
		const boilerplate = createBoilerplate();

		const result = pull(boilerplate, boilerplate);

		expect(result.status).toBe(1);
		expect(result.output).toContain("marks a boilerplate");
		expect(boilerplate.git("status", "--porcelain")).toBe("");
	});

	test.each([["common.txt"], [".agents"]])(
		"refuses a symbolic link at %s and writes nothing outside",
		(link) => {
			const boilerplate = createBoilerplate();
			const outside = createRepository();
			outside.write("common.txt", "outside\n");
			const app = createApp();
			symlinkSync(
				link === "common.txt" ? outside.path(link) : outside.root,
				app.path(link),
			);
			app.commit();
			const before = outside.snapshot();

			const result = pull(boilerplate, app, "--stack", "next");

			expect(result.status).toBe(1);
			expect(result.output).toContain(`${link} is a symbolic link`);
			expect(outside.snapshot()).toEqual(before);
			expect(existsSync(app.path("web.txt"))).toBe(false);
		},
	);
});
