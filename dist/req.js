import { randomUUID } from "crypto";
import path from "path";
import { URL } from "url";
import { getContentType, getRawBody } from "./body-utils.js";
import { createChain } from "./chain.js";
import { parseCookies, resolveRequestInfo } from "./helpers.js";
import { isEnded, safe404, safe408, safe500 } from "./safe.js";
import { extractParams, getMiddlewares, matchMiddleware, refreshParams, } from "./middleware.js";
import { FFResponse } from "./res.js";
import { coerceBySchema, validate, validateData } from "./valid.js";
function hasControlCharacters(value) {
    for (const char of value) {
        const code = char.codePointAt(0);
        if (code < 0x20 || code === 0x7f)
            return true;
    }
    return false;
}
function decodePath(path) {
    try {
        return decodeURIComponent(path);
    }
    catch {
        return path.replace(/(?:%[0-9A-Fa-f]{2})+/g, sequence => {
            try {
                return decodeURIComponent(sequence);
            }
            catch {
                return sequence;
            }
        });
    }
}
export function handleRequest(req, res, FF, reRoute = false) {
    if (!reRoute) {
        Object.setPrototypeOf(res, FFResponse.prototype);
        req.FF = FF;
        res.FF = FF;
    }
    const { logger } = FF;
    try {
        const [urlPath, params] = (req.url || "").split("?");
        const normalizedTarget = (urlPath || "/")
            .replaceAll("\\", "/")
            .replace(/\/{2,}/g, "/");
        const parsedUrl = new URL(normalizedTarget + (params ? `?${params}` : ""), "http://localhost");
        const decodedPath = decodePath(parsedUrl.pathname || "/");
        if (hasControlCharacters(decodedPath))
            throw new Error("Invalid control characters in path");
        req.path = path.posix.normalize(decodedPath.replaceAll("\\", "/"));
        req.query = Object.fromEntries(parsedUrl.searchParams);
        req.cookies = parseCookies(req.headers.cookie || "");
    }
    catch (e) {
        logger.error(`Error parsing request (${req.url}): ${e}`);
        res.status(400).end("400: Bad request");
        return;
    }
    const requestInfo = resolveRequestInfo(req, FF.config.proxy);
    req.socketIp = requestInfo.socketIp;
    req.ip = requestInfo.ip;
    req.isProxied = requestInfo.isProxied;
    req.protocol = requestInfo.protocol;
    req.secure = requestInfo.protocol === "https";
    req.params = {};
    req.valid = (schema, regexRules) => validate({
        schema,
        data: req.body,
        regexRules,
        isBodyParsed: req.isBodyParsed,
    });
    req.validQuery = (schema, regexRules, opts = {}) => {
        if (opts.coerce !== false)
            coerceBySchema(schema, req.query);
        return validateData(schema, req.query, regexRules);
    };
    req.validParams = (schema, regexRules, opts = {}) => {
        if (opts.coerce !== false)
            coerceBySchema(schema, req.params);
        return validateData(schema, req.params, regexRules);
    };
    req.reRoute = fn => {
        fn(req);
        handleRequest(req, res, FF, true);
    };
    req.header = (name) => req.headers[name.toLowerCase()] || "";
    req.isBodyParsed = false;
    if (FF.config.xRequestId !== "disable") {
        if (req.headers["x-request-id"]) {
            req.id = req.headers["x-request-id"];
            res.setHeader("x-request-id", req.id);
        }
        else if (FF.config.xRequestId === "auto") {
            req.id = randomUUID();
            res.setHeader("x-request-id", req.id);
        }
    }
    const logUrl = (req.url || "").replace(/([?&]pass=)[^&]*/i, "$1***");
    if (FF.config.accessLog) {
        const startedAt = Date.now();
        res.once("finish", () => {
            logger.info(`${req.method} ${logUrl} ${res.statusCode} ${Date.now() - startedAt}ms` +
                (req.id ? ` [${req.id}]` : ""));
        });
    }
    logger.info(`Incoming request: ${req.method} ${logUrl}` +
        (req.id ? ` [${req.id}]` : ""));
    const middlewaresPath = req.path + "/";
    const middlewares = getMiddlewares(FF.middlewares, middlewaresPath.replace(/\/+/g, "/"));
    const matchedTypeMiddlewares = middlewares.filter(middleware => middleware.method === req.method.toLowerCase() ||
        middleware.method === "all");
    const matchedMiddlewares = matchMiddleware(req.path, matchedTypeMiddlewares);
    logger.debug("Matched middlewares: " +
        matchedMiddlewares.map(middleware => middleware.path).join(", "));
    if (matchedMiddlewares.length === 0) {
        safe404(req, res);
        return;
    }
    let started = 0;
    const next = createChain(req, res, matchedMiddlewares, {
        start(middleware) {
            logger.debug(`Executing middleware ${++started} of ${matchedMiddlewares.length} matched for path [${middleware.path}]`);
            req.params = refreshParams(req.params, extractParams(middleware.path, req.path));
            req.middleware = middleware;
        },
        result(result) {
            if (typeof result === "string") {
                return res.end(result);
            }
            else if (typeof result === "object") {
                if (result instanceof FFResponse)
                    return res.end();
                return res.json(result);
            }
        },
        error(err, middleware) {
            logger.error(`Unhandled error in middleware for path [${middleware.path}]:`, err.stack || err);
            safe500(err, req, res, middleware);
        },
        exhausted() {
            safe404(req, res);
        },
    });
    const hasCustomParserEndpoint = matchedMiddlewares.some(middleware => middleware.customParser);
    if (hasCustomParserEndpoint) {
        logger.debug("Executing custom parser endpoint");
        req.body = {};
        void next();
        return;
    }
    if (req.method === "GET" ||
        req.method === "HEAD" ||
        req.method === "OPTIONS") {
        logger.debug("Method does not require body. Executing middlewares");
        req.body = {};
        void next();
        return;
    }
    if (reRoute) {
        logger.debug("Re-route. Executing middlewares");
        void next();
        return;
    }
    req.body = {};
    const ct = getContentType(req);
    let entry = ct ? FF.bodyParsers[ct] : undefined;
    if (!ct && FF.config.defaultBodyParser === "json") {
        entry = FF.bodyParsers["application/json"];
    }
    if (!entry) {
        if (ct) {
            logger.debug(`No body parser found for content-type ${ct}. Executing middlewares`);
        }
        else {
            logger.debug("No content-type. Executing middlewares");
        }
        void next();
        return;
    }
    logger.debug(`Executing body parser for content-type: ${ct ?? "default (json)"}`);
    getRawBody(req, res, entry.limit, FF.config.bodyTimeout)
        .then(async (rawBody) => {
        try {
            req.body = (await entry.parse(rawBody, req, res)) ?? {};
            req.isBodyParsed = true;
        }
        catch (err) {
            if (!isEnded(res))
                req.body = {};
        }
        void next();
    })
        .catch((err) => {
        if (isEnded(res))
            return;
        if (err?.statusCode === 408) {
            safe408(req, res);
            if (!res.writableEnded)
                res.end();
            return;
        }
        req.body = {};
        void next();
    });
}
