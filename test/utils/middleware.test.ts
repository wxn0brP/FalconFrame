import { describe, expect, test } from "bun:test";
import {
	extractParams,
	getMiddlewares,
	matchMiddleware,
	refreshParams,
} from "../../src/middleware";
import type { Middleware } from "../../src/types";

const handler = () => {};

function mw(path: string, overrides: Partial<Middleware> = {}): Middleware {
	return {
		path,
		method: "all",
		middleware: handler,
		...overrides,
	} as Middleware;
}

describe("matchMiddleware", () => {
	test("1. matches use middlewares by prefix", () => {
		const middlewares = [
			mw("/api", {
				use: true,
			}),
		];

		expect(matchMiddleware("/api/users", middlewares)).toHaveLength(1);
		expect(matchMiddleware("/other", middlewares)).toHaveLength(0);
	});

	test("2. matches exact routes", () => {
		const middlewares = [
			mw("/hello"),
		];

		expect(matchMiddleware("/hello", middlewares)).toHaveLength(1);
		expect(matchMiddleware("/hello/world", middlewares)).toHaveLength(0);
	});

	test("3. matches wildcard and parameter routes", () => {
		expect(
			matchMiddleware("/anything", [
				mw("*"),
			]),
		).toHaveLength(1);
		expect(
			matchMiddleware("/files/a/b", [
				mw("/files/*"),
			]),
		).toHaveLength(1);
		expect(
			matchMiddleware("/users/42", [
				mw("/users/:id"),
			]),
		).toHaveLength(1);
		expect(
			matchMiddleware("/users/42/posts", [
				mw("/users/:id"),
			]),
		).toHaveLength(0);
	});
});

describe("getMiddlewares", () => {
	test("4. prefixes nested router paths", () => {
		const middlewares = [
			mw("/api", {
				router: [
					mw("/users"),
					mw("/users/:id"),
				],
			}),
		];

		const result = getMiddlewares(middlewares, "/api/users/1/");

		expect(result.map(m => m.path)).toEqual([
			"/api/users",
			"/api/users/:id",
		]);
	});

	test("5. marks nested middlewares as API", () => {
		const middlewares = [
			mw("/api", {
				router: [
					mw("/users"),
				],
				api: true,
			}),
		];

		expect(getMiddlewares(middlewares, "/api/users/")[0].api).toBe(true);
	});

	test("6. skips routers that do not match", () => {
		const middlewares = [
			mw("/api", {
				router: [
					mw("/users"),
				],
			}),
		];

		expect(getMiddlewares(middlewares, "/other/")).toHaveLength(0);
	});
});

describe("extractParams", () => {
	test("7. returns an empty object without parameters", () => {
		expect(extractParams("/users", "/users")).toEqual({});
	});

	test("8. extracts named parameters", () => {
		expect(
			extractParams("/users/:userId/posts/:postId", "/users/1/posts/2"),
		).toEqual({
			userId: "1",
			postId: "2",
		});
	});
});

describe("refreshParams", () => {
	test("9. keeps coerced values for parameters present in the new path", () => {
		expect(
			refreshParams(
				{
					id: 42,
					active: false,
					stale: true,
				},
				{
					id: "42",
					active: "false",
				},
			),
		).toEqual({
			id: 42,
			active: false,
		});
	});

	test("10. uses freshly extracted strings when no coerced value exists", () => {
		expect(
			refreshParams(
				{
					other: 1,
				},
				{
					id: "5",
				},
			),
		).toEqual({
			id: "5",
		});
	});
});
