import { Middleware } from "./types.js";
export declare function matchMiddleware(url: string, middlewares: Middleware[]): Middleware[];
export declare function getMiddlewares(middlewares: Middleware[], matchUrl: string, basePath?: string): Middleware[];
/** Keeps coerced parameter values while refreshing the rest for the next middleware. */
export declare function refreshParams(current: Record<string, any>, extracted: Record<string, string>): Record<string, any>;
export declare function extractParams(routePath: string, requestPath: string): Record<string, string>;
