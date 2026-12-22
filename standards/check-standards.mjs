#!/usr/bin/env node
// Checks the files the boilerplates share against standards/manifest.json.
// No dependencies, so it runs before `pnpm install`. See standards/README.md.
//
//   node standards/check-standards.mjs             every shared file matches the manifest
//   node standards/check-standards.mjs --update    rewrite this stack's hashes in the manifest
//   node standards/check-standards.mjs --siblings  the other boilerplates have the same manifest
//   node standards/check-standards.mjs --require-migration <base>
//                                                  a change to a shared file since <base> adds a migration
//
// package.json "standards.exclude" lists the shared files a project skips, and a
// "standards.stack" with no boilerplate checks only the files all of them share.
// Both are for apps: a boilerplate ("standards.base": null) is refused with either.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST_PATH = join(ROOT, "standards", "manifest.json");
const MIGRATIONS = "standards/migrations";
const MIGRATION_NAME = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const STACK_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SELF = "standards/check-standards.mjs";

const isMigration = (path) =>
	path.startsWith(`${MIGRATIONS}/`) &&
	MIGRATION_NAME.test(path.slice(MIGRATIONS.length + 1));

/** Stops with a message and no stack trace: package.json is wrong. */
const refuse = (message) => {
	console.error(message);
	process.exit(1);
};

/** The manifest, after checking each entry names known stacks once. */
const readManifest = () => {
	const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
	const stacks = Object.keys(manifest.repositories);
	const seen = new Set();
	for (const file of manifest.files) {
		if (seen.has(file.path)) throw new Error(`listed twice: ${file.path}`);
		seen.add(file.path);
		const unknown = file.stacks.filter((stack) => !stacks.includes(stack));
		if (file.stacks.length === 0 || unknown.length > 0) {
			throw new Error(
				`${file.path}: "stacks" must be some of ${stacks.join(", ")}`,
			);
		}
	}
	return manifest;
};

/**
 * The manifest as Biome formats it: arrays of plain values on one line,
 * everything else one entry per line, indented with tabs.
 */
const format = (value, depth = 0) => {
	if (value === null || typeof value !== "object") return JSON.stringify(value);
	const isPlain = (item) => item === null || typeof item !== "object";
	if (Array.isArray(value) && value.every(isPlain)) {
		return `[${value.map((item) => JSON.stringify(item)).join(", ")}]`;
	}
	const inner = "\t".repeat(depth + 1);
	const lines = Array.isArray(value)
		? value.map((item) => `${inner}${format(item, depth + 1)}`)
		: Object.entries(value).map(
				([key, item]) =>
					`${inner}${JSON.stringify(key)}: ${format(item, depth + 1)}`,
			);
	const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
	return `${open}\n${lines.join(",\n")}\n${"\t".repeat(depth)}${close}`;
};

const serialize = (manifest) => `${format(manifest)}\n`;

const hasBoilerplate = (manifest, stack) =>
	Object.hasOwn(manifest.repositories, stack);

/**
 * Whether a manifest entry applies to a stack. One with no boilerplate of its
 * own takes only the entries that every boilerplate shares.
 */
const appliesTo = (manifest, stack) => (file) =>
	hasBoilerplate(manifest, stack)
		? file.stacks.includes(stack)
		: Object.keys(manifest.repositories).every((other) =>
				file.stacks.includes(other),
			);

/**
 * `standards.exclude`, after checking that each path leaves out a file this
 * stack would check. Migrations and this script stay: without them the check is off.
 */
const readExclude = (manifest, { stack, exclude = [] }) => {
	const field = 'package.json "standards.exclude"';
	if (
		!Array.isArray(exclude) ||
		!exclude.every((path) => typeof path === "string")
	) {
		refuse(
			`${field} must be an array of paths; got ${JSON.stringify(exclude)}.`,
		);
	}
	const applies = appliesTo(manifest, stack);
	const problems = exclude.flatMap((path, index) => {
		const file = manifest.files.find((entry) => entry.path === path);
		if (exclude.indexOf(path) !== index) return [`listed twice: ${path}`];
		if (file === undefined) return [`not in the manifest: ${path}`];
		if (path === SELF || isMigration(path)) {
			return [`can't be excluded: ${path}`];
		}
		if (!applies(file)) return [`not checked for ${stack} anyway: ${path}`];
		return [];
	});
	if (problems.length > 0) {
		refuse(
			[`${field} is wrong:`, ...problems.map((problem) => `  ${problem}`)].join(
				"\n",
			),
		);
	}
	return exclude;
};

/**
 * A boilerplate (no base to sync from) is the source of the shared files, so
 * nothing may narrow its check: an exclusion or a typo would hide drift.
 */
