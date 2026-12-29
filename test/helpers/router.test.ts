import { describe, expect, test } from "bun:test";
import path from "path";
import { Router } from "../../src/router";
import { SSEManager } from "../../src/sse";

const fixtures = path.join(import.meta.dir, "..", "fixtures", "static");

describe("Router", () => {
	test("1. registers HTTP methods", () => {
		const router = new Router();
		const handler = () => {};

		router.get("/get", handler);
		router.post("/post", handler);
		router.all("/all", handler);

		expect(router.middlewares.map(m => m.method)).toEqual([
			"get",
			"post",
			"all",
		]);
	});

	test("2. turns leading handlers into middlewares", () => {
		const router = new Router();
		const first = () => {};
		const final = () => {};

		router.get("/route", first, final);

		expect(router.middlewares).toHaveLength(2);
		expect(router.middlewares[0]).toMatchObject({
			path: "/route",
			method: "get",
			middleware: first,
			route: true,
		});
		expect(router.middlewares[0].use).toBeUndefined();
		expect(router.middlewares[1]).toMatchObject({
			path: "/route",
			method: "get",
			middleware: final,
		});
	});

	test("3. mounts nested routers", () => {
		const parent = new Router();
		const child = new Router();

		parent.use("/api", child);

		expect(parent.middlewares[0]).toMatchObject({
			path: "/api",
			api: true,
		});
		expect(parent.middlewares[0].router).toBe(child.middlewares);
	});

	test("4. creates nested routers with router()", () => {
		const router = new Router();
		const api = router.router("/api", {
			api: false,
		});

		expect(api).toBeInstanceOf(Router);
		expect(router.middlewares[0].api).toBeUndefined();
	});

	test("5. registers SSE routes", () => {
		const router = new Router();
		const manager = router.sse("/events", () => {});

		expect(manager).toBeInstanceOf(SSEManager);
		expect(router.middlewares[0]).toMatchObject({
			path: "/events",
			method: "get",
		});
	});

	test("6. mounts static directories and files", () => {
		const router = new Router();

		router.static("/assets", fixtures);
		router.file("/hello", path.join(fixtures, "hello.txt"));

		expect(router.middlewares.map(m => m.path)).toEqual([
			"/assets",
			"/hello",
		]);
	});

	test("7. refuses to serve the root directory", () => {
		const router = new Router();

		expect(() => router.static("/")).toThrow("Cannot serve root directory");
	});

	test("8. marks custom parser endpoints", () => {
		const router = new Router();

		router.customParser("/raw", () => {});

		expect(router.middlewares[0]).toMatchObject({
			customParser: true,
			method: "post",
		});
	});
});
