import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import { renderHTML } from "../src";

let tmpDir: string;

beforeAll(() => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-block-yield-"));
	fs.writeFileSync(
		path.join(tmpDir, "layout.html"),
		"<header><!-- yield nav --></header><main>{{ body }}</main>",
	);
	fs.writeFileSync(
		path.join(tmpDir, "partial.html"),
		"<span>{{ label }}</span>",
	);
});

afterAll(() => {
	fs.rmSync(tmpDir, {
		recursive: true,
		force: true,
	});
});

describe("block yield shorthand", () => {
	test("1. matches the expanded block + yield form", () => {
		const shorthand = renderHTML({
			templateContent:
				"<!-- block nav yield --><nav>{{ title }}</nav><!-- /block -->",
			data: {
				title: "Hi",
			},
		});
		const expanded = renderHTML({
			templateContent:
				"<!-- block nav --><nav>{{ title }}</nav><!-- /block --><!-- yield nav -->",
			data: {
				title: "Hi",
			},
		});

		expect(shorthand).toBe("<nav>Hi</nav>");
		expect(shorthand).toBe(expanded);
	});

	test("2. renders in place and inside a layout", () => {
		const pagePath = path.join(tmpDir, "page.html");
		fs.writeFileSync(
			pagePath,
			"<!-- block nav yield --><nav>{{ title }}</nav><!-- /block --><p>Page</p><!-- layout layout.html -->",
		);

		const html = renderHTML({
			templatePath: pagePath,
			data: {
				title: "Hi",
			},
		});

		expect(html).toBe(
			"<header><nav>Hi</nav></header><main><nav>Hi</nav><p>Page</p></main>",
		);

		fs.writeFileSync(
			pagePath,
			"<!-- block nav --><nav>{{ title }}</nav><!-- /block --><!-- yield nav --><p>Page</p><!-- layout layout.html -->",
		);

		expect(
			renderHTML({
				templatePath: pagePath,
				data: {
					title: "Hi",
				},
			}),
		).toBe(html);
	});

	test("3. renders interpolation, conditionals and includes inside the shorthand", () => {
		const html = renderHTML({
			templatePath: path.join(tmpDir, "dynamic.html"),
			templateContent:
				"<!-- block nav yield --><!-- if show --><!-- include partial --><!-- /if --><!-- /block -->",
			data: {
				show: true,
				label: "ok",
			},
		});

		expect(html).toBe("<span>ok</span>");
	});

	test("4. rejects nested blocks inside the shorthand", () => {
		const html = renderHTML({
			templateContent:
				"<!-- block outer yield --><!-- block inner -->x<!-- /block --><!-- /block -->",
		});

		expect(html).toContain("<!-- Nested block not supported: outer -->");
		expect(html).toContain("<!-- block outer yield -->");
	});
});