const refuseNarrowed = (manifest, stack, exclude) => {
	const problems = [];
	if (!hasBoilerplate(manifest, stack)) {
		problems.push(
			`"standards.stack" must be ${Object.keys(manifest.repositories).join(", ")}; got ${JSON.stringify(stack)}`,
		);
	}
	if (exclude.length > 0) problems.push('"standards.exclude" must be empty');
	if (problems.length > 0) {
		refuse(
			[
				'package.json "standards.base" is null, which marks a boilerplate:',
				...problems.map((problem) => `  ${problem}`),
				'In an app made from a boilerplate, set "standards.base" to the boilerplate commit it synced from.',
			].join("\n"),
		);
	}
};

/** The `standards` field of package.json: stack, migration, base and exclude. */
const readStandards = (manifest) => {
	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const standards = pkg.standards ?? {};
	const { stack } = standards;
	if (typeof stack !== "string" || !STACK_NAME.test(stack)) {
		refuse(
			`package.json "standards.stack" must be ${Object.keys(manifest.repositories).join(", ")} or the lowercase name of another stack; got ${JSON.stringify(stack)}.`,
		);
	}
	const exclude = readExclude(manifest, standards);
	if (standards.base === null) refuseNarrowed(manifest, stack, exclude);
	return { ...standards, exclude };
};

/**
 * The entries a project checks, after saying what makes them fewer than usual:
 * a stack with no boilerplate (or a typo in its name) and the exclusions.
 */
const checkedFiles = (manifest, { stack, exclude }) => {
	const applicable = manifest.files.filter(appliesTo(manifest, stack));
	const files = applicable.filter((file) => !exclude.includes(file.path));
	if (!hasBoilerplate(manifest, stack)) {
		const stacks = Object.keys(manifest.repositories).join(", ");
		console.log(
			`standards: "${stack}" has no boilerplate (${stacks} do), so only the ${applicable.length} files they all share apply.`,
		);
	}
	if (exclude.length > 0) {
		console.log(
			[
				'standards: not checked, listed in "standards.exclude":',
				...exclude.map((path) => `  ${path}`),
			].join("\n"),
		);
	}
	return files;
};

/** The fields between the `---` lines at the top of a migration. */
const frontmatter = (text) => {
	const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
	if (match === null) return null;
	return Object.fromEntries(
		match[1]
			.split("\n")
			.filter((line) => line.includes(":"))
			.map((line) => {
				const at = line.indexOf(":");
				return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
			}),
	);
};

/**
 * Problems with standards/migrations: names numbered 0001 up without gaps,
 * a valid frontmatter, every file in the manifest, and a `standards.migration`
 * that names one of them ("0000" before the first).
 */
const migrationProblems = (manifest, standards) => {
	const stacks = Object.keys(manifest.repositories);
	const listed = new Set(manifest.files.map((file) => file.path));
	// Dotfiles, such as macOS .DS_Store, aren't migrations.
	const names = readdirSync(join(ROOT, MIGRATIONS))
		.filter((name) => !name.startsWith("."))
		.sort();
	const problems = [];
	const ids = [];
	for (const name of names) {
		const path = `${MIGRATIONS}/${name}`;
		if (!listed.has(path)) problems.push(`not in the manifest: ${path}`);
		if (name === "README.md") continue;
		const match = MIGRATION_NAME.exec(name);
		if (match === null) {
			problems.push(`not named NNNN-some-title.md: ${path}`);
			continue;
		}
		ids.push(match[1]);
		const fields = frontmatter(
			readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n"),
		);
		const listedStacks = /^\[(.*)\]$/.exec(fields?.stacks ?? "")?.[1];
		const migrationStacks = (listedStacks ?? "")
			.split(",")
			.map((stack) => stack.trim())
			.filter(Boolean);
		const valid =
			fields !== null &&
			fields.title?.length > 0 &&
			["true", "false"].includes(fields.breaking) &&
			migrationStacks.length > 0 &&
			migrationStacks.every((stack) => stacks.includes(stack));
		if (!valid) {
			problems.push(
				`${path}: the frontmatter needs title, stacks: [${stacks.join(", ")}] and breaking: true or false`,
			);
		}
	}
	ids.forEach((id, index) => {
		const expected = String(index + 1).padStart(4, "0");
		if (id !== expected) problems.push(`migration ${id} should be ${expected}`);
	});
	const migration = standards.migration;
	const newest = ids.at(-1) ?? "0000";
	if (migration !== "0000" && !ids.includes(migration)) {
		problems.push(
			`package.json "standards.migration" must be "0000" or a migration number; got ${JSON.stringify(migration)}`,
		);
	} else if (standards.base === null && migration !== newest) {
		// A boilerplate (no base to sync from) is at its newest migration.
		problems.push(
			`package.json "standards.migration" must be the newest migration, "${newest}", in a boilerplate`,
		);
	}
	if (standards.base !== null && typeof standards.base !== "string") {
		problems.push(
			'package.json "standards.base" must be null or the boilerplate commit the project last synced from',
		);
	}
	return problems;
};

