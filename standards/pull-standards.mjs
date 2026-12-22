#!/usr/bin/env node
// Copies the shared files of this boilerplate into a project made from one.
// No dependencies. Run it from a boilerplate checkout. See standards/README.md.
//
//   pnpm standards:pull <project>
//   pnpm standards:pull <project> --stack <stack>   a project with no "standards" field
//
// It checks everything before it writes anything, never deletes a file and never
// advances "standards.migration".

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";

const ROOT = realpathSync.native(
	join(dirname(fileURLToPath(import.meta.url)), ".."),
);
const MANIFEST = "standards/manifest.json";
const STACK_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const BLOCK = /<!-- standards:start[\s\S]*?<!-- standards:end -->/;
const BLOCK_MARK = /<!-- standards:(?:start|end)/;
const SKILL = /^\.agents\/skills\/([^/]+)\/SKILL\.md$/;
const SCRIPTS = {
	standards: "node standards/check-standards.mjs",
	"standards:update": "node standards/check-standards.mjs --update",
};

/** Stops before anything is written. */
const refuse = (...lines) => {
	console.error(["standards: nothing changed.", ...lines].join("\n"));
	process.exit(1);
};

const git = (cwd, ...args) =>
	execFileSync("git", ["--literal-pathspecs", ...args], {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		maxBuffer: 16 * 1024 * 1024,
	});

const read = (path) => {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return null;
	}
};

const lf = (text) => text.replaceAll("\r\n", "\n");

/** The hash the manifest holds for this text, or null when its block is missing. */
const digest = (text, block) => {
	const shared = block ? BLOCK.exec(lf(text))?.[0] : lf(text);
	return shared === undefined
		? null
		: createHash("sha256").update(shared).digest("hex");
};

/** Why `path` can't be written inside the project, or null. */
const obstacle = (project, path) => {
	const parts = path.split("/");
	for (let length = 1; length <= parts.length; length++) {
		const part = parts.slice(0, length).join("/");
		const stat = lstatSync(join(project, part), { throwIfNoEntry: false });
		if (stat === undefined) return null;
		if (stat.isSymbolicLink()) return `${part} is a symbolic link`;
		const last = length === parts.length;
		if (last ? !stat.isFile() : !stat.isDirectory()) {
			return `${part} is not a ${last ? "file" : "folder"}`;
		}
	}
	return null;
};

/**
 * Whether the boilerplate ever had this content at `path`: then replacing it
 * loses nothing the project wrote.
 */
const published = (path, block, hash) =>
	git(ROOT, "log", "--format=%H", "--diff-filter=d", "--", path)
		.split("\n")
		.filter(Boolean)
		.some(
			(commit) =>
				digest(git(ROOT, "show", `${commit}:${path}`), block) === hash,
		);

/** The project's file with the shared block replaced, or added at the end. */
const withBlock = (current, shared, path) => {
	if (current === null) return `# ${basename(path, ".md")}\n\n${shared}\n`;
	const eol = current.includes("\r\n") ? "\r\n" : "\n";
	const block = shared.replaceAll("\n", eol);
	if (BLOCK.test(current)) return current.replace(BLOCK, () => block);
	const own = current.trimEnd();
	return `${own}${own && eol + eol}${block}${eol}`;
};

/**
 * package.json with `fields` set inside the object `key`, editing the text so
 * that nothing else moves or gets reformatted.
 */
const setFields = (text, key, fields) => {
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const indent = /\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
	const line = ([name, value]) =>
		`${eol}${indent}${indent}${JSON.stringify(name)}: ${JSON.stringify(value)}`;
	const object = new RegExp(
		`("${key}"\\s*:\\s*\\{)((?:"(?:\\\\.|[^"\\\\])*"|[^"{}])*)\\}`,
	);
	if (!object.test(text)) {
		const members = Object.entries(fields).map(line).join(",");
		return text.replace(
			/\s*\}(\s*)$/,
			(_end, rest) =>
				`,${eol}${indent}"${key}": {${members}${eol}${indent}}${eol}}${rest}`,
		);
	}
	return text.replace(object, (_match, open, body) => {
		let members = body;
		for (const [name, value] of Object.entries(fields)) {
			const old = new RegExp(`("${name}"\\s*:\\s*)(?:"[^"]*"|null)`);
			if (old.test(members)) {
				members = members.replace(old, `$1${JSON.stringify(value)}`);
				continue;
			}
			const kept = members.trimEnd();
			const tail = members.slice(kept.length) || `${eol}${indent}`;
			members = `${kept}${kept && ","}${line([name, value])}${tail}`;
		}
		return `${open}${members}}`;
	});
};

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: { stack: { type: "string" } },
});
if (positionals.length !== 1) {
	refuse("Usage: pnpm standards:pull <project> [--stack <stack>]");
}