describe("layout chain scope", () => {
	test("5. propagates blocks and data from inner layouts to outer layouts", () => {
		const inner = path.join(tmpDir, "chain-inner.html");
		const outer = path.join(tmpDir, "chain-outer.html");
		const page = path.join(tmpDir, "chain-page.html");

		fs.writeFileSync(
			inner,
			'<!-- data { "title": "Z layoutu" } --><!-- block nav --><a>inner</a><!-- /block -->' +
				"<section>{{ body }}</section>",
		);
		fs.writeFileSync(
			outer,
			"<header><!-- yield nav --></header><h1>{{ title }}</h1><main>{{ body }}</main>",
		);
		fs.writeFileSync(
			page,
			"<p>Treść</p><!-- layout chain-inner.html --><!-- layout chain-outer.html -->",
		);

		expect(
			renderHTML({
				templatePath: page,
			}),
		).toBe(
			"<header><a>inner</a></header><h1>Z layoutu</h1><main><section><p>Treść</p></section></main>",
		);
	});

	test("6. lets a layout inherit another layout with inline layout", () => {
		const inner = path.join(tmpDir, "inherit-inner.html");
		const outer = path.join(tmpDir, "inherit-outer.html");
		const page = path.join(tmpDir, "inherit-page.html");

		fs.writeFileSync(
			inner,
			"<!-- block nav --><a>inner</a><!-- /block --><!-- layout inherit-outer.html --><section>{{ body }}</section>",
		);
		fs.writeFileSync(
			outer,
			"<header><!-- yield nav --></header><main>{{ body }}</main>",
		);
		fs.writeFileSync(page, "<p>Treść</p><!-- layout inherit-inner.html -->");

		expect(
			renderHTML({
				templatePath: page,
			}),
		).toBe(
			"<header><a>inner</a></header><main><section><p>Treść</p></section></main>",
		);
	});

	test("7. page blocks and data override layout defaults", () => {
		const inner = path.join(tmpDir, "override-inner.html");
		const outer = path.join(tmpDir, "override-outer.html");
		const page = path.join(tmpDir, "override-page.html");

		fs.writeFileSync(
			inner,
			'<!-- data { "title": "Z layoutu" } --><!-- block nav yield --><a>inner</a><!-- /block --><section>{{ body }}</section>',
		);
		fs.writeFileSync(
			outer,
			"<header><!-- yield nav --></header><h1>{{ title }}</h1><main>{{ body }}</main>",
		);
		fs.writeFileSync(
			page,
			'<!-- data { "title": "Ze strony" } --><!-- block nav --><a>page</a><!-- /block -->' +
				"<p>Treść</p><!-- layout override-inner.html --><!-- layout override-outer.html -->",
		);

		expect(
			renderHTML({
				templatePath: page,
			}),
		).toBe(
			"<header><a>page</a></header><h1>Ze strony</h1><main><a>page</a><section><p>Treść</p></section></main>",
		);
	});

	test("8. detects circular layout inheritance", () => {
		const a = path.join(tmpDir, "cycle-a.html");
		const page = path.join(tmpDir, "cycle-page.html");

		fs.writeFileSync(a, "<!-- layout cycle-b.html --><div>{{ body }}</div>");
		fs.writeFileSync(
			path.join(tmpDir, "cycle-b.html"),
			"<!-- layout cycle-a.html --><section>{{ body }}</section>",
		);
		fs.writeFileSync(page, "<p>Treść</p><!-- layout cycle-a.html -->");

		expect(
			renderHTML({
				templatePath: page,
			}),
		).toContain("Circular dependency detected");
	});
});

describe("composition options", () => {
	test("9. passes layout, blocks, includes and forceLayout as render options", () => {
		const outer = path.join(tmpDir, "opt-outer.html");
		const inner = path.join(tmpDir, "opt-inner.html");
		const page = path.join(tmpDir, "opt-page.html");

		fs.writeFileSync(
			outer,
			"<header><!-- yield nav --></header><nav><!-- include menu --></nav><main>{{ body }}</main>",
		);
		fs.writeFileSync(inner, "<section>{{ body }}</section>");
		fs.writeFileSync(page, "<p>Treść</p>");

		const html = renderHTML({
			templatePath: page,
			layout: [
				"opt-inner.html",
				"opt-outer.html",
			],
			blocks: {
				nav: "<a>z opcji</a>",
			},
			includes: {
				menu: "partial.html",
			},
			data: {
				label: "Menu",
			},
			forceLayout: true,
		});

		expect(html).toBe(
			"<header><a>z opcji</a></header><nav><span>Menu</span></nav><main><section><p>Treść</p></section></main>",
		);
	});

	test("10. overrides option blocks with page blocks and respects forceNoLayout", () => {
		const html = renderHTML({
			templateContent:
				"<!-- block nav --><a>page</a><!-- /block --><p>Treść</p>",
			templatePath: path.join(tmpDir, "options-page.html"),
			layout: "layout.html",
			blocks: {
				nav: "<a>z opcji</a>",
			},
		});

		expect(html).toBe("<header><a>page</a></header><main><p>Treść</p></main>");

		expect(
			renderHTML({
				templateContent: "<p>Treść</p>",
				layout: "layout.html",
				forceNoLayout: true,
			}),
		).toBe("<p>Treść</p>");
	});
});
