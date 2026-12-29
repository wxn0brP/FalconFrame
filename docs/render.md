# `renderHTML` Function

The `renderHTML` function is a template rendering engine that processes HTML templates with data binding, loops, conditionals, partial inclusion, and optional layout wrapping.

Template packs from npm add reusable templates, layouts, partials, and assets. See [template-packs.md](template-packs.md).

## Quick Reference

| Syntax | Description |
|--------|-------------|
| `{{ key }}` | Inserts a value raw, supports dotted paths like `{{ user.name }}` |
| `{{= key }}` | Inserts a value with HTML characters escaped |
| `<!-- if key -->...<!-- /if -->` | Renders the block when the value is truthy |
| `<!-- unless key -->...<!-- /unless -->` | Renders the block when the value is falsy |
| `<!-- each list as item -->...<!-- /each -->` | Repeats the block for every array element |
| `<!-- range 3 -->...<!-- /range -->` | Repeats the block for `i` from `0` to `2` |
| `<!-- include name -->` | Renders a partial |
| `<!-- block name -->...<!-- /block -->` | Defines an HTML snippet for layouts |
| `<!-- block name yield -->...<!-- /block -->` | Defines a block and inserts it in place |
| `<!-- yield name -->` | Inserts a block in a layout |
| `/* include file.css */` | Inserts a raw file |
| `<!-- data { "key": "value" } -->` | Sets template-local data |
| `<!-- data-file site.json -->` | Merges a JSON file into template data |
| `<!-- layout base.html -->` | Sets an inline layout; repeat for a layout chain |
| `<!-- force-layout -->` | Forces layout application even with HTML structure |
| `<!-- force-no-layout -->` | Skips the layout even without HTML structure |

## Rendering a string

`renderHTML` can render a template held in memory:

```javascript
const html = renderHTML({
    templateContent: "<h1>{{ title }}</h1>",
    data: { title: "Hello" },
});
```

`templatePath` can be omitted. Without it, the engine uses the virtual path `<virtual>`: partials are resolved from the working directory and error messages mention `<virtual>`. Pass `templatePath` as well when partials should be resolved from a specific directory. When both are given, `templateContent` wins over the file on disk.

## Data

Values from the `data` object are inserted with `{{ key }}`. Whitespace around the key is ignored and dotted paths resolve nested properties.

```html
<h1>Hello, {{ name }}!</h1>
<p>Signed in as {{ user.name }}.</p>
```

```javascript
const data = { name: "Alex", user: { name: "alex" } };
```

```html
<h1>Hello, Alex!</h1>
<p>Signed in as alex.</p>
```

### Template-local data

A template can define its own data with `<!-- data { ... } -->`. This is useful for values consumed by a parent layout, such as the page title. The comment is removed from the output.

Precedence, highest first:

1. Data passed to the `renderHTML` call.
2. Data from the `<!-- data {} -->` comment.
3. Data from `<!-- data-file -->` directives, in document order.
4. Global `render data` set on the FalconFrame instance.
5. Default data contributed by registered template packs, in registration order.

Invalid JSON is replaced with `<!-- Invalid template data -->`.

### Data files

`<!-- data-file site.json -->` reads a JSON object relative to the template directory and merges it into the data. Several directives are merged in document order. The file must be an object, not an array.

```html
<!-- data-file site.json -->
<!-- data { "page": "about" } -->
<h1>{{ title }}</h1>
```

Paths are literal: absolute paths, backslashes, null bytes and `..` segments are rejected. A missing file becomes `<!-- Data-file not found: name -->` and malformed content becomes `<!-- Invalid data-file -->`. For a virtual template the directory is the working directory.

### Escaped values

`{{ key }}` inserts values as they are, which is what layouts need for `{{ body }}`. Use `{{= key }}` for values that may contain HTML. It escapes `&`, `<`, `>`, `"` and `'`.

```html
<h1>{{= title }}</h1>
<p>{{ body }}</p>
```

## Conditionals

`if` renders its block when the value is truthy, `unless` renders it when the value is falsy. There are no comparison operators or expressions.

```html
<!-- if user -->
  <p>Welcome, {{ user.name }}.</p>
<!-- /if -->
<!-- unless user -->
  <p>Please sign in.</p>
<!-- /unless -->
```

```javascript
const data = { user: { name: "Alex" } };
```

```html
  <p>Welcome, Alex.</p>
```

