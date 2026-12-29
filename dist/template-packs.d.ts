export interface TemplatePackInit {
    name: string;
    dir?: string;
    templates?: string;
    data?: Record<string, any>;
    aliases?: string[];
    global?: boolean;
    from?: string;
}
export interface TemplatePackOptions {
    alias?: string | string[];
    global?: boolean;
    from?: string;
    dir?: string;
    templates?: string;
    data?: Record<string, any>;
}
export interface TemplatePack {
    name: string;
    aliases: string[];
    root: string;
    templatesDir: string;
    data: Record<string, any>;
    global: boolean;
}
export interface ResolvedTemplateSpec {
    pack: TemplatePack;
    rel: string;
}
export interface ResolveTemplateOptions {
    appendExt?: string;
    globalFallback?: boolean;
    /** Check the working directory before the current template directory. */
    preferCwd?: boolean;
}
export declare function isPackSpecifier(spec: string): boolean;
export declare class TemplateRegistry {
    readonly packs: Map<string, TemplatePack>;
    private _namespaces;
    register(pack: TemplatePack): this;
    get(key: string): TemplatePack;
    get globalPacks(): TemplatePack[];
    get defaultData(): Record<string, any>;
    /** Parse `@scope/pack/path`, `npm:pack/path`, or `alias:path`. */
    parse(spec: string): ResolvedTemplateSpec | null;
}
export declare function resolveTemplatePath(spec: string, templatePath: string, registry?: TemplateRegistry, opts?: ResolveTemplateOptions): string | null;
export declare function loadTemplatePack(init: string | TemplatePackInit, opts?: TemplatePackOptions): TemplatePack;
