import { describe, expect, test } from "bun:test";
import { FalconFrame } from "../../src";
import { validateBody, validateParams, validateQuery } from "../../src/valid";
import { fakeRequest, fakeResponse } from "../support/fakes";

function createApp() {
	return new FalconFrame({
		loggerOpts: {
			transports: [],
		},
	});
}

describe("buildOpenApi", () => {
	test("1. builds a document with the default info and summary", () => {
		const app = createApp();
		app.get("/ping", () => "pong");

		const spec = app.openapi();

		expect(spec.openapi).toBe("3.0.3");
		expect(spec.info.title).toBe("FalconFrame API");
		expect(spec.paths["/ping"].get.summary).toBe("GET /ping");
		expect(spec.paths["/ping"].get.responses).toEqual({
			"200": {
				description: "OK",
			},
		});
	});

	test("2. describes body, path and query validation", () => {
		const app = createApp();
		app.post(
			"/register",
			validateBody({
				username: "required|string|min:3",
				email: "optional|email",
			}),
			() => {},
		);
		app.get(
			"/users/:id",
			validateParams({
				id: "required|integer|min:1",
			}),
			() => {},
		);
		app.get(
			"/search",
			validateQuery({
				q: "required|string",
				page: "optional|integer",
			}),
			() => {},
		);

		const spec = app.openapi({
			title: "Test API",
			servers: [
				{
					url: "http://localhost",
				},
			],
		});

		expect(spec.info.title).toBe("Test API");
		expect(spec.servers).toEqual([
			{
				url: "http://localhost",
			},
		]);

		const body = spec.paths["/register"].post.requestBody;
		expect(body.required).toBe(true);
		expect(body.content["application/json"].schema.required).toEqual([
			"username",
		]);
		expect(body.content["application/json"].schema.properties.email).toEqual({
			type: "string",
			format: "email",
			nullable: true,
		});

		expect(spec.paths["/users/{id}"].get.parameters).toEqual([
			{
				name: "id",
				in: "path",
				required: true,
				schema: {
					type: "integer",
					minimum: 1,
				},
			},
		]);

		expect(spec.paths["/search"].get.parameters).toEqual([
			{
				name: "q",
				in: "query",
				required: true,
				schema: {
					type: "string",
				},
			},
			{
				name: "page",
				in: "query",
				required: false,
				schema: {
					type: "integer",
					nullable: true,
				},
			},
		]);

		for (const path of [
			"/register",
			"/users/{id}",
			"/search",
		]) {
			const method = path === "/register" ? "post" : "get";
			expect(spec.paths[path][method].responses["400"]).toEqual({
				description: "Validation error",
			});
		}
	});

	test("3. applies describe metadata on nested routers", () => {
		const app = createApp();
		const api = app.router("/api");
		api.get(
			"/users/:id",
			validateParams({
				id: "optional|integer",
			}),
			() => {},
		);

		expect(
			app.describe("get", "/api/users/:id", {
				summary: "Get user",
				description: "Returns one user",
				tags: [
					"users",
				],
				operationId: "getUser",
				deprecated: true,
				responses: {
					"201": "Created",
				},
			}),
		).toBe(true);

		const op = app.openapi().paths["/api/users/{id}"].get;
		expect(op.summary).toBe("Get user");
		expect(op.description).toBe("Returns one user");
		expect(op.tags).toEqual([
			"users",
		]);
		expect(op.operationId).toBe("getUser");
		expect(op.deprecated).toBe(true);
		expect(op.responses).toEqual({
			"201": {
				description: "Created",
			},
			"400": {
				description: "Validation error",
			},
		});
		expect(op.parameters[0].schema.nullable).toBeUndefined();
	});

	test("4. omits wildcard routes and maps enum values to schema types", () => {
		const app = createApp();
		app.get("/files/*", () => {});
		app.get(
			"/flags",
			validateQuery({
				active: "required|boolean|in:true,false",
				state: "required|integer|in:1,2",
			}),
			() => {},
		);

		const spec = app.openapi();
		expect(spec.paths["/files/*"]).toBeUndefined();
		expect(spec.paths["/flags"].get.parameters[0].schema.enum).toEqual([
			true,
			false,
		]);
		expect(spec.paths["/flags"].get.parameters[1].schema.enum).toEqual([
			1,
			2,
		]);
	});

	test("5. mounts the document at opts.path with a default", () => {
		const app = createApp();
		app.serveOpenApi({
			title: "Documented API",
		});
		app.serveOpenApi({
			path: "/docs/spec.json",
			title: "Custom",
		});

		const paths = app.middlewares
			.filter(m => !m.use && m.method === "get")
			.map(m => m.path);
		expect(paths).toContain("/openapi.json");
		expect(paths).toContain("/docs/spec.json");

		const route = app.middlewares.find(m => m.path === "/docs/spec.json");
		const spec = route!.middleware(
			fakeRequest(),
			fakeResponse(),
			async () => {},
		);
		expect(spec.info.title).toBe("Custom");
		expect(spec.path).toBeUndefined();
	});
});
