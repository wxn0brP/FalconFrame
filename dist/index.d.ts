import { Logger } from "@wxn0brp/lucerna-log";
import http from "http";
import https from "https";
import { type ResolvedConfig } from "./config.js";
import { ErrorHandlers } from "./error-handlers.js";
import { Lifecycle, type CloseOptions } from "./lifecycle.js";
import { renderHTML } from "./render.js";
import { TemplateRegistry, type TemplatePackInit, type TemplatePackOptions } from "./template-packs.js";
import { FFResponse } from "./res.js";
import { Router } from "./router.js";
import type { BeforeHandleRequest, BodyParserEntry, CombinedVars, DebugOptions, EngineCallback, ErrorHandler, FFOpts, FFRequest, FinalHandler, ListenAddress, OpenApiOptions, ParseBodyFunction, RouteHandler, StandardBodyParserOptions, ValidationErrorFormatter } from "./types.js";
export declare class FalconFrame<Vars extends Record<string, any> = {}> extends Router {
    logger: Logger;
    httpsServer?: https.Server;
    bodyParsers: Record<string, BodyParserEntry>;
    vars: CombinedVars<Vars>;
    opts: FFOpts;
    config: ResolvedConfig;
    engines: Record<string, EngineCallback>;
    templatePacks: TemplateRegistry;
    _debug?: {
        path: string;
        pass: string;
        generated: boolean;
        enabled?: boolean;
    };
    errorHandlers: ErrorHandlers;
    lifecycle: Lifecycle;
    shutdownHooks: (() => any)[];
    httpServer?: http.Server;
    constructor(opts?: Partial<FFOpts>);
    addBodyParser(contentType: string, parser: ParseBodyFunction, opts?: StandardBodyParserOptions): this;
    listen(port: ListenAddress, callback?: (() => void) | boolean, beforeHandleRequest?: BeforeHandleRequest): http.Server<typeof http.IncomingMessage, typeof http.ServerResponse>;
    private printDebugUrl;
    /**
     * Mount the debug panel. Without an explicit `pass` a random token is
     * generated and printed together with the URL on `listen()`.
     */
    debug(opts?: DebugOptions): this;
    getApp(beforeHandleRequest?: BeforeHandleRequest): (req: any, res: any) => Promise<void>;
    engine(ext: string, callback: EngineCallback): this;
    /** Register an npm template pack (or an inline pack) with templates, layouts, and partials. */
    useTemplatePack(pack: string | TemplatePackInit, opts?: TemplatePackOptions): this;
    /** Build an OpenAPI 3.0.3 document from registered routes and validation schemas. */
    openapi(opts?: OpenApiOptions): {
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
    /** Mount a GET endpoint that serves the OpenAPI document. */
    serveOpenApi(opts?: OpenApiOptions): this;
    setVar<K extends keyof CombinedVars<Vars>>(key: K, value: CombinedVars<Vars>[K]): this;
    set<K extends keyof CombinedVars<Vars>>(key: K, value: CombinedVars<Vars>[K]): this;
    getVar<K extends keyof CombinedVars<Vars>>(key: K): CombinedVars<Vars>[K];
    /**
     * Sets the allowed origins for CORS.
     * This method is a shortcut that simplifies CORS configuration
     * without needing to manually create and register a plugin.
     * @param [origin] - An array of allowed origins. (default: ["*"])
     * @example
     * app.setOrigin(["http://example.com", "https://example.com"]);
     */
    setOrigin(origin?: string[] | string): void;
    /**
     * Listens to the specified port, or the environment variable PORT if available.
     * HTTPS starts as an additional server when `HTTPS_KEY` and `HTTPS_CERT` are set,
     * on `HTTPS_PORT` (default 443).
     * @param port - Port, `host:port`, `[::1]:port`, `[::]:port`, or `{ host, port }`.
     * @returns The HTTP server object. The HTTPS server is available as `httpsServer`.
     */
    l(port: ListenAddress): http.Server<typeof http.IncomingMessage, typeof http.ServerResponse>;
    get isShuttingDown(): boolean;
    /** Register a cleanup callback invoked when `close()` starts. */
    onShutdown(fn: () => any): this;
    /** Stop accepting requests and wait for in-flight ones to finish. */
    close(opts?: CloseOptions): Promise<void>;
    /** @deprecated use `app.errorHandlers.set400Formatter` */
    set400Formatter(formatter: ValidationErrorFormatter): void;
    /** @deprecated use `app.errorHandlers.set404` */
    set404(handler: FinalHandler): void;
    /** @deprecated use `app.errorHandlers.set413` */
    set413(handler: FinalHandler): void;
    /** @deprecated use `app.errorHandlers.set408` */
    set408(handler: FinalHandler): void;
    /** @deprecated use `app.errorHandlers.set500` */
    set500(handler: ErrorHandler): void;
}
export default FalconFrame;
export { compression, compressionMiddleware } from "./compress.js";
export { createDebug, generateDebugToken } from "./debug.js";
export type { DebugOptions } from "./debug.js";
export { OfflineEngine } from "./engine.js";
export type { OfflineRequest, OfflineResponse } from "./engine.js";
export { TemplateRegistry } from "./template-packs.js";
export type { TemplatePack, TemplatePackInit, TemplatePackOptions, } from "./template-packs.js";
export { ErrorHandlers } from "./error-handlers.js";
export * as Helpers from "./helpers.js";
export { resolveHTTPSConfig } from "./https.js";
export type { CloseOptions } from "./lifecycle.js";
export { buildOpenApi } from "./openapi.js";
export type { CoercedValue, CompressionOptions, ListenAddress, FFOpts as Opts, OpenApiOptions, OpenApiRouteMeta, ProxyMode, ValidationMeta, ValidationMiddlewareOptions, ValidationResult, ValidationSchema, ValidatorFunction, } from "./types.js";
export { coerceBySchema, validateBody, validateData, validateParams, validateQuery, } from "./valid.js";
export { FFRequest, FFResponse, FinalHandler, renderHTML, RouteHandler, Router, };
