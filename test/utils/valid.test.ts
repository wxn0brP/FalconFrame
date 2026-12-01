import { describe, expect, test } from "bun:test";
import { validate, validateBody } from "../../src/valid";
import { fakeFF, fakeRequest, fakeResponse } from "../support/fakes";

function run(schema: Record<string, string>, data: any, regexRules?: any) {
	return validate({
		schema,
		data,
		regexRules,
		isBodyParsed: true,
	});
}

describe("validate", () => {
	test("1. rejects requests whose body was not parsed", () => {
		const result = validate({
			schema: {
				name: "required",
			},
			data: undefined,
			regexRules: {},
			isBodyParsed: false,
		});

		expect(result.valid).toBe(false);
		expect(result.validErrors._body[0]).toContain("could not be parsed");
	});

	test("2. validates required and optional fields", () => {
		expect(
			run(
				{
					name: "required",
				},
				{},
			).validErrors.name,
		).toEqual([
			"name is required",
		]);
		expect(
			run(
				{
					count: "required",
				},
				{
					count: 0,
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					email: "optional|email",
				},
				{
					email: undefined,
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					email: "optional|email",
				},
				{
					email: "bad",
				},
			).valid,
		).toBe(false);
	});

	test("3. validates primitive types", () => {
		expect(
			run(
				{
					v: "string",
				},
				{
					v: "x",
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					v: "string",
				},
				{
					v: 1,
				},
			).valid,
		).toBe(false);
		expect(
			run(
				{
					v: "number",
				},
				{
					v: 1,
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					v: "integer",
				},
				{
					v: 1.5,
				},
			).valid,
		).toBe(false);
		expect(
			run(
				{
					v: "boolean",
				},
				{
					v: true,
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					v: "array",
				},
				{
					v: [],
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					v: "object",
				},
				{
					v: [],
				},
			).valid,
		).toBe(false);
	});

	test("4. validates min, max and between", () => {
		expect(
			run(
				{
					v: "string|min:3",
				},
				{
					v: "ab",
				},
			).validErrors.v,
		).toEqual([
			"v must be at least 3 characters long",
		]);
		expect(
			run(
				{
					v: "number|max:3",
				},
				{
					v: 4,
				},
			).validErrors.v,
		).toEqual([
			"v must not exceed 3",
		]);
		expect(
			run(
				{
					v: "number|between:1,3",
				},
				{
					v: 2,
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					v: "number|between:1,3",
				},
				{
					v: 4,
				},
			).valid,
		).toBe(false);
	});

	test("5. validates in and not_in", () => {
		expect(
			run(
				{
					v: "in:a,b",
				},
				{
					v: "b",
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					v: "in:a,b",
				},
				{
					v: "c",
				},
			).validErrors.v,
		).toEqual([
			"v must be one of: a, b",
		]);
		expect(
			run(
				{
					v: "not_in:a,b",
				},
				{
					v: "a",
				},
			).valid,
		).toBe(false);
	});

	test("6. validates email, same and diff", () => {
		expect(
			run(
				{
					v: "email",
				},
				{
					v: "a@b.co",
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					v: "email",
				},
				{
					v: "a@b",
				},
			).valid,
		).toBe(false);
		expect(
			run(
				{
					a: "same:b",
				},
				{
					a: "x",
					b: "x",
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					a: "same:b",
				},
				{
					a: "x",
					b: "y",
				},
			).valid,
		).toBe(false);
		expect(
			run(
				{
					a: "diff:b",
				},
				{
					a: "x",
					b: "x",
				},
			).valid,
		).toBe(false);
	});

	test("7. applies regex rules", () => {
		expect(
			run(
				{
					site: "string",
				},
				{
					site: "https://example.com",
				},
				{
					site: /^https?:\/\//,
				},
			).valid,
		).toBe(true);
		expect(
			run(
				{
					site: "string",
				},
				{
					site: "nope",
				},
				{
					site: "^https?://",
				},
			).validErrors.site,
		).toEqual([
			"site format is invalid",
		]);
	});
});

describe("validateBody", () => {
	test("8. calls next when the body is valid", () => {
		const req = fakeRequest({
			valid: () => ({
				valid: true,
				validErrors: {},
			}),
		});
		const res = fakeResponse();
		let called = 0;

		validateBody({
			name: "required",
		})(req, res, async () => {
			called++;
		});

		expect(called).toBe(1);
		expect(res.writableEnded).toBe(false);
	});

	test("9. responds with 400 when invalid", () => {
		const errors = {
			name: [
				"name is required",
			],
		};
		const req = fakeRequest({
			valid: () => ({
				valid: false,
				validErrors: errors,
			}),
		});
		const ff = fakeFF();
		const res = fakeResponse(ff);
		let called = 0;

		validateBody({
			name: "required",
		})(req, res, async () => {
			called++;
		});

		expect(called).toBe(0);
		expect(res.statusCode).toBe(400);
		expect(res.body).toEqual({
			err: true,
			msg: "Bad request",
			errors,
		});
	});
});
