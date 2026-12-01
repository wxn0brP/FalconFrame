import { ErrorHandlers } from "../../src/error-handlers";
import type { FFRequest } from "../../src/types";

export function fakeFF(overrides: Record<string, any> = {}) {
	return {
		errorHandlers: new ErrorHandlers(),
		logger: {
			error() {},
			warn() {},
			info() {},
			debug() {},
		},
		config: {
			debug: {},
		},
		getVar() {
			return undefined;
		},
		...overrides,
	};
}

export function fakeRequest(overrides: Record<string, any> = {}) {
	return {
		method: "GET",
		url: "/",
		path: "/",
		headers: {},
		query: {},
		cookies: {},
		params: {},
		body: {},
		isBodyParsed: true,
		socket: {
			remoteAddress: "127.0.0.1",
		},
		...overrides,
	} as FFRequest;
}

export function fakeResponse(
	ff = fakeFF(),
	overrides: Record<string, any> = {},
) {
	const res: any = {
		statusCode: 200,
		headers: {},
		headersSent: false,
		writableEnded: false,
		destroyed: false,
		body: undefined,
		FF: ff,
		status(code: number) {
			this.statusCode = code;
			return this;
		},
		setHeader(name: string, value: any) {
			this.headers[name.toLowerCase()] = value;
			return this;
		},
		getHeader(name: string) {
			return this.headers[name.toLowerCase()];
		},
		removeHeader(name: string) {
			delete this.headers[name.toLowerCase()];
			return this;
		},
		appendHeader(name: string, value: any) {
			const key = name.toLowerCase();
			const current = this.headers[key];
			this.headers[key] = current ? `${current}, ${value}` : value;
			return this;
		},
		end(data?: any) {
			if (data !== undefined) this.body = data;
			this.writableEnded = true;
			return this;
		},
		json(data: any) {
			this.headers["content-type"] = "application/json";
			this.body = data;
			this.writableEnded = true;
			return this;
		},
		write(data: any) {
			this.body = (this.body ?? "") + data;
			return true;
		},
		writeHead() {
			this.headersSent = true;
			return this;
		},
		flushHeaders() {
			this.headersSent = true;
		},
		on() {},
		once() {},
		destroy() {
			this.destroyed = true;
		},
		...overrides,
	};

	return res;
}