Truthiness follows JavaScript, with one addition: an array is checked by length, so `[]` is falsy and `[1]` is truthy.

```html
<!-- if items --><p>{{ items.length }} items.</p><!-- /if -->
<!-- unless items --><p>No items.</p><!-- /unless -->
```

```javascript
const data = { items: [] };
```

```html
<p>No items.</p>
```

Conditionals work inside `each` and `range`, and loops work inside conditionals. Blocks of the same directive do not nest.

## Loops

`<!-- each list as item -->` resolves `list`, iterates over the array and exposes each element as `item`. The zero-based index is available as `i`. The value should be an array.

```html
<ul>
<!-- each items as item -->
  <li>{{ i }}. {{ item.label }}</li>
<!-- /each -->
</ul>
```

```javascript
const data = { items: [ { label: "One" }, { label: "Two" } ] };
```

```html
<ul>
  <li>0. One</li>
  <li>1. Two</li>
</ul>
```

`<!-- range n -->` repeats the block for `i` from `0` to `n - 1`. The count is a literal number.

```html
<p><!-- range 3 -->{{ i }} <!-- /range --></p>
```

```html
<p>0 1 2 </p>
```

## Partials

`<!-- include name -->` loads `name.html` relative to the directory of the current template and renders it with the same data. Extra data can be passed as JSON in the comment; it overrides the outer data for that partial.

```html
<div class="profile">
  <!-- include partials/header -->
  <p>User profile content.</p>
</div>
```

```html
<!-- views/partials/header.html -->
<header>
  <h1>Welcome, {{ username }}</h1>
</header>
```

With `{ username: "JaneDoe" }` in the outer data the partial renders `Welcome, JaneDoe`. With `<!-- include partials/header { "username": "Guest" } -->` and no outer value it renders `Welcome, Guest`.

Rendered paths are tracked, so a partial that includes itself is replaced with `<!-- Circular dependency detected: ... -->` instead of recursing.

Partial names can also address a registered npm template pack, for example `<!-- include @scope/ff-kit/partials/badge -->` or `<!-- include kit:partials/badge -->`. Pack paths are relative to the pack's `templates` directory. When a pack is registered with `global: true`, local names that do not exist in the current template directory fall back to that pack. See [template-packs.md](template-packs.md).

## Blocks

`<!-- block name -->...<!-- /block -->` captures markup from a page so a layout can insert it with `<!-- yield name -->`. The definition is removed from the page output.

```html
<!-- pl.html -->
<!-- block headers -->
<tr><th>Nazwa</th><th>E-mail</th></tr>
<!-- /block -->
<p>Treść strony</p>
```

```html
<!-- en.html -->
<!-- block headers -->
<tr><th>Name</th><th>Email</th></tr>
<!-- /block -->
<p>Page content</p>
```

```html
<!-- layouts/table.html -->
<table>
  <!-- yield headers -->
</table>
<main>{{ body }}</main>
```

`pl.html` gets Polish headers, `en.html` gets English ones. The markup stays in the page file, where HTML tools can see it, instead of living in a data variable.

A block is rendered with the page data first, so `{{ }}`, `if`, `each` and `include` work inside it. Layouts are not applied to a block.

Adding `yield` after the block name is shorthand for defining the block and inserting it right after the definition: `<!-- block nav yield -->...<!-- /block -->` is equivalent to `<!-- block nav -->...<!-- /block --><!-- yield nav -->`. The markup stays in the page output and is also available to layouts with `<!-- yield nav -->`.

Define blocks in the page, outside loops and conditionals: extraction runs before those directives. A block inside a block becomes `<!-- Nested block not supported: name -->`. An unknown yield becomes `<!-- Block not found: name -->`.

A page block overrides a same-named `_blocks` entry from `render data`. Blocks defined in a layout or partial do not override the page's.

Blocks and data flow outward through a layout chain: a block or `<!-- data {} -->` / `<!-- data-file -->` value defined in an inner layout is available to the layouts wrapping it. Priority is page > `blocks` option > inner layout > outer layout, so a layout can provide defaults and a page can override them. Blocks defined in a partial stay local to that partial.

## Raw Files

`/* include filename */` inserts a file verbatim. The path is relative to the project root. The content is not processed for interpolation, partials or layouts.

```html
<style>
  /* include views/assets/style.css */
</style>
```

