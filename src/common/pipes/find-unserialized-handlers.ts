import { HttpStatus, type Type } from "@nestjs/common";
import { HTTP_CODE_METADATA, PATH_METADATA } from "@nestjs/common/constants.js";
import { CLASS_SERIALIZER_OPTIONS } from "@nestjs/common/serializer/class-serializer.constants.js";

import { methodsOf } from "./controller-methods";

type SerializeOptions = { schema?: unknown } | undefined;

const hasResponseSchema = ({
	controller,
	handler,
}: {
	controller: Type;
	handler: object;
}) =>
	[handler, controller].some(
		(target) =>
			(
				Reflect.getMetadata(
					CLASS_SERIALIZER_OPTIONS,
					target,
				) as SerializeOptions
			)?.schema !== undefined,
	);

/**
 * Lists the route handlers of the given controllers that send a body without
 * a response schema, `@SerializeOptions({ schema })` on the handler or its
 * controller. A handler whose status is 204 No Content (`@HttpCode(204)`)
 * sends no body and needs none. The tests run it on every controller of the
 * app, so a response that could carry a field nobody listed is caught in CI.
 */
export const findUnserializedHandlers = (controllers: Type[]): string[] =>
	controllers.flatMap((controller) =>
		methodsOf(controller).flatMap((method) => {
			const handler = (controller.prototype as Record<string, unknown>)[
				method
			] as object;
			const isRoute = Reflect.hasMetadata(PATH_METADATA, handler);
			const isNoContent =
				Reflect.getMetadata(HTTP_CODE_METADATA, handler) ===
				HttpStatus.NO_CONTENT;

			return isRoute &&
				!isNoContent &&
				!hasResponseSchema({ controller, handler })
				? [`${controller.name}.${method}`]
				: [];
		}),
	);
