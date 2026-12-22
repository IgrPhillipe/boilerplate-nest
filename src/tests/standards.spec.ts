// @vitest-environment node
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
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
