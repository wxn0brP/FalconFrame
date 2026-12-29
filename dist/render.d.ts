import FalconFrame from "./index.js";
import { type TemplateRegistry } from "./template-packs.js";
import { CombinedVars, PageCompositionOptions } from "./types.js";
interface RenderScope {
    data: Record<string, any>;
    blocks: Record<string, string>;
}
export declare function escapeHtml(value: any): string;
export interface RenderHTMLOptions extends PageCompositionOptions {
    /** Defaults to `<virtual>` when only `templateContent` is given. Partials then resolve from the working directory. */
    templatePath?: string;
    /** Render this string instead of reading the file. */
    templateContent?: string;
    data?: Record<string, any>;
    FF?: FalconFrame<any>;
    noLayout?: boolean;
    FFVar?: CombinedVars<any>;
    /** Registered npm template packs. Falls back to `FF.templatePacks`. */
    packs?: TemplateRegistry;
    /** don't use, used internally */
    _renderedPaths?: string[];
    /** don't use, used internally */
    _inheritedBlocks?: boolean;
    /** don't use, used internally */
    _scope?: RenderScope;
}
export declare function renderHTML(options: RenderHTMLOptions): string;
export declare function interpolate(template: string, data: Record<string, any>): string;
export declare function expandLoops(template: string, data: Record<string, any>): any;
export {};
