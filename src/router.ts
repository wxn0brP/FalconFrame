import { collectValidationMeta, setRouteMeta } from "./openapi";
import { SSEManager } from "./sse";
import { handleSingleFile, handleStaticFiles } from "./static";
import {
	Method,
	Middleware,
	OpenApiRouteMeta,
	RouteHandler,
	StaticFileOptions,
	StaticServeOptions,
} from "./types";

export type MiddlewareFn =
	| RouteHandler
	| Router
	| {
			getRouteHandler(): RouteHandler;
	  };

export class Router {
	middlewares: Middleware[] = [];
	sseManagers = new Set<SSEManager>();
	isApi = true;

	addRoute(method: Method, path: string, ...handlers: RouteHandler[]) {
		const handler = handlers.pop();
		const validation = collectValidationMeta(handlers);
		handlers.forEach(middleware =>
			this.middlewares.push({
				path,
				method,
				middleware,
				route: true,
			}),
		);
		const entry: Middleware = {
			path,
			middleware: handler,
			method,
		};
		if (validation.length) entry.validation = validation;
		return this.middlewares.push(entry);
	}

	use(
		path: string | MiddlewareFn = "/",
		middlewareFn?: MiddlewareFn,
		method: Method = "all",
	) {
		if (typeof path !== "string") {
			middlewareFn = path;
			path = "/";
		}

		const middleware: Middleware = {
			path,
			method,
			middleware: null,
			use: true,
		};

		if (middlewareFn instanceof Router) {
			if (middlewareFn.isApi) middleware.api = true;
			middlewareFn.sseManagers = this.sseManagers;
			middleware.router = middlewareFn.middlewares;
		} else if ("getRouteHandler" in middlewareFn) {
			middleware.middleware = middlewareFn.getRouteHandler();
		} else {
			middleware.middleware = middlewareFn;
		}

		this.middlewares.push(middleware);
		return this;
	}

	get(path: string, ...handlers: RouteHandler[]) {
		this.addRoute("get", path, ...handlers);
		return this;
	}

	post(path: string, ...handlers: RouteHandler[]) {
		this.addRoute("post", path, ...handlers);
		return this;
	}

	put(path: string, ...handlers: RouteHandler[]) {
		this.addRoute("put", path, ...handlers);
		return this;
	}

	delete(path: string, ...handlers: RouteHandler[]) {
		this.addRoute("delete", path, ...handlers);
		return this;
	}

	patch(path: string, ...handlers: RouteHandler[]) {
		this.addRoute("patch", path, ...handlers);
		return this;
	}

	all(path: string, ...handlers: RouteHandler[]) {
		this.addRoute("all", path, ...handlers);
		return this;
	}

	static(dirPath: string, opts?: StaticServeOptions): this;
	static(apiPath: string, dirPath: string, opts?: StaticServeOptions): this;
	static(
		apiPathOrDir: string,
		dirOrOpts?: string | StaticServeOptions,
		maybeOpts: StaticServeOptions = {},
	) {
		let apiPath = apiPathOrDir;
		let dirPath: string;
		let opts: StaticServeOptions;

		if (typeof dirOrOpts === "string") {
			dirPath = dirOrOpts;
			opts = maybeOpts;
		} else {
			dirPath = apiPathOrDir;
			apiPath = "/";
			opts = dirOrOpts ?? {};
		}

		if (dirPath === "/") throw new Error("Cannot serve root directory");
		this.use(apiPath, handleStaticFiles(dirPath, opts));
		return this;
	}

	file(routePath: string, filePath: string, opts: StaticFileOptions = {}) {
		this.use(routePath, handleSingleFile(filePath, opts));
		return this;
	}

	sse(path: string, ...handlers: RouteHandler[]) {
		const lastHandler = handlers.pop() || (() => {});

		const manager = new SSEManager();
		this.sseManagers.add(manager);
		handlers.push(manager.getMiddleware(lastHandler));

		this.addRoute("get", path, ...handlers);

		return manager;
	}

	customParser(path: string, handler: RouteHandler, method: Method = "post") {
		const index = this.addRoute(method, path, handler);
		this.middlewares[index - 1].customParser = true;
		return this;
	}

	/** Attach OpenAPI metadata to a route. Returns true when the route was found. */
	describe(method: Method, path: string, meta: OpenApiRouteMeta) {
		return setRouteMeta(this.middlewares, method, path, meta);
	}

	router(
		path: string = "/",
		opts: {
			api?: boolean;
		} = {},
	) {
		const router = new Router();
		router.isApi = opts.api ?? true;
		router.sseManagers = this.sseManagers;
		this.use(path, router);
		return router;
	}
}
