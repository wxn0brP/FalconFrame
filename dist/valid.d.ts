import type { RouteHandler, ValidationMiddlewareOptions, ValidationResult, ValidationSchema } from "./types.js";
export interface ValidateBody {
    schema: ValidationSchema;
    data: any;
    regexRules: Record<string, RegExp | string>;
    isBodyParsed: boolean;
}
export declare function validateData(schema: ValidationSchema, data: any, regexRules?: Record<string, RegExp | string>): ValidationResult;
export declare function validate(opts: ValidateBody): ValidationResult;
/** Converts string query/path values to the types declared in the schema. */
export declare function coerceBySchema(schema: ValidationSchema, data: Record<string, any>): Record<string, any>;
export declare function validateQuery(schema: ValidationSchema, regexRules?: Record<string, RegExp | string>, opts?: ValidationMiddlewareOptions): RouteHandler;
export declare function validateParams(schema: ValidationSchema, regexRules?: Record<string, RegExp | string>, opts?: ValidationMiddlewareOptions): RouteHandler;
export declare function validateBody(schema: ValidationSchema, regexRules?: Record<string, RegExp | string>): RouteHandler;