const BLOCK_START = "<!-- standards:start";
const BLOCK_END = "<!-- standards:end -->";

/** The shared block of a file that also has its own text, such as AGENTS.md. */
const sharedBlock = (text, path) => {
	const start = text.indexOf(BLOCK_START);
	const end = text.indexOf(BLOCK_END);
	if (start === -1 || end < start) {
		throw new Error(`${path} has no ${BLOCK_START} … ${BLOCK_END} block`);
	}
	return text.slice(start, end + BLOCK_END.length);
};

/**
 * SHA-256 of a shared file, or of its shared block when the entry has
 * `"block": true`, with line endings normalized to LF. Null when it's missing.
 */
const hashEntry = ({ path, block }) => {
	let text;
	try {
		text = readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");
	} catch {
		return null;
	}
	const shared = block ? sharedBlock(text, path) : text;
	return createHash("sha256").update(shared).digest("hex");
};

const check = () => {
	const manifest = readManifest();
	const standards = readStandards(manifest);
	const { stack } = standards;
	const files = checkedFiles(manifest, standards);
	const problems = files
		.flatMap((file) => {
			const actual = hashEntry(file);
			if (actual === null) return [`missing: ${file.path}`];
			if (actual !== file.sha256) return [`changed: ${file.path}`];
			return [];
		})
		.concat(migrationProblems(manifest, standards));

	if (problems.length > 0) {
		console.error(
			[
				"The shared standard differs from standards/manifest.json:",
				...problems.map((problem) => `  ${problem}`),
				"",
				"A shared file changes in the three boilerplates together (standards/README.md).",
				"After that change, run `pnpm standards:update`.",
			].join("\n"),
		);
		process.exit(1);
	}
	const narrowed =
		!hasBoilerplate(manifest, stack) || standards.exclude.length > 0;
	console.log(
		`standards: ${stack}, every ${narrowed ? "checked" : "shared"} file matches the manifest.`,
	);
};

const update = () => {
	const manifest = readManifest();
	const checked = new Set(checkedFiles(manifest, readStandards(manifest)));
	const missing = [];
	const changed = [];
	const files = manifest.files.map((file) => {
		if (!checked.has(file)) return file;
		const sha256 = hashEntry(file);
		if (sha256 === null) missing.push(file.path);
		else if (sha256 !== file.sha256) changed.push(file.path);
		return { ...file, sha256: sha256 ?? file.sha256 };
	});
	if (missing.length > 0) {
		console.error(
			[
				"These shared files are missing, so the manifest wasn't updated:",
				...missing.map((path) => `  ${path}`),
				"Restore them, or remove their entries from standards/manifest.json in the three boilerplates.",
			].join("\n"),
		);
		process.exit(1);
	}
	writeFileSync(MANIFEST_PATH, serialize({ ...manifest, files }));
	console.log(
		changed.length === 0
			? "standards: the manifest already matches."
			: [
					"standards: updated the hashes of",
					...changed.map((path) => `  ${path}`),
					"Copy these files and standards/manifest.json to the other boilerplates.",
				].join("\n"),
	);
};

/**
 * The commit a branch of a repository points to, from git itself: unlike
 * raw.githubusercontent.com it isn't cached, so a merge shows up at once.
 */
const headOf = (repository, ref) => {
	const output = execFileSync(
		"git",
		["ls-remote", `https://github.com/${repository}.git`, `refs/heads/${ref}`],
		{
			encoding: "utf8",
			timeout: 30_000,
			env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
		},
	);
	return output.split("\t")[0] || null;
};

/** A sibling's manifest at the first of `refs` it has, read at that commit. */
const fetchManifest = async (repository, refs) => {
	for (const ref of refs) {
		const sha = headOf(repository, ref);
		if (sha === null) continue;
		const url = `https://raw.githubusercontent.com/${repository}/${sha}/standards/manifest.json`;
		const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
		if (response.status === 404) return { ref, text: null };
		if (!response.ok) throw new Error(`${url} answered ${response.status}`);
		return { ref, text: await response.text() };
	}
	return { ref: refs.at(-1), text: null };
};

