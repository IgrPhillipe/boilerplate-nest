import type { INestApplication } from "@nestjs/common";
import {
	DocumentBuilder,
	type OpenAPIObject,
	SwaggerModule,
} from "@nestjs/swagger";
import { z } from "zod";

import { errorResponseSchema } from "@/common/errors";

export type ApiInfo = {
	title: string;
	version: string;
	description: string;
	server?: { url: string; title: string };
};

const ERROR_SCHEMA = "ErrorResponseDto";

const errorContent = {
	"application/json": {
		schema: { $ref: `#/components/schemas/${ERROR_SCHEMA}` },
	},
};

type Responses = Record<string, { description?: string; content?: unknown }>;

/**
 * Gives every error response the envelope, and adds a `default` one for the
 * errors a route doesn't list, so a new route needs nothing for it.
 */
const describeErrors = (document: OpenAPIObject) => {
	for (const path of Object.values(document.paths)) {
		for (const operation of Object.values(path)) {
			const responses = (operation as { responses: Responses }).responses;
			responses.default = { description: "Any other error" };
			for (const [status, response] of Object.entries(responses)) {
				if (status === "default" || Number(status) >= 400) {
					response.content = errorContent;
				}
			}
		}
	}

	document.components ??= {};
	document.components.schemas = {
		...document.components.schemas,
		[ERROR_SCHEMA]: z.toJSONSchema(errorResponseSchema, {
			target: "openapi-3.0",
		}) as NonNullable<OpenAPIObject["components"]>["schemas"] extends
			| Record<string, infer Schema>
			| undefined
			? Schema
			: never,
	};

	return document;
};

const toCamel = (value: string) =>
	value.charAt(0).toLowerCase() + value.slice(1);

/** The API's OpenAPI document, for `/docs` and `openapi.json`. */
export const createOpenApiDocument = (
	app: INestApplication,
	{ title, version, description, server }: ApiInfo,
): OpenAPIObject => {
	const builder = new DocumentBuilder()
		.setTitle(title)
		.setVersion(version)
		.setDescription(description)
		.addBearerAuth();
	if (server) builder.addServer(server.url, server.title);

	const document = SwaggerModule.createDocument(app, builder.build(), {
		operationIdFactory: (controllerKey, methodKey) =>
			`${toCamel(controllerKey.replace(/Controller$/, ""))}_${methodKey}`,
	});

	return describeErrors(document);
};
