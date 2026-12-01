import { describe, expect, test } from "bun:test";
import {
	ensureLeadingDot,
	getIP,
	isLoopback,
	parseCookies,
	parseListenTarget,
	resolveRequestInfo,
} from "../../src/helpers";
import { fakeRequest } from "../support/fakes";

describe("parseCookies", () => {
	test("1. parses and decodes cookies", () => {
		expect(parseCookies("session=abc; name=John%20Doe")).toEqual({
			session: "abc",
			name: "John Doe",
		});
	});

	test("2. keeps equals signs inside the value", () => {
		expect(parseCookies("token=a=b=c")).toEqual({
			token: "a=b=c",
		});
	});
});

describe("parseListenTarget", () => {
	test("3. parses ports and host:port strings", () => {
		expect(parseListenTarget(3000)).toEqual({
			port: 3000,
		});
		expect(parseListenTarget("localhost:3000")).toEqual({
			host: "localhost",
			port: 3000,
		});
	});

	test("4. parses IPv6 targets", () => {
		expect(parseListenTarget("[::1]:8080")).toEqual({
			host: "::1",
			port: 8080,
		});
		expect(parseListenTarget("::1")).toEqual({
			host: "::1",
			port: 0,
		});
	});
});

describe("isLoopback", () => {
	test("5. detects loopback addresses", () => {
		expect(isLoopback("::1")).toBe(true);
		expect(isLoopback("127.0.0.1")).toBe(true);
		expect(isLoopback("::ffff:127.0.0.1")).toBe(true);
		expect(isLoopback("8.8.8.8")).toBe(false);
	});
});

describe("resolveRequestInfo", () => {
	test("6. trusts forwarded headers from loopback in auto mode", () => {
		const req = fakeRequest({
			headers: {
				"x-forwarded-for": "203.0.113.9, 10.0.0.1",
			},
		});

		expect(resolveRequestInfo(req)).toEqual({
			socketIp: "127.0.0.1",
			ip: "203.0.113.9",
			isProxied: true,
			protocol: "http",
		});
	});

	test("7. ignores forwarded headers from remote peers", () => {
		const req = fakeRequest({
			headers: {
				"x-forwarded-for": "1.2.3.4",
			},
			socket: {
				remoteAddress: "8.8.8.8",
			},
		});

		expect(resolveRequestInfo(req).ip).toBe("8.8.8.8");
		expect(resolveRequestInfo(req, true).ip).toBe("1.2.3.4");
	});

	test("8. reads the protocol from a trusted proxy", () => {
		const req = fakeRequest({
			headers: {
				"x-forwarded-proto": "https",
			},
		});

		expect(resolveRequestInfo(req).protocol).toBe("https");
		expect(getIP(req)).toBe("127.0.0.1");
	});
});

describe("ensureLeadingDot", () => {
	test("9. adds the dot only when needed", () => {
		expect(ensureLeadingDot("html")).toBe(".html");
		expect(ensureLeadingDot(".html")).toBe(".html");
	});
});