const siblings = async () => {
	const manifest = readManifest();
	const { stack } = readStandards(manifest);
	const local = serialize(manifest);
	// On a pull request, compare with the sibling branch of the same name when
	// there is one, so the three PRs of a change pass together.
	const branch = process.env.GITHUB_HEAD_REF;
	const refs = branch ? [branch, "main"] : ["main"];

	const results = await Promise.all(
		Object.entries(manifest.repositories)
			.filter(([other]) => other !== stack)
			.map(async ([other, repository]) => {
				const { ref, text } = await fetchManifest(repository, refs);
				if (text === null) {
					return {
						ref,
						problem: `${repository}@${ref}: no standards/manifest.json`,
					};
				}
				// Compared as Biome formats it, so whitespace alone never differs;
				// key order does, since --update keeps it.
				const same = serialize(JSON.parse(text)) === local;
				return {
					ref,
					problem: same ? null : `${repository}@${ref}: different manifest`,
				};
			}),
	);
	const problems = results
		.map(({ problem }) => problem)
		.filter((problem) => problem !== null);

	if (problems.length > 0) {
		console.error(
			[
				"The boilerplates don't share the same standard:",
				...problems.map((problem) => `  ${problem}`),
				"",
				"Change the standard in the three repositories together (standards/README.md).",
			].join("\n"),
		);
		process.exit(1);
	}
	const compared = results.map(({ ref }) => ref).join(", ");
	console.log(
		`standards: ${stack} matches the other boilerplates (${compared}).`,
	);
};

const git = (...args) =>
	execFileSync("git", args, {
		cwd: ROOT,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
	}).trim();

/**
 * Fails when a shared file changed since `base` (a commit) and no migration
 * was added, so every change to the standard says how a project takes it.
 */
const requireMigration = (base) => {
	// An exclusion keeps a hash out of --update, which would hide the change.
	readStandards(readManifest());
	try {
		git("cat-file", "-e", `${base}^{commit}`);
	} catch {
		console.error(`standards: ${base} isn't a commit here; fetch it first.`);
		process.exit(1);
	}
	let before;
	try {
		before = JSON.parse(git("show", `${base}:standards/manifest.json`));
	} catch {
		console.log("standards: no manifest at the base, so no migration is due.");
		return;
	}
	const inMigrations = (path) => path.startsWith(`${MIGRATIONS}/`);
	const hashes = (manifest) =>
		new Map(
			manifest.files
				.filter((file) => !inMigrations(file.path))
				.map((file) => [file.path, `${file.sha256} ${file.stacks.join(",")}`]),
		);
	const old = hashes(before);
	const now = hashes(readManifest());
	const changed = [...new Set([...old.keys(), ...now.keys()])].filter(
		(path) => old.get(path) !== now.get(path),
	);
	// The manifest lists every migration, so a new one is a new entry in it.
	const migrations = (manifest) =>
		manifest.files
			.map((file) => file.path)
			.filter((path) => MIGRATION_NAME.test(path.split("/").at(-1)));
	const known = new Set(migrations(before));
	// A merged migration never changes: a correction is a new migration.
	const nowHashes = new Map(
		readManifest().files.map((file) => [file.path, file.sha256]),
	);
	const rewritten = before.files.filter(
		(file) => known.has(file.path) && nowHashes.get(file.path) !== file.sha256,
	);
	if (rewritten.length > 0) {
		console.error(
			[
				"Merged migrations changed or were removed:",
				...rewritten.map((file) => `  ${file.path}`),
				"",
				"A merged migration doesn't change; add a new one to correct it.",
			].join("\n"),
		);
		process.exit(1);
	}
	const added = migrations(readManifest()).filter((path) => !known.has(path));

	if (changed.length > 0 && added.length === 0) {
		console.error(
			[
				"These shared files changed without a migration:",
				...changed.map((path) => `  ${path}`),
				"",
				`Add ${MIGRATIONS}/NNNN-<title>.md saying what changed, why, and how a project takes it (${MIGRATIONS}/README.md).`,
			].join("\n"),
		);
		process.exit(1);
	}
	console.log(
		changed.length === 0
			? "standards: no shared file changed."
			: `standards: ${changed.length} shared files changed, with ${added.join(", ")}.`,
	);
};

const [mode, argument] = process.argv.slice(2);
if (mode === "--update") update();
else if (mode === "--siblings") await siblings();
else if (mode === "--require-migration" && argument) requireMigration(argument);
else if (mode === undefined) check();
else {
	console.error(
		`Unknown option ${mode}. Use --update, --siblings or --require-migration <base>.`,
	);
	process.exit(2);
}
