import type { RouteHandler, ValidationMeta } from "./types";

const VALIDATION_META = Symbol.for("ff.validation");

export function attachValidationMeta<T extends RouteHandler>(
	handler: T,
	meta: ValidationMeta,
): T {
	(handler as any)[VALIDATION_META] = meta;
	return handler;
}

export function getValidationMeta(handler: any): ValidationMeta | undefined {
	return handler?.[VALIDATION_META];
}
