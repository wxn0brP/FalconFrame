import fs from "fs";
import path from "path";
import { resolveTemplatePath } from "./template-packs.js";
const VIRTUAL_TEMPLATE_PATH = "<virtual>";
function resolvePath(data, key) {
    let value = data;
    for (const part of key.split(".")) {
        if (value == null)
            return undefined;
        value = value[part];
    }
    return value;
}
export function escapeHtml(value) {
    if (value == null)
        return "";
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}
export function renderHTML(options) {
    let templatePath = options.templatePath ?? VIRTUAL_TEMPLATE_PATH;
    try {
        let data = options.data || {};
        const { _renderedPaths: renderedPaths = [], _inheritedBlocks: inheritedBlocks = false, FF, noLayout, FFVar, } = options;
        const registry = options.packs ?? FF?.templatePacks;
        const includes = options.includes ?? {};
        if (registry?.parse(templatePath)) {
            templatePath =
                resolveTemplatePath(templatePath, VIRTUAL_TEMPLATE_PATH, registry, {
                    appendExt: ".html",
                }) ?? templatePath;
        }
        const realPath = path.resolve(templatePath);
        if (renderedPaths.includes(realPath))
            return `<!-- Circular dependency detected: tried to render ${templatePath} again -->`;
        let template;
        if (options.templateContent !== undefined) {
            template = options.templateContent;
        }
        else {
            if (!fs.existsSync(templatePath))
                return `<!-- Template not found: ${templatePath} -->`;
            template = fs.readFileSync(templatePath, "utf8");
        }
        // Loading data files, e.g. <!-- data-file site.json -->
        const fileData = {};
        template = template.replace(/<!--\s*data-file\s+([^\s]+)\s*-->/g, (_, fileName) => {
            const filePath = resolveTemplatePath(fileName, templatePath, registry, {
                globalFallback: true,
            });
            if (!filePath)
                return "<!-- Invalid data-file path -->";
            try {
                const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
                if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
                    return "<!-- Invalid data-file -->";
                Object.assign(fileData, parsed);
                return "";
            }
            catch (error) {
                return `<!-- Data-file not found: ${fileName} -->`;
            }
        });
        // Inline layouts stack in document order, e.g. <!-- layout base.html -->
        const inlineLayouts = [];
        template = template.replace(/<!--\s*layout\s+([^\s]+)\s*-->/g, (_, layoutPath) => {
            inlineLayouts.push(layoutPath);
            return "";
        });
        // Blocks are HTML snippets for layouts, e.g. <!-- block headers -->
        // The `yield` flag also renders the block in place, e.g. <!-- block nav yield -->
        const rawBlocks = {};
        template = template.replace(/<!--\s*block\s+([\w-]+)(?:\s+(yield))?\s*-->([\s\S]*?)<!--\s*\/block\s*-->/g, (match, name, yieldFlag, body) => {
            if (/<!--\s*block\s+/.test(body))
                return `<!-- Nested block not supported: ${name} -->${match}`;
            rawBlocks[name] = body;
            return yieldFlag ? `<!-- yield ${name} -->` : "";
        });
        // Loading internal data, e.g. <!-- data { "title": "My title" } -->
        const templateDataMatch = template.match(/<!--\s*data\s*(\{.*?\})\s*-->/s);
        let templateData = {};
        if (templateDataMatch) {
            try {
                templateData = JSON.parse(templateDataMatch[1]);
                template = template.replace(templateDataMatch[0], "");
            }
            catch (err) {
                template = template.replace(templateDataMatch[0], "<!-- Invalid template data -->");
            }
        }
        const FFData = FFVar?.["render data"] ?? (FF && FF.getVar("render data"));
        const scope = options._scope ?? {
            data: {},
            blocks: {
                ...(data._blocks ?? {}),
                ...(options.blocks ?? {}),
            },
        };
        data = {
            ...(registry?.defaultData || {}),
            ...(FFData || {}),
            ...fileData,
            ...templateData,
            ...scope.data,
            ...data,
        };
        const renderedBlocks = {};
        for (const [name, body] of Object.entries(rawBlocks)) {
            renderedBlocks[name] = renderHTML({
                templateContent: body,
                templatePath: path.join(path.dirname(realPath), `<block-${name}>`),
                data,
                noLayout: true,
                _inheritedBlocks: inheritedBlocks,
                _scope: {
                    data: {
                        ...scope.data,
                    },
                    blocks: {
                        ...scope.blocks,
                    },
                },
                _renderedPaths: [
                    ...renderedPaths,
                    realPath,
                ],
                FF,
                FFVar,
                includes,
                packs: registry,
            });
        }
        const mergedBlocks = inheritedBlocks
            ? {
                ...renderedBlocks,
                ...scope.blocks,
            }
            : {
                ...scope.blocks,
                ...renderedBlocks,
            };
        Object.assign(scope.blocks, mergedBlocks);
        data = {
            ...data,
            _blocks: {
                ...mergedBlocks,
            },
        };
        // Preliminary loop rendering
        template = expandLoops(template, data);
        // Inserting data, e.g. {{name}}
        template = interpolate(template, data);
        // Loading partials, e.g. <!-- include header -->
        template = template.replace(/<!--\s*include\s+([^\s{]+)(?:\s+(\{[\s\S]*?\}))?\s*-->/g, (_, partialName, json) => {
            let includeData = {};
            if (json) {
                try {
                    includeData = JSON.parse(json);
                }
                catch (error) {
                    return "<!-- Invalid include data -->";
                }
            }
            const partialPath = resolveTemplatePath(includes[partialName] ?? partialName, templatePath, registry, {
                appendExt: ".html",
                globalFallback: true,
            });
            if (!partialPath)
                return "<!-- Invalid include path -->";
            return renderHTML({
                templatePath: partialPath,
                _renderedPaths: [
                    ...renderedPaths,
                    realPath,
                ],
                noLayout: true,
                _inheritedBlocks: inheritedBlocks,
                _scope: {
                    data: {
                        ...scope.data,
                    },
                    blocks: {
                        ...scope.blocks,
                    },
                },
                data: {
                    ...data,
                    ...includeData,
                },
                FF,
                FFVar,
                includes,
                packs: registry,
            });
        });
        // Loading files, e.g. /* include style.css */
        template = template.replace(/\/\*\s*include\s*(.*?)\s*\*\//g, (_, fileName) => {
            fileName = fileName.trim();
            const filePath = resolveTemplatePath(fileName, templatePath, registry, {
                globalFallback: true,
                preferCwd: true,
            });
            try {
                if (!filePath)
                    throw new Error("Invalid path");
                return fs.readFileSync(filePath, "utf8");
            }
            catch (error) {
                return `/* File not found: ${fileName} */`;
            }
        });
        // Layouts insert page blocks with <!-- yield name -->
        template = template.replace(/<!--\s*yield\s+([\w-]+)\s*-->/g, (_, name) => {
            const block = data._blocks?.[name];
            return block == null
                ? `<!-- Block not found: ${name} -->`
                : String(block);
        });
        // Share this template's data with outer layouts in the chain
        Object.assign(scope.data, data);
        delete scope.data.body;
        delete scope.data._blocks;
        // The skip decision belongs to the page, not to each layout in the chain
        const globalLayout = FFVar?.layout ?? (FF && FF.getVar("layout"));
        const layoutValue = inlineLayouts.length
            ? inlineLayouts
            : (options.layout ?? globalLayout);
        if (!noLayout && layoutValue) {
            const layouts = Array.isArray(layoutValue)
                ? layoutValue
                : [
                    layoutValue,
                ];
            const hasHtmlStructure = /<\s*html|<\s*body/i.test(template);
            const forceLayout = options.forceLayout || /<!--\s*force-layout\s*-->/.test(template);
            const forceNoLayout = options.forceNoLayout || /<!--\s*force-no-layout\s*-->/.test(template);
            const page = template.replace(/<!--\s*layout\s*-->|<!--\s*force-layout\s*-->|<!--\s*force-no-layout\s*-->/g, "");
            if ((hasHtmlStructure && !forceLayout) ||
                (!hasHtmlStructure && forceNoLayout))
                return page;
            let current = page;
            for (const layoutSpec of layouts) {
                const layoutPath = resolveTemplatePath(layoutSpec, templatePath, registry, {
                    appendExt: ".html",
                    globalFallback: true,
                });
                if (!layoutPath)
                    return "<!-- Invalid layout path -->";
                current = renderHTML({
                    templatePath: layoutPath,
                    data: {
                        ...scope.data,
                        body: current,
                    },
                    _renderedPaths: [
                        ...renderedPaths,
                        realPath,
                    ],
                    _inheritedBlocks: true,
                    _scope: scope,
                    layout: [],
                    forceLayout: true,
                    includes,
                    FF,
                    FFVar,
                    packs: registry,
                });
            }
            return current;
        }
        return template;
    }
    catch (error) {
        return `<-- Template ${templatePath} has errors -->`;
    }
}
export function interpolate(template, data) {
    return template
        .replace(/{{=(.*?)}}/g, (_, key) => escapeHtml(resolvePath(data, key.trim())))
        .replace(/{{(.*?)}}/g, (_, key) => resolvePath(data, key.trim()) ?? "");
}
function isTruthy(value) {
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
}
export function expandLoops(template, data) {
    return template
        .replace(/<!--\s*each\s+(\w+)\s+as\s+(\w+)\s*-->([\s\S]*?)<!--\s*\/each\s*-->/g, (_, key, itemVar, body) => (resolvePath(data, key) ?? [])
        .map((value, index) => {
        const itemData = {
            ...data,
            [itemVar]: value,
            i: index,
        };
        return interpolate(expandLoops(body, itemData), itemData);
    })
        .join(""))
        .replace(/<!--\s*range\s+(\w+)\s*-->([\s\S]*?)<!--\s*\/range\s*-->/g, (_, key, body) => {
        const range = Array.from({
            length: +key,
        }, (_, i) => i);
        return range
            .map((i) => {
            const itemData = {
                ...data,
                i,
            };
            return interpolate(expandLoops(body, itemData), itemData);
        })
            .join("");
    })
        .replace(/<!--\s*if\s+([^\s]+)\s*-->([\s\S]*?)<!--\s*\/if\s*-->/g, (_, key, body) => (isTruthy(resolvePath(data, key)) ? body : ""))
        .replace(/<!--\s*unless\s+([^\s]+)\s*-->([\s\S]*?)<!--\s*\/unless\s*-->/g, (_, key, body) => (isTruthy(resolvePath(data, key)) ? "" : body));
}
