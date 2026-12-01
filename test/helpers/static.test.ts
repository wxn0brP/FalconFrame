import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import path from "path";
import { FalconFrame } from "../../src";
import { rawRequest, startServer } from "../support/server";

const fixtures = path.join(import.meta.dir, "..", "fixtures", "static");
const hello = path.join(fixtures, "hello.txt");

let port: number;
let close: () => Promise<void>;

beforeAll(async () => {
	const app = new FalconFrame({
		loggerOpts: {
			transports: [],
		},
	});
	app.static("/assets", fixtures);
	app.file("/download", hello, {
		utf8: false,
	});

	const started = await startServer(app);
	port = started.port;
	close = started.close;
});

afterAll(async () => {
	await close();
});

describe("static files", () => {
	test("1. serves a text file", async () => {
		const res = await rawRequest(port, "/assets/hello.txt");

		expect(res.status).toBe(200);
		expect(res.headers["content-type"]).toBe("text/plain; charset=utf-8");
		expect(res.body.toString()).toBe("hello static\n");
	});

	test("2. returns 304 for a matching ETag", async () => {
		const first = await rawRequest(port, "/assets/hello.txt");
		const second = await rawRequest(port, "/assets/hello.txt", {
			headers: {
				"if-none-match": first.headers.etag as string,
			},
		});

		expect(second.status).toBe(304);
		expect(second.body).toHaveLength(0);
	});

	test("3. redirects directories and serves the index", async () => {
		const redirect = await rawRequest(port, "/assets/sub");
		expect(redirect.status).toBe(303);
		expect(redirect.headers.location).toBe("/assets/sub/");

		const index = await rawRequest(port, "/assets/sub/");
		expect(index.body.toString()).toContain("sub index");
	});

	test("4. blocks dotfiles and returns 404 for missing files", async () => {
		expect((await rawRequest(port, "/assets/.secret")).status).toBe(404);
		expect((await rawRequest(port, "/assets/missing.txt")).status).toBe(404);
	});

	test("5. serves a single file with a custom charset option", async () => {
		const res = await rawRequest(port, "/download");

		expect(res.status).toBe(200);
		expect(res.headers["content-type"]).toBe("text/plain");
		expect(res.body.toString()).toBe("hello static\n");
	});
});
