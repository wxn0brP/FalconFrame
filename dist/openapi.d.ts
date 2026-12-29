import type { Method, Middleware, OpenApiOptions, OpenApiRouteMeta, ValidationMeta } from "./types.js";
export declare function buildOpenApi(middlewares: Middleware[], opts?: OpenApiOptions): {
    openapi: string;
    info: {
        title: string;
        version: string;
        description?: string;
    };
    servers?: {
        url: string;
        description?: string;
    }[];
    paths: Record<string, Record<string, any>>;
};
export declare function setRouteMeta(middlewares: Middleware[], method: Method, path: string, meta: OpenApiRouteMeta): boolean;
export declare function collectValidationMeta(middlewares: any[]): ValidationMeta[];