const own = JSON.parse(read(join(ROOT, "package.json"))).standards;
if (own.base !== null) refuse(`Run it from a boilerplate; ${ROOT} is an app.`);
if (git(ROOT, "status", "--porcelain", "--untracked-files=no") !== "") {
	refuse(`The boilerplate has uncommitted changes: ${ROOT}`);
}

let project;
let top;
try {
	project = realpathSync.native(resolve(positionals[0]));
	top = realpathSync.native(
		git(project, "rev-parse", "--show-toplevel").replace(/\n$/, ""),
	);
} catch {
	// Reported below.
}
if (project === undefined || top !== project) {
	refuse(`Not the root of a git repository: ${resolve(positionals[0])}`);
}

const packageText = read(join(project, "package.json"));
if (packageText === null) refuse("The project has no package.json.");
const pkg = JSON.parse(packageText);
const standards = pkg.standards ?? {};
if (standards.base === null) {
	refuse(
		'"standards.base" is null in the project, which marks a boilerplate.',
		"In an app made from a boilerplate, set it to the boilerplate commit it was made from, commit and run again.",
	);
}
const stack = standards.stack ?? values.stack;
if (typeof stack !== "string" || !STACK_NAME.test(stack)) {
	refuse(
		`Can't tell the stack of the project (got ${JSON.stringify(stack)}); give it with --stack.`,
	);
}
if (values.stack !== undefined && values.stack !== stack) {
	refuse(`--stack is ${values.stack}, but package.json says ${stack}.`);
}
const exclude = standards.exclude ?? [];
if (!Array.isArray(exclude)) {
	refuse('"standards.exclude" must be an array of paths.');
}

const manifest = JSON.parse(read(join(ROOT, MANIFEST)));
const stacks = Object.keys(manifest.repositories);
if (stacks.includes(stack) && stack !== own.stack) {
	refuse(
		`A ${stack} project takes the standard from ${manifest.repositories[stack]}; this is the ${own.stack} boilerplate.`,
	);
}
// A stack with no boilerplate takes only what every boilerplate shares.
const applicable = manifest.files.filter((file) =>
	stacks.includes(stack)
		? file.stacks.includes(stack)
		: stacks.every((other) => file.stacks.includes(other)),
);
const entries = [
	...applicable.filter((file) => !exclude.includes(file.path)),
	{ path: MANIFEST },
];
try {
	git(ROOT, "ls-files", "--error-unmatch", "--", ...entries.map((e) => e.path));
} catch (error) {
	refuse(
		"The boilerplate has shared files that aren't committed.",
		error.stderr,
	);
}

const oldManifest = JSON.parse(read(join(project, MANIFEST)) ?? '{"files":[]}');
const oldHashes = new Map(oldManifest.files.map((f) => [f.path, f.sha256]));

const problems = [];
const writes = [];
const links = [];
const replaced = [];
const blocksAdded = [];
for (const { path, block } of entries) {
	const source = join(ROOT, path);
	const target = join(project, path);
	const sourceText = readFileSync(source, "utf8");
	const mode = statSync(source).mode & 0o777;
	const current = read(target);
	if (current !== null && block && !BLOCK.test(current)) {
		if (BLOCK_MARK.test(current)) {
			problems.push(`${path} has a broken shared block; fix it first`);
		}
		blocksAdded.push(path);
	}
	const next = block
		? withBlock(current, BLOCK.exec(lf(sourceText))[0], path)
		: sourceText;
	const sameMode =
		current !== null && ((statSync(target).mode ^ mode) & 0o111) === 0;
	if (sameMode && lf(current) === lf(next)) continue;
	writes.push({ path, source, target, mode, text: block ? next : null });
	const hash = current === null ? null : digest(current, block);
	// The project's own when the boilerplate never had it, or when it differs
	// from what the project's manifest says it took.
	if (
		path !== MANIFEST &&
		hash !== null &&
		hash !== digest(sourceText, block) &&
		!((oldHashes.get(path) ?? hash) === hash && published(path, block, hash))
	) {
		replaced.push(path);
	}
}
for (const { path } of entries) {
	const name = SKILL.exec(path)?.[1];
	if (name === undefined) continue;
	const link = `.claude/skills/${name}`;
	// Whatever is there already, or a linked folder above it, is the project's.
	if (
		lstatSync(join(project, link), { throwIfNoEntry: false }) === undefined &&
		obstacle(project, link) === null
	) {
		links.push({ link, to: readlinkSync(join(ROOT, link)) });
	}
}

