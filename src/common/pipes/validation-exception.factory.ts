import {
	BadRequestException,
	type StandardSchemaValidationPipeOptions,
} from "@nestjs/common";

type Issues = Parameters<
	NonNullable<StandardSchemaValidationPipeOptions["exceptionFactory"]>
>[0];
type Issue = Issues[number];

/** Zod reports every unknown key of an object in one issue. */
type UnrecognizedKeysIssue = Issue & {
	code: "unrecognized_keys";
	keys: string[];
};

const isUnrecognizedKeys = (issue: Issue): issue is UnrecognizedKeysIssue =>
	(issue as Partial<UnrecognizedKeysIssue>).code === "unrecognized_keys";

const joinPath = (segments: readonly PropertyKey[]) =>
	segments.map(String).join(".");

const pathOf = (issue: Issue): PropertyKey[] =>
	(issue.path ?? []).map((segment) =>
		typeof segment === "object" ? segment.key : segment,
	);

const messagesOf = (issue: Issue): string[] => {
	const path = pathOf(issue);

	if (isUnrecognizedKeys(issue)) {
		return issue.keys.map(
			(key) => `${joinPath([...path, key])}: Unrecognized key`,
		);
	}

	return [path.length ? `${joinPath(path)}: ${issue.message}` : issue.message];
};

/**
 * The 400 a request with invalid input gets: the same body `ValidationPipe`
 * answered with, `{ message: string[], error: "Bad Request", statusCode: 400 }`,
 * with one `<field>: <problem>` message per problem and per unknown field.
 */
export const validationExceptionFactory = (issues: Issues) =>
	new BadRequestException(issues.flatMap(messagesOf));
