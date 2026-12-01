import { describe, expect, test } from "bun:test";
import { Readable } from "stream";
import { getContentType, getRawBody, parseLimit } from "../../src/body-utils";
import { fakeFF, fakeRequest, fakeResponse } from "../support/fakes";

function rawRequest(chunks: string[]) {
	const req: any = Readable.from(chunks.map(chunk => Buffer.from(chunk)));
	req.headers = {};
	const ff = fakeFF();
	req.FF = ff;
	return {
		req,
		ff,
	};
}

describe("parseLimit", () => {
	test("1. parses plain values and units", () => {
		expect(parseLimit("100")).toBe(100);
		expect(parseLimit("1k")).toBe(1024);
		expect(parseLimit("10m")).toBe(10 * 1024 * 1024);
		expect(parseLimit(42)).toBe(42);
	});

	test("2. returns 0 for empty values", () => {
		expect(parseLimit("")).toBe(0);
		expect(parseLimit(0)).toBe(0);
	});

	test("3. throws on invalid values", () => {
		expect(() => parseLimit("abc")).toThrow("Invalid body limit: abc");
	});
});

describe("getContentType", () => {
	test("4. strips parameters and lowercases the type", () => {
		const req = fakeRequest({
			headers: {
				"content-type": "Application/JSON; charset=utf-8",
			},
		});

		expect(getContentType(req)).toBe("application/json");
	});
});

describe("getRawBody", () => {
	test("5. concatenates all chunks", async () => {
		const { req } = rawRequest([
			"hello ",
			"world",
		]);
		const res = fakeResponse();

		expect(await getRawBody(req, res, 1024)).toBe("hello world");
	});

	test("6. rejects bodies above the limit", async () => {
		const { req, ff } = rawRequest([
			"0123456789",
		]);
		const res = fakeResponse(ff);

		await expect(getRawBody(req, res, 5)).rejects.toThrow("Payload Too Large");
		expect(res.statusCode).toBe(413);
	});

	test("7. rejects when the stream errors", async () => {
		const req: any = new Readable({
			read() {
				this.destroy(new Error("stream boom"));
			},
		});
		req.headers = {};

		await expect(getRawBody(req, fakeResponse(), 1024)).rejects.toThrow(
			"stream boom",
		);
	});
});
