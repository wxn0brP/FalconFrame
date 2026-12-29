import { SSEManager } from "./sse.js";
import { Method, Middleware, OpenApiRouteMeta, RouteHandler, StaticFileOptions, StaticServeOptions } from "./types.js";
export type MiddlewareFn = RouteHandler | Router | {
    getRouteHandler(): RouteHandler;
};
export declare class Router {
    middlewares: Middleware[];
    sseManagers: Set<SSEManager>;
    isApi: boolean;
    addRoute(method: Method, path: string, ...handlers: RouteHandler[]): number;
    use(path?: string | MiddlewareFn, middlewareFn?: MiddlewareFn, method?: Method): this;
    get(path: string, ...handlers: RouteHandler[]): this;
    post(path: string, ...handlers: RouteHandler[]): this;
    put(path: string, ...handlers: RouteHandler[]): this;
    delete(path: string, ...handlers: RouteHandler[]): this;
    patch(path: string, ...handlers: RouteHandler[]): this;
    all(path: string, ...handlers: RouteHandler[]): this;
    static(dirPath: string, opts?: StaticServeOptions): this;
    static(apiPath: string, dirPath: string, opts?: StaticServeOptions): this;
    file(routePath: string, filePath: string, opts?: StaticFileOptions): this;
    sse(path: string, ...handlers: RouteHandler[]): SSEManager;
    customParser(path: string, handler: RouteHandler, method?: Method): this;
    /** Attach OpenAPI metadata to a route. Returns true when the route was found. */
    describe(method: Method, path: string, meta: OpenApiRouteMeta): boolean;
    router(path?: string, opts?: {
        api?: boolean;
    }): Router;
}
