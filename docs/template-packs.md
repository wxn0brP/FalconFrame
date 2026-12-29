# Template Packs

Template packs let you publish reusable templates, layouts, partials, static data, and assets as an npm package. FalconFrame registers a pack synchronously, so rendering stays synchronous.

Related concerns: [render.md](render.md), [vars.md](vars.md).

## Using a pack

```typescript
import FalconFrame from "@wxn0brp/falcon-frame";

const app = new FalconFrame();
app.useTemplatePack("@scope/ff-kit", { alias: "kit", global: true });

app.get("/", (req, res) => res.render("kit:pages/home", { title: "Hello" }));
```

`useTemplatePack` accepts a package name or an inline definition:

```typescript
app.useTemplatePack({
    name: "@scope/ff-kit",
    dir: "./local-kit",
    aliases: ["kit"],
    global: true,
});
```

By default the package is resolved from `process.cwd()`. Pass `{ from: import.meta.url }` to resolve relative to the calling module, or `{ dir }` to point at a directory directly.

Computed values belong in application code: pass them through `app.setVar("render data", ...)` or the `data` argument of `res.render()`.

## Authoring a pack

```text
@scope/ff-kit/
  package.json
  templates/
    layouts/main.html
    pages/home.html
    partials/badge.html
    data/site.json
    assets/theme.css
```

`package.json`:

```json
{
    "name": "@scope/ff-kit",
    "version": "1.0.0",
    "files": ["templates"],
    "falcon-frame": {
        "templates": "templates",
        "data": { "site": "Kit Site" },
        "aliases": ["kit"],
        "global": true
    }
}
```

| Field | Default | Description |
|-------|---------|-------------|
| `templates` | `"templates"` | Directory holding templates, partials, data files, and assets |
| `data` | - | Static object merged as default `render data` for this pack |
| `aliases` | `[]` | Short namespace aliases, e.g. `kit:pages/home` |
| `global` | `false` | Participate in fallback resolution for local partial/layout names |

A package without the `falcon-frame` field still works as a template pack if it has a `templates/` directory.

## Specifiers

The same grammar works in `res.render()`, `<!-- include -->`, `<!-- layout -->`, `<!-- data-file -->`, `/* include */`, and as a `templatePath` passed to `renderHTML`.

| Specifier | Meaning |
|-----------|---------|
| `@scope/ff-kit/partials/badge` | File in the pack's `templates` directory |
| `npm:acme-kit/partials/badge` | Same for an unscoped package |
| `kit:partials/badge` | File via a registered alias |
| `badge`, `partials/badge` | Local path relative to the current template |

Paths inside a pack are always relative to `templates` and `.html` is appended for templates and layouts when no extension is given. Absolute paths, backslashes, null bytes, `.`/`..` segments, colons in local paths, and escapes outside the pack root are rejected. Only registered packs can be resolved; there is no filesystem scan of `node_modules` during rendering.

### Overrides and global fallback

Explicit pack specifiers always read from that pack. Local names check the current template's directory first. When no local file exists, packs with `global: true` are checked in registration order, so an application can override a pack's default partial simply by providing a file with the same local name.

## Data precedence

Highest first:

1. Data passed to the `renderHTML` call (or `res.render()`).
2. `<!-- data { ... } -->` in the template.
3. `<!-- data-file ... -->` directives, in document order.
4. Global `render data` set on the FalconFrame instance.
5. Static `data` from registered packs, in registration order.

## Render context

`renderHTML` gains a `packs` option accepting a `TemplateRegistry`. When `FF` is given and `packs` is omitted, `FF.templatePacks` is used automatically. All recursive renders (partials, blocks, layouts) inherit the registry, which also keeps circular-dependency detection working when the same file is reached through an alias and through its full package name.

Pack layouts can be chained, and a layout inside a pack can declare its own parent layout with `<!-- layout ... -->`. Blocks and `<!-- data {} -->` / `<!-- data-file -->` values defined in an inner layout flow to the outer layouts in the chain, with the page taking priority. Supply `layout`, `blocks` and `includes` per render through `res.render(view, data, opts)` or `renderHTML(options)`, or set defaults for statically served pages through `app.static(dir, { renderOptions })`; see [render.md](render.md#composition-options).

## Errors

| Case | Output |
|------|--------|
| Missing pack view in `res.render()` | `500 Server Error: Template pack not found.` |
| Duplicate alias | Error thrown by `useTemplatePack()` |
| Invalid pack path or traversal | `<!-- Invalid include path -->` / `<!-- Invalid data-file path -->` / `<!-- Invalid layout path -->` |
