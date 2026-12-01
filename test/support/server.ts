import http from "http";
import type { FalconFrame } from "../../src";

export interface RawResponse {
	status: number;
	headers: http.IncomingHttpHeaders;
	body: Buffer;
}

export async function startServer(app: FalconFrame<any>) {
	const server = app.listen(0);

	await new Promise<void>(resolve => {
		if (server.listening) return resolve();
		server.once("listening", () => resolve());
	});

	const address = server.address();
	const port = typeof address === "object" && address ? address.port : 0;

	return {
		server,
		port,
		url: (path = "/") => `http://127.0.0.1:${port}${path}`,
		close: () =>
			new Promise<void>((resolve, reject) => {
				server.closeIdleConnections?.();
				server.closeAllConnections?.();
				server.close(error => (error ? reject(error) : resolve()));
			}),
	};
}

export function rawRequest(
	port: number,
	path: string,
	opts: {
		method?: string;
		headers?: Record<string, string>;
		body?: string | Buffer;
	} = {},
): Promise<RawResponse> {
	return new Promise((resolve, reject) => {
		const req = http.request(
			{
				host: "127.0.0.1",
				port,
				path,
				method: opts.method ?? "GET",
				headers: opts.headers,
			},
			res => {
				const chunks: Buffer[] = [];
				res.on("data", chunk => chunks.push(chunk));
				res.on("end", () =>
					resolve({
						status: res.statusCode ?? 0,
						headers: res.headers,
						body: Buffer.concat(chunks),
					}),
				);
			},
		);

		req.on("error", reject);
		if (opts.body !== undefined) req.write(opts.body);
		req.end();
	});
}
