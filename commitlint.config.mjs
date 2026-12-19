// Commit messages for the boilerplates (docs/standards.md, "Commits").
// Shared: don't edit it in one repository, see standards/README.md.

export default {
	extends: ["@commitlint/config-conventional"],
	rules: {
		"type-enum": [
			2,
			"always",
			[
				"feat",
				"fix",
				"docs",
				"style",
				"refactor",
				"perf",
				"test",
				"build",
				"ci",
				"chore",
				"revert",
			],
		],
		"header-max-length": [2, "always", 72],
		"subject-full-stop": [2, "never", "."],
		// The subject says it all: no body and no trailer.
		"body-empty": [2, "always"],
		"footer-empty": [2, "always"],
	},
};
