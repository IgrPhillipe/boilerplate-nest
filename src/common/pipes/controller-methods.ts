import type { Type } from "@nestjs/common";

/** The method names of a controller, inherited ones included. */
export const methodsOf = (controller: Type): string[] => {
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
