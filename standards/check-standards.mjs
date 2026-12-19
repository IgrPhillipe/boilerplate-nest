#!/usr/bin/env node
// Checks the files the boilerplates share against standards/manifest.json.
// No dependencies, so it runs before `pnpm install`. See standards/README.md.
//
//   node standards/check-standards.mjs             every shared file matches the manifest
//   node standards/check-standards.mjs --update    rewrite this stack's hashes in the manifest
//   node standards/check-standards.mjs --siblings  the other boilerplates have the same manifest

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MANIFEST_PATH = join(ROOT, "standards", "manifest.json");

const readManifest = () => JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));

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
	const files = manifest.files.map((file) => {
		if (!file.stacks.includes(stack)) return file;
		const sha256 = hashEntry(file);
		if (sha256 === null) throw new Error(`missing: ${file.path}`);
		return { ...file, sha256 };
	});
	writeFileSync(MANIFEST_PATH, serialize({ ...manifest, files }));
	console.log(
		"standards: manifest updated. Copy the changed files and standards/manifest.json to the other boilerplates.",
	);
};

const fetchManifest = async (repository, refs) => {
	for (const ref of refs) {
		const path = `refs/heads/${ref}`
			.split("/")
			.map(encodeURIComponent)
			.join("/");
		const url = `https://raw.githubusercontent.com/${repository}/${path}/standards/manifest.json`;
		const response = await fetch(url);
		if (response.ok) return { ref, text: await response.text() };
		if (response.status !== 404) {
			throw new Error(`${url} answered ${response.status}`);
		}
	}
	return null;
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
				const found = await fetchManifest(repository, refs);
				if (found === null) return `${repository}: no standards/manifest.json`;
				// Compare the parsed manifests, so formatting alone never differs.
				const same = serialize(JSON.parse(found.text)) === local;
				return same ? null : `${repository}@${found.ref}: different manifest`;
			}),
	);
	const problems = results.filter((result) => result !== null);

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
	console.log(
		`standards: ${stack} matches the other boilerplates (${refs[0]}).`,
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
