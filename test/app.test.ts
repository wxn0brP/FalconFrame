import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { FalconFrame } from "../src";
import { validateBody } from "../src/valid";
import { startServer } from "./support/server";

function createApp() {
	return new FalconFrame({
		loggerOpts: {
			transports: [],
		},
	});
}

let port: number;
let close: () => Promise<void>;

beforeAll(async () => {
	const app = createApp();
	app.setOrigin("https://example.com");

	app.get("/hello", () => "hello");
	app.get("/object", () => ({
		answer: 42,
	}));
	app.get("/params/:id", (req, res) =>
		res.json({
			params: req.params,
			query: req.query,
		}),
	);
	app.get("/cookies", (req, res) => res.json(req.cookies));

	app.use("/mw", (req: any, _res, next) => {
		req.trace = [
			"a",
		];
		next();
	});
	app.use("/mw", (req: any, _res, next) => {
		req.trace.push("b");
		next();
	});
	app.get("/mw", (req: any, res) => res.json(req.trace));
	app.use("/middleware-string", () => "from middleware");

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
			age: "required|number|min:18",
		}),
		(req, res) =>
			res.json({
				valid: true,
			}),
	);

	app.get("/throw", () => {
		throw new Error("boom");
	});
	app.get("/reroute", req =>
		req.reRoute(r => {
			r.method = "POST";
			r.url = "/echo";
			r.body = {
				rerouted: true,
			};
		}),
	);
	app.post("/only-post", (req, res) =>
		res.json({
			method: "post",
		}),
	);

	const api = app.router("/api");
	api.get("/users/:id", (req, res) =>
		res.json({
			id: req.params.id,
		}),
	);

	const started = await startServer(app);
	port = started.port;
	close = started.close;
});

afterAll(async () => {
	await close();
});

function url(pathname: string) {
	return `http://127.0.0.1:${port}${pathname}`;
}

describe("routing", () => {
	test("1. returns string route results", async () => {
		const res = await fetch(url("/hello"));

		expect(res.status).toBe(200);
		expect(await res.text()).toBe("hello");
	});

	test("2. serializes object route results as JSON", async () => {
		const res = await fetch(url("/object"));

		expect(await res.json()).toEqual({
			answer: 42,
		});
	});

	test("3. extracts params and query strings", async () => {
		const res = await fetch(url("/params/42?mode=full"));

		expect(await res.json()).toEqual({
			params: {
				id: "42",
			},
			query: {
				mode: "full",
			},
		});
	});

	test("4. parses cookies", async () => {
		const res = await fetch(url("/cookies"), {
			headers: {
				cookie: "session=abc; theme=dark%20mode",
			},
		});

		expect(await res.json()).toEqual({
			session: "abc",
			theme: "dark mode",
		});
	});

	test("5. runs use middlewares before the route", async () => {
		const res = await fetch(url("/mw"));

		expect(await res.json()).toEqual([
			"a",
			"b",
		]);
	});

	test("6. ends the response with a middleware result", async () => {
		const res = await fetch(url("/middleware-string"));

		expect(await res.text()).toBe("from middleware");
	});

	test("7. mounts nested routers", async () => {
		const res = await fetch(url("/api/users/7"));

		expect(await res.json()).toEqual({
			id: "7",
		});
	});

	test("8. filters routes by method", async () => {
		expect((await fetch(url("/only-post"))).status).toBe(404);
		expect(
			await (
				await fetch(url("/only-post"), {
					method: "POST",
				})
			).json(),
		).toEqual({
			method: "post",
		});
	});

	test("9. rewrites the request with reRoute", async () => {
		const res = await fetch(url("/reroute"));

		expect(await res.json()).toEqual({
			body: {
				rerouted: true,
			},
			parsed: false,
		});
	});
});

describe("errors", () => {
	test("10. returns the default text 404", async () => {
		const res = await fetch(url("/missing"));

		expect(res.status).toBe(404);
		expect(await res.text()).toBe("404: File had second thoughts");
	});

	test("11. returns a JSON 404 for API clients", async () => {
		const res = await fetch(url("/missing"), {
			headers: {
				accept: "application/json",
			},
		});

		expect(await res.json()).toEqual({
			err: true,
			msg: "Not Found",
		});
	});

	test("12. returns the default text 500", async () => {
		const res = await fetch(url("/throw"));

		expect(res.status).toBe(500);
		expect(await res.text()).toBe("500: The code had an existential crisis");
	});

	test("13. returns a JSON 500 for API clients", async () => {
		const res = await fetch(url("/throw"), {
			headers: {
				accept: "application/json",
			},
		});

		expect(await res.json()).toEqual({
			err: true,
			msg: "Internal Server Error",
		});
	});
});

describe("body parsing and validation", () => {
	test("14. parses JSON bodies", async () => {
		const res = await fetch(url("/echo"), {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: JSON.stringify({
				name: "John",
			}),
		});

		expect(await res.json()).toEqual({
			body: {
				name: "John",
			},
			parsed: true,
		});
	});

	test("15. ignores invalid JSON and continues", async () => {
		const res = await fetch(url("/echo"), {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: "{invalid",
		});

		expect(await res.json()).toEqual({
			body: {},
			parsed: false,
		});
	});

	test("16. accepts a valid body", async () => {
		const res = await fetch(url("/validate"), {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: JSON.stringify({
				name: "Ala",
				age: 20,
			}),
		});

		expect(await res.json()).toEqual({
			valid: true,
		});
	});

	test("17. responds with 400 for an invalid body", async () => {
		const res = await fetch(url("/validate"), {
			method: "POST",
			headers: {
				"content-type": "application/json",
			},
			body: JSON.stringify({
				name: "Ala",
				age: 10,
			}),
		});

		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({
			err: true,
			msg: "Bad request",
			errors: {
				age: [
					"age must be at least 18",
				],
			},
		});
	});
});

describe("CORS", () => {
	test("18. allows the configured origin", async () => {
		const res = await fetch(url("/hello"), {
			headers: {
				origin: "https://example.com",
			},
		});

		expect(res.headers.get("access-control-allow-origin")).toBe(
			"https://example.com",
		);
	});

	test("19. rejects other origins", async () => {
		const res = await fetch(url("/hello"), {
			headers: {
				origin: "https://other.com",
			},
		});

		expect(res.headers.get("access-control-allow-origin")).toBeNull();
	});
});
