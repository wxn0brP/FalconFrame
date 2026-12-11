import FalconFrame from "./index.js";
import { CombinedVars } from "./types.js";
export declare function escapeHtml(value: any): string;
export interface RenderHTMLOptions {
    /** Defaults to `<virtual>` when only `templateContent` is given. Partials then resolve from the working directory. */
    templatePath?: string;
    /** Render this string instead of reading the file. */
    templateContent?: string;
    data?: Record<string, any>;
    FF?: FalconFrame<any>;
    noLayout?: boolean;
    FFVar?: CombinedVars<any>;
    /** don't use, used internally */
    _renderedPaths?: string[];
    /** don't use, used internally */
    _inheritedBlocks?: boolean;
}
export declare function renderHTML(options: RenderHTMLOptions): string;
export declare function interpolate(template: string, data: Record<string, any>): string;
export declare function expandLoops(template: string, data: Record<string, any>): any;
