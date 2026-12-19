#!/usr/bin/env node
// Checks the files the boilerplates share against standards/manifest.json.
// No dependencies, so it runs before `pnpm install`. See standards/README.md.
//
//   node standards/check-standards.mjs             every shared file matches the manifest
//   node standards/check-standards.mjs --update    rewrite this stack's hashes in the manifest
//   node standards/check-standards.mjs --siblings  the other boilerplates have the same manifest

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST_PATH = join(ROOT, "standards", "manifest.json");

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

/** The stack this repository is, from `standards.stack` in package.json. */
const readStack = (manifest) => {
	const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const stack = pkg.standards?.stack;
	if (!Object.hasOwn(manifest.repositories, stack)) {
		throw new Error(
			`package.json "standards.stack" must be one of ${Object.keys(manifest.repositories).join(", ")}; got ${JSON.stringify(stack)}.`,
		);
	}
	return stack;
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
	const stack = readStack(manifest);
	const problems = manifest.files
		.filter((file) => file.stacks.includes(stack))
		.flatMap((file) => {
			const actual = hashEntry(file);
			if (actual === null) return [`missing: ${file.path}`];
			if (actual !== file.sha256) return [`changed: ${file.path}`];
			return [];
		});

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
	console.log(`standards: ${stack}, every shared file matches the manifest.`);
};

const update = () => {
	const manifest = readManifest();
	const stack = readStack(manifest);
	const missing = [];
	const changed = [];
	const files = manifest.files.map((file) => {
		if (!file.stacks.includes(stack)) return file;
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
		{ encoding: "utf8", timeout: 30_000 },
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
	const stack = readStack(manifest);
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

const [mode] = process.argv.slice(2);
if (mode === "--update") update();
else if (mode === "--siblings") await siblings();
else if (mode === undefined) check();
else {
	console.error(`Unknown option ${mode}. Use --update or --siblings.`);
	process.exit(2);
}
