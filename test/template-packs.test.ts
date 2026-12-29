import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "fs";
import os from "os";
import path from "path";
import FalconFrame, { renderHTML } from "../src";
import { startServer } from "./support/server";

const PACK_DIR = path.resolve(import.meta.dir, "fixtures/template-pack");
const PACK_NAME = "@scope/ff-kit";

function createApp() {
	return new FalconFrame({
		loggerOpts: {
			transports: [],
		},
	});
}

let app: FalconFrame<any>;
let server: Awaited<ReturnType<typeof startServer>>;
let tmpDir: string;

beforeAll(async () => {
	app = createApp();
	app.useTemplatePack({
		name: PACK_NAME,
		dir: PACK_DIR,
	});
	app.get("/pack", (req, res) =>
		res.render("kit:pages/home", {
			title: "hello",
		}),
	);
	app.get("/scoped", (req, res) =>
		res.render("@scope/ff-kit/pages/home", {
			title: "scoped",
		}),
	);
	app.get("/npm", (req, res) =>
		res.render("npm:@scope/ff-kit/pages/home", {
			title: "npm",
		}),
	);
	server = await startServer(app);
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ff-packs-"));
});

afterAll(async () => {
	await server.close();
	fs.rmSync(tmpDir, {
		recursive: true,
		force: true,
	});
});

describe("interpolation", () => {
	test("1. inserts raw and escaped data without a registry", () => {
		expect(
			renderHTML({
				templateContent: "{{ user.name }}|{{= raw }}",
				data: {
					user: {
						name: "Alex",
					},
					raw: "<b>",
				},
			}),
		).toBe("Alex|&lt;b&gt;");
	});
});

describe("pack templates and partials", () => {
	test("2. renders a pack page with layout, partial, data-file, and raw file", async () => {
		const res = await fetch(server.url("/pack"));
		const html = await res.text();

		expect(res.status).toBe(200);
		expect(html).toContain("<header>Kit Site</header>");
		expect(html).toContain('<span class="badge">WELCOME</span>');
		expect(html).toContain("<h1>hello - From pack data file</h1>");
		expect(html).toContain("body {\n\tcolor: red;\n}");
		expect(html).toContain("<!doctype html>");
	});

	test("3. supports scoped and npm: specifiers in res.render", async () => {
		const scoped = await (await fetch(server.url("/scoped"))).text();
		const npm = await (await fetch(server.url("/npm"))).text();

		expect(scoped).toContain("<h1>scoped - From pack data file</h1>");
		expect(npm).toContain("<h1>npm - From pack data file</h1>");
	});

	test("4. renders a pack template directly by specifier", () => {
		const html = renderHTML({
			templatePath: "kit:pages/home",
			data: {
				title: "direct",
			},
			packs: app.templatePacks,
		});

		expect(html).toContain("<h1>direct - From pack data file</h1>");
	});

	test("5. renders loops and passes data to a pack partial", () => {
		const html = renderHTML({
			templatePath: path.join(PACK_DIR, "templates/partials/loop.html"),
			data: {
				items: [
					"a",
					"b",
				],
				joined: "a-b",
			},
			packs: app.templatePacks,
		});

		expect(html.trim()).toBe("a b a-b");
	});

	test("6. detects circular includes across alias and full pack name", () => {
		const html = renderHTML({
			templatePath: path.join(PACK_DIR, "templates/partials/self.html"),
			packs: app.templatePacks,
		});

		expect(html).toContain("Circular dependency detected");
	});
});

describe("data precedence and fallback", () => {
	test("7. lets FF render data and call data override pack data", () => {
		const local = createApp();
		local.useTemplatePack({
			name: PACK_NAME,
			dir: PACK_DIR,
		});
		local.setVar("render data", {
			site: "App Site",
		});

		expect(
			renderHTML({
				templateContent: "{{ site }}|{{ tag }}",
				packs: local.templatePacks,
				FF: local,
				data: {
					tag: "x",
				},
			}),
		).toBe("App Site|x");

		expect(
			renderHTML({
				templateContent: "{{ site }}",
				packs: local.templatePacks,
				FF: local,
				data: {
					site: "Call Site",
				},
			}),
		).toBe("Call Site");

		expect(
			renderHTML({
				templateContent: "{{ site }}",
				packs: app.templatePacks,
				FF: local,
			}),
		).toBe("App Site");
	});

	test("8. falls back to global packs and prefers local files", () => {
		const dir = path.join(tmpDir, "fallback");
		fs.mkdirSync(path.join(dir, "partials"), {
			recursive: true,
		});
		const page = path.join(dir, "page.html");

		fs.writeFileSync(page, "<!-- include partials/global -->");
		expect(
			renderHTML({
				templatePath: page,
				packs: app.templatePacks,
			}).trim(),
		).toBe("<p>Global partial: Kit Site</p>");

		fs.writeFileSync(
			path.join(dir, "partials/global.html"),
			"<p>Local override: {{ site }}</p>",
		);
		expect(
			renderHTML({
				templatePath: page,
				packs: app.templatePacks,
			}).trim(),
		).toBe("<p>Local override: Kit Site</p>");
	});
});

