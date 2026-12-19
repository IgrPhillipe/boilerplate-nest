import type { Type } from "@nestjs/common";
import {
	CUSTOM_ROUTE_ARGS_METADATA,
	ROUTE_ARGS_METADATA,
} from "@nestjs/common/constants.js";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum.js";

/** What Nest stores for each decorated argument of a handler. */
type RouteArg = { index: number; data?: unknown; schema?: unknown };

const DECORATORS: Partial<Record<RouteParamtypes, string>> = {
	[RouteParamtypes.BODY]: "@Body",
	[RouteParamtypes.QUERY]: "@Query",
	[RouteParamtypes.PARAM]: "@Param",
};

const methodsOf = (controller: Type): string[] => {
	const names = new Set<string>();
	for (
		let proto: object | null = controller.prototype as object;
		proto && proto !== Object.prototype;
		proto = Object.getPrototypeOf(proto) as object | null
	) {
		for (const name of Object.getOwnPropertyNames(proto)) {
			if (name !== "constructor") names.add(name);
		}
	}
	return [...names];
};

const unvalidatedArgsOf = (controller: Type, method: string): string[] => {
	const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, method) ??
		{}) as Record<string, RouteArg>;

	return Object.entries(args).flatMap(([key, arg]) => {
		// Custom decorators (`@CurrentUser()`) read the request, not client input.
		if (key.includes(CUSTOM_ROUTE_ARGS_METADATA)) return [];
		const decorator = DECORATORS[Number(key.split(":")[0]) as RouteParamtypes];
		if (!decorator || arg.schema) return [];

		const data = arg.data === undefined ? "" : JSON.stringify(arg.data);
		return [
			`${controller.name}.${method}: ${decorator}(${data}) of argument ${arg.index}`,
		];
	});
};

/**
 * Lists the `@Body`, `@Query` and `@Param` arguments of the given controllers
 * that have no schema, which the global `SchemaValidationPipe` would refuse.
 * The tests run it on every controller of the app, so one is caught in CI.
 */
export const findUnvalidatedParams = (controllers: Type[]): string[] =>
	controllers.flatMap((controller) =>
		methodsOf(controller).flatMap((method) =>
			unvalidatedArgsOf(controller, method),
		),
	);
