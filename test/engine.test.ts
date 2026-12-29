import { beforeAll, describe, expect, test } from "bun:test";
import { FalconFrame, OfflineEngine } from "../src";
import { validateBody, validateQuery } from "../src/valid";

let engine: OfflineEngine;

beforeAll(() => {
	const app = new FalconFrame({
		loggerOpts: {
			transports: [],
		},
	});

	app.get("/hello", () => "hello");
	app.get("/json", (req, res) =>
		res.json({
			params: req.params,
			query: req.query,
		}),
	);
	app.get("/user/:id", (req, res) =>
		res.json({
			id: req.params.id,
		}),
	);
	app.post("/echo", (req, res) =>
		res.json({
			body: req.body,
			parsed: req.isBodyParsed,
		}),
	);
	app.post(
		"/validate",
		validateBody({
			name: "required|string",
		}),
		(req, res) =>
			res.json({
				valid: true,
			}),
	);
	app.get("/throw", () => {
		throw new Error("boom");
	});

	const api = app.router("/api");
	api.get("/users/:id", (req, res) =>
		res.json({
			id: req.params.id,
		}),
	);

	engine = new OfflineEngine(app);
});

describe("OfflineEngine", () => {
	test("1. returns string route results", async () => {
		const res = await engine.handle({
			url: "/hello",
		});

		expect(res.status).toBe(200);
		expect(res.body).toBe("hello");
	});

	test("2. parses params and query strings", async () => {
		const res = await engine.handle({
			url: "/json?id=1",
		});

		expect(res.body).toEqual({
			params: {},
			query: {
				id: "1",
			},
		});
	});

	test("3. parses JSON bodies from objects", async () => {
		const res = await engine.handle({
			url: "/echo",
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: {
				name: "John",
			},
		});

		expect(res.body).toEqual({
			body: {
				name: "John",
			},
			parsed: true,
		});
	});

	test("4. validates bodies", async () => {
		const res = await engine.handle({
			url: "/validate",
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: {},
		});

		expect(res.status).toBe(400);
		expect(res.body).toEqual({
			err: true,
			msg: "Bad request",
			errors: {
				name: [
					"name is required",
					"name must be a string",
				],
			},
		});
	});

	test("5. returns 404 for unknown paths", async () => {
		const res = await engine.handle({
			url: "/missing",
		});

		expect(res.status).toBe(404);
		expect(res.body).toBe("404: File had second thoughts");
	});

	test("6. catches route errors as 500", async () => {
		const res = await engine.handle({
			url: "/throw",
		});

		expect(res.status).toBe(500);
		expect(res.body).toBe("500: The code had an existential crisis");
	});

	test("7. supports nested routers", async () => {
		const res = await engine.handle({
			url: "/api/users/7",
		});

		expect(res.body).toEqual({
			id: "7",
		});
	});
});

describe("route-level middleware", () => {
	test("scopes leading handlers to the route method and exact path", async () => {
		const app = new FalconFrame({
			loggerOpts: {
				transports: [],
			},
		});
		const calls: string[] = [];

		app.get(
			"/search",
			validateQuery({
				q: "required|string",
			}),
			(_req, _res, next) => {
				calls.push("middleware");
				return next();
			},
			req => ({
				q: req.query.q,
			}),
		);
		app.post("/search", () => "posted");

		const local = new OfflineEngine(app);

		expect(
			await local.handle({
				url: "/search?q=ok",
			}),
		).toMatchObject({
			status: 200,
			body: {
				q: "ok",
			},
		});
		expect(calls).toEqual([
			"middleware",
		]);

		expect(
			await local.handle({
				url: "/search",
			}),
		).toMatchObject({
			status: 400,
		});
		expect(calls).toEqual([
			"middleware",
		]);

		calls.length = 0;

		expect(
			await local.handle({
				url: "/search",
				method: "POST",
			}),
		).toMatchObject({
			status: 200,
			body: "posted",
		});
		expect(calls).toEqual([]);

		expect(
			(
				await local.handle({
					url: "/search/extra?q=ok",
				})
			).status,
		).toBe(404);
		expect(
			(
				await local.handle({
					url: "/search/extra?q=ok",
					method: "POST",
				})
			).status,
		).toBe(404);
		expect(calls).toEqual([]);

		expect(app.openapi().paths["/search"].get.parameters).toEqual([
			{
				name: "q",
				in: "query",
				required: true,
				schema: {
					type: "string",
				},
			},
		]);
	});
});
