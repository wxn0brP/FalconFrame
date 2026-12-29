export function matchMiddleware(url, middlewares) {
    const matchedMiddlewares = [];
    url = url.replace(/\/$/, "");
    for (const middleware of middlewares) {
        const cleanedMiddleware = middleware.path.replace(/\/$/, "");
        if (middleware.use && !cleanedMiddleware.includes(":")) {
            if (url.startsWith(cleanedMiddleware)) {
                matchedMiddlewares.push(middleware);
            }
        }
        else if (cleanedMiddleware === "*") {
            matchedMiddlewares.push(middleware);
        }
        else if (cleanedMiddleware.endsWith("/*")) {
            const prefix = cleanedMiddleware.slice(0, -2);
            if (url.startsWith(prefix)) {
                matchedMiddlewares.push(middleware);
            }
        }
        else if (cleanedMiddleware.includes(":")) {
            const middlewareParts = cleanedMiddleware.split("/");
            const urlParts = url.split("/");
            if (middlewareParts.length !== urlParts.length) {
                continue;
            }
            let matches = true;
            for (let i = 0; i < middlewareParts.length; i++) {
                if (middlewareParts[i].startsWith(":")) {
                    // continue;
                }
                else if (middlewareParts[i] !== urlParts[i]) {
                    matches = false;
                    break;
                }
            }
            if (matches) {
                matchedMiddlewares.push(middleware);
            }
        }
        else {
            if (url === cleanedMiddleware) {
                matchedMiddlewares.push(middleware);
            }
        }
    }
    return matchedMiddlewares;
}
export function getMiddlewares(middlewares, matchUrl, basePath = "") {
    const result = [];
    for (const middleware of middlewares) {
        const midPath = (middleware.path || "").replace(/\/+$/, "");
        const fullPath = (basePath + "/" + midPath).replace(/\/+/g, "/");
        const matches = matchUrl === fullPath ||
            (middleware.use && matchUrl.startsWith(fullPath)) ||
            fullPath.includes(":") ||
            fullPath.includes("*") ||
            matchUrl.startsWith(fullPath + "/");
        if (!matches)
            continue;
        if (middleware.router) {
            const nested = getMiddlewares(middleware.router, matchUrl, fullPath);
            if (middleware.api) {
                result.push(...nested.map(m => m.api
                    ? m
                    : {
                        ...m,
                        api: true,
                    }));
            }
            else {
                result.push(...nested);
            }
        }
        else {
            result.push({
                ...middleware,
                path: fullPath,
            });
        }
    }
    return result;
}
/** Keeps coerced parameter values while refreshing the rest for the next middleware. */
export function refreshParams(current, extracted) {
    const result = {
        ...extracted,
    };
    for (const key in extracted) {
        if (typeof current[key] === "string" || current[key] === undefined)
            continue;
        result[key] = current[key];
    }
    return result;
}
export function extractParams(routePath, requestPath) {
    const params = {};
    if (!routePath.includes(":"))
        return params;
    const routeParts = routePath.split("/");
    const pathParts = requestPath.split("/");
    for (let i = 0; i < routeParts.length; i++) {
        if (routeParts[i].startsWith(":")) {
            params[routeParts[i].slice(1)] = pathParts[i];
        }
    }
    return params;
}