```css
/* views/assets/style.css */
body {
  font-family: sans-serif;
  color: #333;
}
```

Missing files become `/* File not found: filename */`.

Raw includes also accept a template pack specifier such as `/* include @scope/ff-kit/assets/theme.css */`. For local names, the working directory is checked before the current template directory, preserving the existing path behavior. See [template-packs.md](template-packs.md).

## Layouts

A layout is applied when the `layout` variable points to a template on the FalconFrame instance:

```javascript
app.setVar("layout", "layouts/main.html");
```

The variable can also hold an array. Layouts are applied in order, from the innermost wrapper to the full document:

```javascript
app.setVar("layout", ["layouts/section.html", "layouts/main.html"]);
```

A template can choose its own layouts with `<!-- layout path -->`. The path is resolved from the working directory, the same way as a global layout path. Repeating the directive builds the same chain as an array:

```html
<!-- layout layouts/section.html -->
<!-- layout layouts/main.html -->
<h2>About Us</h2>
```

Inline layouts override the global `layout` variable. A bare `<!-- layout -->` stays a no-op marker and does not override anything.

A layout template can also declare its own parent layouts with `<!-- layout path -->`. That lets a shared layout compose another shared layout without repeating the chain on every page; circular chains are reported as `<!-- Circular dependency detected: ... -->`.

Each layout receives the page content, or the result of the previous layout, as `body`. Data defined by `<!-- data {} -->` inside a layout is local to that layout and the layouts wrapping it.

```html
<!-- layouts/main.html -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>{{ title }}</title>
</head>
<body>
  <main>{{ body }}</main>
</body>
</html>
```

```html
<!-- pages/about.html -->
<!-- data { "title": "About Us" } -->
<h2>About Us</h2>
<p>This is the about page.</p>
```

The layout receives `title` from the page comment and the rendered page as `body`.

Rules, checked once against the page before any layout is applied:

- A template containing `<html>` or `<body>` is assumed to be complete and skips the layout unless it has `<!-- force-layout -->`.
- A template without HTML structure still gets the layout unless it has `<!-- force-no-layout -->`.
- Both marker comments are removed from the output.

Markers inside layout templates are not re-evaluated, except `<!-- layout path -->`, which declares a parent layout; other markers stay in the output. The same layout path may appear more than once in the array or in the inline chain, which applies it twice.

## Composition options

The same options are accepted by `renderHTML()`, as the third argument of `res.render(view, data, opts)`, and in `renderOptions` of `app.static()` (either one object for all pages, or a map keyed by page path without `.html` with `"*"` as default):

| Option | Description |
|--------|-------------|
| `layout` | One layout or an array of layouts for this render, overriding `setVar("layout", ...)`; inline `<!-- layout ... -->` in the page still wins |
| `blocks` | HTML snippets available to `<!-- yield name -->` in the page and all layouts; the page's own `<!-- block -->` definitions win |
| `includes` | Maps `<!-- include name -->` to a partial path or pack specifier, inherited by nested renders |
| `forceLayout` | Applies layouts even when the template has `<html>` or `<body>` |
| `forceNoLayout` | Skips layouts even when the template has no HTML structure |

```javascript
app.get("/", (req, res) =>
  res.render("pages/home", { title: "Start" }, {
    layout: ["grid:layouts/section", "grid:layouts/main"],
    blocks: { nav: '<article><h2>Menu</h2></article>' },
    includes: { header: "grid:partials/header" },
  }),
);
```

```javascript
app.static("public", {
  renderOptions: {
    "*": { layout: "grid:layouts/main" },
    "bloki": { blocks: { nav: "<article>Custom menu</article>" } },
  },
});
```

## Errors

| Case | Output |
|------|--------|
| Invalid or escaping partial/data-file/layout path | `<!-- Invalid include path -->` / `<!-- Invalid data-file path -->` / `<!-- Invalid layout path -->` |
| Missing partial | `<!-- Template not found: path -->` |
| Circular partial | `<!-- Circular dependency detected: ... -->` |
| Missing raw file | `/* File not found: path */` |
| Invalid `<!-- data -->` JSON | `<!-- Invalid template data -->` |
| Missing data file | `<!-- Data-file not found: name -->` |
| Invalid data file | `<!-- Invalid data-file -->` or `<!-- Invalid data-file path -->` |
| Any other rendering error | `<-- Template path has errors -->` |
