import fs from "fs";
import path from "path";
import { ensureLeadingDot, streamFile } from "./helpers.js";
import { safe404 } from "./safe.js";
import { getContentType } from "./encoding.js";
const WELL_KNOWN = ".well-known";
const COMPOSITION_KEYS = [
    "layout",
    "blocks",
    "includes",
    "forceLayout",
    "forceNoLayout",
];
function pageRenderOptions(opts, relativePath) {
    if (!opts)
        return undefined;
    if (COMPOSITION_KEYS.some(key => key in opts))
        return opts;
    const byPage = opts;
    return {
        ...byPage["*"],
        ...byPage[relativePath],
    };
}
function normalizeMount(apiPath) {
    const trimmed = apiPath.replace(/\/+$/, "");
    return trimmed === "" ? "/" : trimmed;
}
function relativeToMount(mount, requestPath) {
    if (mount === "/")
        return requestPath;
    if (requestPath === mount)
        return "/";
    if (!requestPath.startsWith(`${mount}/`))
        return null;
    return requestPath.slice(mount.length);
}
function encodePath(path) {
    return path.split("/").map(encodeURIComponent).join("/");
}
function isAllowedRelative(relative, dotfiles) {
    const segments = relative.split("/").filter(Boolean);
    for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        if (segment === "." || segment === "..")
            return false;
        if (segment.includes("\\") || segment.includes("\0"))
            return false;
        if (process.platform === "win32" && segment.includes(":"))
            return false;
        if (dotfiles)
            continue;
        if (!segment.startsWith("."))
            continue;
        if (i === 0 && segment === WELL_KNOWN)
            continue;
        return false;
    }
    return true;
}
export function handleSingleFile(filePath, opts) {
    opts = {
        utf8: true,
        etag: true,
        errorIfFileNotFound: true,
        ...opts,
    };
    if (opts.errorIfFileNotFound && !fs.existsSync(filePath))
        throw new Error(`File ${filePath} does not exist`);
    return (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD")
            return next();
        let stats;
        try {
            stats = fs.statSync(filePath);
        }
        catch (e) {
            safe404(req, res);
            return;
        }
        if (opts.etag) {
            const etag = `W/"${stats.size}-${stats.mtime.getTime()}"`;
            if (req.headers["if-none-match"] === etag) {
                res.status(304).end();
                return;
            }
            res.setHeader("ETag", etag);
        }
        res.ct(getContentType(filePath, opts.utf8));
        res.setHeader("Content-Length", stats.size);
        if (req.method === "HEAD") {
            res.end();
            return;
        }
        streamFile(res, filePath);
    };
}
export function handleStaticFiles(dirPath, opts) {
    opts = {
        utf8: true,
        render: true,
        renderData: {},
        etag: true,
        errorIfDirNotFound: true,
        dotfiles: false,
        ...opts,
    };
    const roots = [
        dirPath,
        ...(opts.roots || []),
    ].map(root => path.resolve(root));
    if (opts.errorIfDirNotFound) {
        for (const root of roots) {
            if (!fs.existsSync(root)) {
                throw new Error(`Directory ${root} does not exist`);
            }
        }
    }
    const serveFile = (req, res, filePath, stats, root) => {
        if (opts.render) {
            const defaultRenderer = res.FF.getVar("view engine");
            const renderStatement = (defaultRenderer &&
                filePath.endsWith(ensureLeadingDot(defaultRenderer))) ||
                (!opts.notRenderHtml && filePath.endsWith(".html"));
            if (renderStatement) {
                const relativePath = path
                    .relative(root, filePath)
                    .replaceAll(path.sep, "/")
                    .replace(/\.html$/, "");
                res.render(filePath, opts.renderData?.[relativePath] || {}, {
                    notUseViews: true,
                    ...pageRenderOptions(opts.renderOptions, relativePath),
                });
                return true;
            }
        }
        if (opts.etag) {
            const etag = `W/"${stats.size}-${stats.mtime.getTime()}"`;
            if (req.headers["if-none-match"] === etag) {
                res.status(304).end();
                return true;
            }
            res.setHeader("ETag", etag);
        }
        res.ct(getContentType(filePath, opts.utf8));
        res.setHeader("Content-Length", stats.size);
        if (req.method === "HEAD") {
            res.end();
            return true;
        }
        streamFile(res, filePath);
        return true;
    };
    return (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD")
            return next();
        const mount = normalizeMount(req.middleware.path);
        const relative = relativeToMount(mount, req.path);
        if (relative === null)
            return next();
        if (!isAllowedRelative(relative, !!opts.dotfiles))
            return next();
        for (const root of roots) {
            const filePath = path.resolve(root, `.${relative === "/" ? "" : relative}`);
            const rel = path.relative(root, filePath);
            if (rel === ".." ||
                rel.startsWith(`..${path.sep}`) ||
                path.isAbsolute(rel))
                continue;
            try {
                const stats = fs.statSync(filePath);
                if (stats.isFile()) {
                    return serveFile(req, res, filePath, stats, root);
                }
                if (stats.isDirectory()) {
                    const indexPath = path.join(filePath, "index.html");
                    try {
                        const indexStats = fs.statSync(indexPath);
                        if (indexStats.isFile()) {
                            if (!req.path.endsWith("/")) {
                                res.redirect(`${encodePath(req.path)}/`);
                                return true;
                            }
                            return serveFile(req, res, indexPath, indexStats, root);
                        }
                    }
                    catch (e) {
                        /* index.html not found, do nothing */
                    }
                }
            }
            catch (e) {
                /* file/dir not found, proceed to check for .html */
            }
            try {
                const htmlPath = filePath + ".html";
                const htmlStats = fs.statSync(htmlPath);
                if (htmlStats.isFile())
                    return serveFile(req, res, htmlPath, htmlStats, root);
            }
            catch (e) {
                /* .html file not found, try next root */
            }
        }
        next();
    };
}
