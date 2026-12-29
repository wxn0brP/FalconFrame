import { collectValidationMeta, setRouteMeta } from "./openapi.js";
import { SSEManager } from "./sse.js";
import { handleSingleFile, handleStaticFiles } from "./static.js";
export class Router {
    middlewares = [];
    sseManagers = new Set();
    isApi = true;
    addRoute(method, path, ...handlers) {
        const handler = handlers.pop();
        const validation = collectValidationMeta(handlers);
        handlers.forEach(middleware => this.middlewares.push({
            path,
            method,
            middleware,
            route: true,
        }));
        const entry = {
            path,
            middleware: handler,
            method,
        };
        if (validation.length)
            entry.validation = validation;
        return this.middlewares.push(entry);
    }
    use(path = "/", middlewareFn, method = "all") {
        if (typeof path !== "string") {
            middlewareFn = path;
            path = "/";
        }
        const middleware = {
            path,
            method,
            middleware: null,
            use: true,
        };
        if (middlewareFn instanceof Router) {
            if (middlewareFn.isApi)
                middleware.api = true;
            middlewareFn.sseManagers = this.sseManagers;
            middleware.router = middlewareFn.middlewares;
        }
        else if ("getRouteHandler" in middlewareFn) {
            middleware.middleware = middlewareFn.getRouteHandler();
        }
        else {
            middleware.middleware = middlewareFn;
        }
        this.middlewares.push(middleware);
        return this;
    }
    get(path, ...handlers) {
        this.addRoute("get", path, ...handlers);
        return this;
    }
    post(path, ...handlers) {
        this.addRoute("post", path, ...handlers);
        return this;
    }
    put(path, ...handlers) {
        this.addRoute("put", path, ...handlers);
        return this;
    }
    delete(path, ...handlers) {
        this.addRoute("delete", path, ...handlers);
        return this;
    }
    patch(path, ...handlers) {
        this.addRoute("patch", path, ...handlers);
        return this;
    }
    all(path, ...handlers) {
        this.addRoute("all", path, ...handlers);
        return this;
    }
    static(apiPathOrDir, dirOrOpts, maybeOpts = {}) {
        let apiPath = apiPathOrDir;
        let dirPath;
        let opts;
        if (typeof dirOrOpts === "string") {
            dirPath = dirOrOpts;
            opts = maybeOpts;
        }
        else {
            dirPath = apiPathOrDir;
            apiPath = "/";
            opts = dirOrOpts ?? {};
        }
        if (dirPath === "/")
            throw new Error("Cannot serve root directory");
        this.use(apiPath, handleStaticFiles(dirPath, opts));
        return this;
    }
    file(routePath, filePath, opts = {}) {
        this.use(routePath, handleSingleFile(filePath, opts));
        return this;
    }
    sse(path, ...handlers) {
        const lastHandler = handlers.pop() || (() => { });
        const manager = new SSEManager();
        this.sseManagers.add(manager);
        handlers.push(manager.getMiddleware(lastHandler));
        this.addRoute("get", path, ...handlers);
        return manager;
    }
    customParser(path, handler, method = "post") {
        const index = this.addRoute(method, path, handler);
        this.middlewares[index - 1].customParser = true;
        return this;
    }
    /** Attach OpenAPI metadata to a route. Returns true when the route was found. */
    describe(method, path, meta) {
        return setRouteMeta(this.middlewares, method, path, meta);
    }
    router(path = "/", opts = {}) {
        const router = new Router();
        router.isApi = opts.api ?? true;
        router.sseManagers = this.sseManagers;
        this.use(path, router);
        return router;
    }
}
