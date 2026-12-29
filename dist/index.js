import { Logger } from "@wxn0brp/lucerna-log";
import http from "http";
import https from "https";
import * as bodyParser from "./body.js";
import { parseLimit } from "./body-utils.js";
import { isDebugEnabled, resolveConfig } from "./config.js";
import { createCORS } from "./cors.js";
import { buildOpenApi } from "./openapi.js";
import { createDebug, generateDebugToken } from "./debug.js";
import { ErrorHandlers } from "./error-handlers.js";
import { formatListenHost, parseListenTarget } from "./helpers.js";
import { Lifecycle } from "./lifecycle.js";
import { resolveHTTPSConfig } from "./https.js";
import { renderHTML } from "./render.js";
import { handleRequest } from "./req.js";
import { loadTemplatePack, TemplateRegistry, } from "./template-packs.js";
import { FFResponse } from "./res.js";
import { Router } from "./router.js";
import { isEnded } from "./safe.js";
export class FalconFrame extends Router {
    logger;
    httpsServer;
    bodyParsers = {};
    vars = {};
    opts = {};
    config;
    engines = {};
    templatePacks = new TemplateRegistry();
    _debug;
    errorHandlers = new ErrorHandlers();
    lifecycle = new Lifecycle();
    shutdownHooks = [];
    httpServer;
    constructor(opts = {}) {
        super();
        const loggerOpts = opts?.loggerOpts || {};
        this.logger = new Logger({
            loggerName: "falcon-frame",
            ...loggerOpts,
        });
        this.opts = {
            bodyLimit: "10m",
            ...opts,
        };
        this.config = resolveConfig(this.opts);
        const dp = this.config.disableParser || {};
        const isBun = !!globalThis.Bun;
        const bunOnly = new Set([
            "json5",
            "yaml",
            "toml",
        ]);
        const untrusted = new Set([
            "json5",
            "yaml",
            "toml",
        ]);
        const parsers = {
            json: {
                fn: bodyParser.json,
                ct: "application/json",
            },
            urlencoded: {
                fn: bodyParser.urlencoded,
                ct: "application/x-www-form-urlencoded",
            },
            json5: {
                fn: bodyParser.json5,
                ct: "application/json5",
            },
            yaml: {
                fn: bodyParser.yaml,
                ct: "application/yaml",
            },
            toml: {
                fn: bodyParser.toml,
                ct: "application/toml",
            },
            text: {
                fn: bodyParser.text,
                ct: "text/plain",
            },
        };
        for (const [key, { fn, ct }] of Object.entries(parsers)) {
            if (dp[key])
                continue;
            if (untrusted.has(key) && !this.config.untrustedBodyParsers)
                continue;
            if (bunOnly.has(key) && !isBun)
                continue;
            this.addBodyParser(ct, fn);
        }
        this.engine(".html", (path, data, callback, FF, opts) => {
            try {
                const content = renderHTML({
                    templatePath: path,
                    data,
                    FF,
                    layout: opts?.layout,
                    blocks: opts?.blocks,
                    includes: opts?.includes,
                    forceLayout: opts?.forceLayout,
                    forceNoLayout: opts?.forceNoLayout,
                });
                callback(null, content);
            }
            catch (e) {
                callback(e);
            }
        });
    }
    addBodyParser(contentType, parser, opts = {}) {
        this.bodyParsers[contentType] = {
            parse: parser,
            limit: opts.limit !== undefined
                ? parseLimit(opts.limit)
                : this.config.bodyLimit,
        };
        return this;
    }
    listen(port, callback, beforeHandleRequest) {
        const server = http.createServer(this.getApp(beforeHandleRequest));
        this.httpServer = server;
        this.lifecycle.track(server);
        const { host = "", port: parsedPort } = parseListenTarget(port);
        let printUrl = false;
        if (typeof callback === "boolean") {
            printUrl = callback;
            callback = () => { };
        }
        const cb = callback || (() => { });
        server.listen(parsedPort, host || "::", () => {
            const address = server.address();
            const actualPort = address && typeof address === "object" ? address.port : parsedPort;
            if (printUrl) {
                const shownHost = host ? formatListenHost(host) : "localhost";
                console.log(`[FF] Server running on http://${shownHost}:${actualPort}`);
            }
            this.printDebugUrl("http", host, actualPort);
            cb();
        });
        return server;
    }
    printDebugUrl(scheme, host, port) {
        if (!this._debug || !isDebugEnabled(this._debug.enabled))
            return;
        const urlHost = host && host !== "0.0.0.0" && host !== "::"
            ? formatListenHost(host)
            : "localhost";
        const token = this._debug.generated ? `?pass=${this._debug.pass}` : "";
        console.log(`[FF] Debug panel: ${scheme}://${urlHost}:${port}${this._debug.path}${token}`);
    }
    /**
     * Mount the debug panel. Without an explicit `pass` a random token is
     * generated and printed together with the URL on `listen()`.
     */
    debug(opts = {}) {
        const resolved = this.config.debug;
        const path = opts.path ?? opts.url ?? resolved.path;
        const explicitPass = opts.pass ?? resolved.pass ?? process.env.FF_DEBUG_PASS;
        const pass = explicitPass ?? generateDebugToken();
        const enabled = opts.enabled ?? resolved.enabled;
        this._debug = {
            path,
            pass,
            generated: !explicitPass,
            enabled,
        };
        this.use(createDebug({
            ...opts,
            path,
            pass,
        }, resolved));
        return this;
    }
    getApp(beforeHandleRequest) {
        return async (req, res) => {
            if (beforeHandleRequest) {
                const result = await beforeHandleRequest(req, res);
                if (result || isEnded(res))
                    return;
            }
            handleRequest(req, res, this);
        };
    }
    engine(ext, callback) {
        if (ext[0] !== ".")
            ext = "." + ext;
        this.engines[ext] = callback;
        return this;
    }
    /** Register an npm template pack (or an inline pack) with templates, layouts, and partials. */
    useTemplatePack(pack, opts = {}) {
        this.templatePacks.register(loadTemplatePack(pack, opts));
        return this;
    }
    /** Build an OpenAPI 3.0.3 document from registered routes and validation schemas. */
    openapi(opts = {}) {
        return buildOpenApi(this.middlewares, opts);
    }
    /** Mount a GET endpoint that serves the OpenAPI document. */
    serveOpenApi(opts = {}) {
        const { path = "/openapi.json", ...docOpts } = opts;
        this.get(path, () => this.openapi(docOpts));
        return this;
    }
    setVar(key, value) {
        this.vars[key] = value;
        return this;
    }
    set(key, value) {
        return this.setVar(key, value);
    }
    getVar(key) {
        return this.vars[key];
    }
    /**
     * Sets the allowed origins for CORS.
     * This method is a shortcut that simplifies CORS configuration
     * without needing to manually create and register a plugin.
     * @param [origin] - An array of allowed origins. (default: ["*"])
     * @example
     * app.setOrigin(["http://example.com", "https://example.com"]);
     */
    setOrigin(origin = "*") {
        this.use(createCORS(Array.isArray(origin)
            ? origin
            : [
                origin,
            ]));
    }
    /**
     * Listens to the specified port, or the environment variable PORT if available.
     * HTTPS starts as an additional server when `HTTPS_KEY` and `HTTPS_CERT` are set,
     * on `HTTPS_PORT` (default 443).
     * @param port - Port, `host:port`, `[::1]:port`, `[::]:port`, or `{ host, port }`.
     * @returns The HTTP server object. The HTTPS server is available as `httpsServer`.
     */
    l(port) {
        const server = this.listen(+process.env.PORT || port, true);
        const httpsConfig = resolveHTTPSConfig();
        if (!httpsConfig)
            return server;
        this.httpsServer = https.createServer(httpsConfig.options, this.getApp());
        this.lifecycle.track(this.httpsServer);
        this.httpsServer.listen(httpsConfig.port, "::", () => {
            const address = this.httpsServer?.address();
            const actualPort = address && typeof address === "object"
                ? address.port
                : httpsConfig.port;
            console.log(`[FF] Server running on https://localhost:${actualPort}`);
            this.printDebugUrl("https", "::", actualPort);
        });
        return server;
    }
    get isShuttingDown() {
        return this.lifecycle.isShuttingDown;
    }
    /** Register a cleanup callback invoked when `close()` starts. */
    onShutdown(fn) {
        this.shutdownHooks.push(fn);
        return this;
    }
    /** Stop accepting requests and wait for in-flight ones to finish. */
    close(opts = {}) {
        return this.lifecycle.close({
            timeout: opts.timeout ?? this.config.shutdownTimeout,
        }, async () => {
            for (const hook of this.shutdownHooks)
                await hook();
            for (const manager of this.sseManagers)
                manager.disconnectAll();
        });
    }
    /** @deprecated use `app.errorHandlers.set400Formatter` */
    set400Formatter(formatter) {
        this.errorHandlers.set400Formatter(formatter);
    }
    /** @deprecated use `app.errorHandlers.set404` */
    set404(handler) {
        this.errorHandlers.set404(handler);
    }
    /** @deprecated use `app.errorHandlers.set413` */
    set413(handler) {
        this.errorHandlers.set413(handler);
    }
    /** @deprecated use `app.errorHandlers.set408` */
    set408(handler) {
        this.errorHandlers.set408(handler);
    }
    /** @deprecated use `app.errorHandlers.set500` */
    set500(handler) {
        this.errorHandlers.set500(handler);
    }
}
export default FalconFrame;
export { compression, compressionMiddleware } from "./compress.js";
export { createDebug, generateDebugToken } from "./debug.js";
export { OfflineEngine } from "./engine.js";
export { TemplateRegistry } from "./template-packs.js";
export { ErrorHandlers } from "./error-handlers.js";
export * as Helpers from "./helpers.js";
export { resolveHTTPSConfig } from "./https.js";
export { buildOpenApi } from "./openapi.js";
export { coerceBySchema, validateBody, validateData, validateParams, validateQuery, } from "./valid.js";
export { FFResponse, renderHTML, Router, };