const fields = {
	...(standards.stack === undefined && { stack }),
	...(standards.migration === undefined && { migration: "0000" }),
	base: git(ROOT, "rev-parse", "HEAD").trim(),
};
const scripts = Object.fromEntries(
	Object.entries(SCRIPTS).filter(([name]) => !pkg.scripts?.[name]),
);
const expected = { ...pkg, standards: { ...standards, ...fields } };
let edited = setFields(packageText, "standards", fields);
if (Object.keys(scripts).length > 0) {
	expected.scripts = { ...pkg.scripts, ...scripts };
	edited = setFields(edited, "scripts", scripts);
}
const packageChanged = !isDeepStrictEqual(pkg, expected);
if (packageChanged && !isDeepStrictEqual(JSON.parse(edited), expected)) {
	problems.push(
		`package.json can't be edited safely; add ${JSON.stringify({ standards: fields, scripts })} by hand`,
	);
}

if (git(project, "status", "--porcelain", "--untracked-files=no") !== "") {
	problems.push("the project has uncommitted changes; commit or stash them");
}
// "H" is a file git watches: one marked skip-worktree or assume-unchanged can
// hold edits that `git status` doesn't show.
const tracked = new Set(
	git(project, "ls-files", "-v", "-z")
		.split("\0")
		.filter((line) => line.startsWith("H "))
		.map((line) => line.slice(2)),
);
const changing = [
	...writes.map((write) => write.path),
	...(packageChanged ? ["package.json"] : []),
];
for (const path of changing) {
	const blocked = obstacle(project, path);
	if (blocked !== null) {
		problems.push(`${blocked}; replace it or exclude ${path}`);
	} else if (existsSync(join(project, path)) && !tracked.has(path)) {
		problems.push(`${path} isn't committed and would be overwritten`);
	}
}
if (problems.length > 0) {
	refuse(...new Set(problems.map((problem) => `  ${problem}`)));
}

for (const { source, target, mode, text } of writes) {
	mkdirSync(dirname(target), { recursive: true });
	if (text === null) copyFileSync(source, target);
	else writeFileSync(target, text);
	chmodSync(target, mode);
}
for (const { link, to } of links) {
	mkdirSync(dirname(join(project, link)), { recursive: true });
	symlinkSync(to, join(project, link));
}
if (packageChanged) writeFileSync(join(project, "package.json"), edited);

const report = (title, paths) => {
	if (paths.length > 0) {
		console.log([title, ...paths.map((path) => `  ${path}`)].join("\n"));
	}
};
if (!stacks.includes(stack)) {
	console.log(
		`standards: "${stack}" has no boilerplate, so only the files all of them share apply.`,
	);
}
const done = [...changing, ...links.map(({ link }) => link)];
if (done.length === 0) console.log("standards: nothing to change.");
report("Copied or updated:", done);
report("Shared block added at the end, your text kept:", blocksAdded);
report('Skipped, listed in "standards.exclude":', exclude);
report(
	'REPLACED, although the project had changed or owned them. To keep one, restore it with `git checkout -- <path>` and add it to "standards.exclude":',
	replaced,
);
const listed = new Set(manifest.files.map((file) => file.path));
report(
	"No longer shared, left in the project for you to keep or delete:",
	[...oldHashes.keys()].filter(
		(path) => !listed.has(path) && existsSync(join(project, path)),
	),
);
report(
	'Not in the manifest, so remove them from "standards.exclude":',
	exclude.filter((path) => !listed.has(path)),
);
