import fs from "fs";
import { createRequire } from "module";
import path from "path";
function isSafeRelative(rel) {
    if (!rel ||
        path.isAbsolute(rel) ||
        rel.includes("\\") ||
        rel.includes("\0") ||
        rel.includes(":"))
        return false;
    const segments = rel.split("/").filter(Boolean);
    return (segments.length > 0 && !segments.some(part => part === "." || part === ".."));
}
function joinSafe(base, rel, appendExt) {
    if (!isSafeRelative(rel))
        return null;
    const target = appendExt && !path.extname(rel) ? rel + appendExt : rel;
    const full = path.resolve(base, target);
    const check = path.relative(base, full);
    if (check.startsWith("..") || path.isAbsolute(check))
        return null;
    return full;
}
export function isPackSpecifier(spec) {
    const value = spec.trim();
    return (value.startsWith("@") || value.startsWith("npm:") || value.includes(":"));
}
export class TemplateRegistry {
    packs = new Map();
    _namespaces = new Map();
    register(pack) {
        const aliases = [
            ...new Set([
                pack.name,
                ...pack.aliases,
            ]),
        ];
        for (const alias of aliases) {
            if (this._namespaces.has(alias))
                throw new Error(`Template pack alias "${alias}" is already registered`);
        }
        this.packs.set(pack.name, pack);
        for (const alias of aliases)
            this._namespaces.set(alias, pack);
        return this;
    }
    get(key) {
        return this._namespaces.get(key);
    }
    get globalPacks() {
        return Array.from(this.packs.values()).filter(pack => pack.global);
    }
    get defaultData() {
        let merged = {};
        for (const pack of this.packs.values()) {
            if (pack.data)
                merged = {
                    ...merged,
                    ...pack.data,
                };
        }
        return merged;
    }
    /** Parse `@scope/pack/path`, `npm:pack/path`, or `alias:path`. */
    parse(spec) {
        let value = spec.trim();
        let forcedNpm = false;
        if (value.startsWith("npm:")) {
            value = value.slice(4);
            forcedNpm = true;
        }
        if (!value)
            return null;
        let packName;
        let rel;
        const colon = value.indexOf(":");
        if (colon !== -1) {
            const namespace = value.slice(0, colon);
            packName = this._namespaces.get(namespace)?.name;
            rel = value.slice(colon + 1);
        }
        else if (value.startsWith("@")) {
            const parts = value.split("/");
            if (parts.length < 2)
                return null;
            packName = `${parts[0]}/${parts[1]}`;
            rel = parts.slice(2).join("/");
        }
        else if (forcedNpm) {
            const parts = value.split("/");
            packName = parts[0];
            rel = parts.slice(1).join("/");
        }
        else {
            return null;
        }
        if (!packName || !isSafeRelative(rel))
            return null;
        const pack = this.packs.get(packName);
        if (!pack)
            return null;
        return {
            pack,
            rel,
        };
    }
}
export function resolveTemplatePath(spec, templatePath, registry, opts = {}) {
    const appendExt = opts.appendExt ?? "";
    const parsed = registry?.parse(spec) ?? null;
    if (parsed)
        return joinSafe(parsed.pack.templatesDir, parsed.rel, appendExt);
    if (isPackSpecifier(spec) || !isSafeRelative(spec))
        return null;
    if (opts.preferCwd) {
        const cwdPath = joinSafe(process.cwd(), spec, appendExt);
        if (cwdPath && fs.existsSync(cwdPath))
            return cwdPath;
    }
    const localPath = joinSafe(path.dirname(templatePath), spec, appendExt);
    if (localPath === null)
        return null;
    if (opts.globalFallback && registry && !fs.existsSync(localPath)) {
        for (const pack of registry.globalPacks) {
            const candidate = joinSafe(pack.templatesDir, spec, appendExt);
            if (candidate && fs.existsSync(candidate))
                return candidate;
        }
    }
    return localPath;
}
function normalizePackName(spec) {
    const value = spec.trim().replace(/^npm:/, "");
    const parts = value.split("/");
    const name = value.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    if (!name || (name.startsWith("@") && name.split("/").length !== 2))
        throw new Error(`Invalid template pack name: ${spec}`);
    if (parts.length > (value.startsWith("@") ? 2 : 1))
        throw new Error(`Register the package root without a subpath: ${spec}`);
    return name;
}
function resolvePackageRoot(name, from) {
    const base = from
        ? fs.existsSync(from) && fs.statSync(from).isDirectory()
            ? from
            : path.dirname(from)
        : process.cwd();
    const req = createRequire(path.join(base, "package.json"));
    try {
        return path.dirname(req.resolve(`${name}/package.json`));
    }
    catch {
        // exports may hide package.json
    }
    try {
        let current = path.dirname(req.resolve(name));
        while (true) {
            const pkgPath = path.join(current, "package.json");
            if (fs.existsSync(pkgPath)) {
                const parsed = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
                if (parsed.name === name)
                    return current;
            }
            const parent = path.dirname(current);
            if (parent === current)
                break;
            current = parent;
        }
    }
    catch {
        // fall through to the error below
    }
    throw new Error(`Cannot resolve template pack "${name}" from ${base}`);
}
export function loadTemplatePack(init, opts = {}) {
    const source = typeof init === "string"
        ? {
            name: normalizePackName(init),
        }
        : {
            ...init,
        };
    const name = source.name;
    if (!name)
        throw new Error("Template pack name is required");
    const root = source.dir || opts.dir
        ? path.resolve((source.dir || opts.dir))
        : resolvePackageRoot(name, source.from || opts.from);
    let manifest = {};
    const pkgPath = path.join(root, "package.json");
    if (fs.existsSync(pkgPath)) {
        try {
            manifest =
                JSON.parse(fs.readFileSync(pkgPath, "utf8"))["falcon-frame"] ?? {};
        }
        catch {
            throw new Error(`Invalid package.json in template pack "${name}"`);
        }
    }
    const templates = source.templates ?? opts.templates ?? manifest.templates ?? "templates";
    const templatesDir = path.resolve(root, templates);
    const data = source.data ?? opts.data ?? manifest.data;
    const aliases = [
        ...(source.aliases ??
            (Array.isArray(manifest.aliases) ? manifest.aliases : [])),
        ...(opts.alias
            ? Array.isArray(opts.alias)
                ? opts.alias
                : [
                    opts.alias,
                ]
            : []),
    ];
    const global = source.global ?? opts.global ?? manifest.global ?? false;
    return {
        name,
        aliases: [
            ...new Set(aliases),
        ],
        root,
        templatesDir,
        data: data && typeof data === "object"
            ? {
                ...data,
            }
            : {},
        global: !!global,
    };
}
