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
