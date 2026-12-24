import type { RouteHandler, ValidationMeta } from "./types.js";
export declare function attachValidationMeta<T extends RouteHandler>(handler: T, meta: ValidationMeta): T;
export declare function getValidationMeta(handler: any): ValidationMeta | undefined;