describe("resolution and registration", () => {
	test("9. rejects traversal in local and pack specifiers", () => {
		const page = path.join(PACK_DIR, "templates/pages/home.html");
		expect(
			renderHTML({
				templateContent: "<!-- include ../package.json -->",
				templatePath: page,
				packs: app.templatePacks,
			}),
		).toBe("<!-- Invalid include path -->");

		expect(
			renderHTML({
				templateContent: "<!-- include kit:../package.json -->",
				templatePath: page,
				packs: app.templatePacks,
			}),
		).toBe("<!-- Invalid include path -->");

		expect(
			renderHTML({
				templateContent: "<!-- data-file ../package.json -->",
				templatePath: page,
				packs: app.templatePacks,
			}),
		).toBe("<!-- Invalid data-file path -->");
	});

	test("10. resolves an installed package by name relative to the app", () => {
		const consumer = path.join(tmpDir, "consumer");
		const installed = path.join(consumer, "node_modules", PACK_NAME);
		fs.mkdirSync(consumer, {
			recursive: true,
		});
		fs.cpSync(PACK_DIR, installed, {
			recursive: true,
		});

		const installedApp = createApp();
		installedApp.useTemplatePack(PACK_NAME, {
			from: path.join(consumer, "index.js"),
		});

		const html = renderHTML({
			templateContent: '<!-- include kit:partials/badge { "label": "ok" } -->',
			packs: installedApp.templatePacks,
		});
		expect(html.trim()).toBe('<span class="badge">ok</span>');
	});

	test("11. rejects duplicate aliases", () => {
		const other = createApp();
		other.useTemplatePack({
			name: "@scope/second",
			dir: PACK_DIR,
			aliases: [
				"second",
			],
		});

		expect(() =>
			other.useTemplatePack({
				name: "@scope/third",
				dir: PACK_DIR,
				aliases: [
					"second",
				],
			}),
		).toThrow('alias "second"');
	});

	test("12. keeps cwd-relative raw file includes working", () => {
		const dir = path.join(tmpDir, "cwd-raw");
		fs.mkdirSync(path.join(dir, "views"), {
			recursive: true,
		});
		fs.writeFileSync(path.join(dir, "assets.css"), ".cwd { color: blue; }");
		const page = path.join(dir, "views/page.html");
		fs.writeFileSync(page, "<style>/* include assets.css */</style>");

		const previous = process.cwd();
		try {
			process.chdir(dir);
			expect(
				renderHTML({
					templatePath: page,
				}),
			).toBe("<style>.cwd { color: blue; }</style>");
		} finally {
			process.chdir(previous);
		}
	});
});

describe("page composition", () => {
	test("13. passes layout, blocks and includes through res.render and app.static", async () => {
		const kitDir = path.join(tmpDir, "compose-kit");
		const tpl = path.join(kitDir, "templates");
		fs.mkdirSync(path.join(tpl, "layouts"), {
			recursive: true,
		});
		fs.mkdirSync(path.join(tpl, "partials"), {
			recursive: true,
		});
		fs.writeFileSync(
			path.join(tpl, "layouts/base.html"),
			"<header><!-- yield nav --></header><aside><!-- include menu --></aside><main>{{ body }}</main>",
		);
		fs.writeFileSync(
			path.join(tpl, "partials/menu.html"),
			"<nav>{{ label }}</nav>",
		);

		const pagesDir = path.join(tmpDir, "compose-pages");
		fs.mkdirSync(pagesDir, {
			recursive: true,
		});
		fs.writeFileSync(path.join(pagesDir, "page.html"), "<p>Treść</p>");

		const local = createApp();
		local.useTemplatePack({
			name: "@scope/compose",
			dir: kitDir,
			aliases: [
				"ck",
			],
		});
		local.get("/render", (req, res) =>
			res.render(
				path.join(pagesDir, "page.html"),
				{
					label: "Menu",
				},
				{
					layout: "ck:layouts/base",
					blocks: {
						nav: "<a>from route</a>",
					},
					includes: {
						menu: "ck:partials/menu",
					},
				},
			),
		);
		local.static("/static", pagesDir, {
			renderOptions: {
				"*": {
					layout: "ck:layouts/base",
					blocks: {
						nav: "<a>from static</a>",
					},
					includes: {
						menu: "ck:partials/menu",
					},
				},
			},
		});

		const composeServer = await startServer(local);
		try {
			expect(await (await fetch(composeServer.url("/render"))).text()).toBe(
				"<header><a>from route</a></header><aside><nav>Menu</nav></aside><main><p>Treść</p></main>",
			);
			expect(
				await (await fetch(composeServer.url("/static/page"))).text(),
			).toBe(
				"<header><a>from static</a></header><aside><nav></nav></aside><main><p>Treść</p></main>",
			);
		} finally {
			await composeServer.close();
		}
	});
});
