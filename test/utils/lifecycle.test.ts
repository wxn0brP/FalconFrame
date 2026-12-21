import http from "http";
import { describe, expect, test } from "bun:test";
import { resolveConfig } from "../../src/config";
import { FalconFrame } from "../../src";
import { Lifecycle } from "../../src/lifecycle";

describe("Lifecycle", () => {
	test("1. does not expose process signal handling", () => {
		const lifecycle = new Lifecycle();

		expect((lifecycle as any).registerSignals).toBeUndefined();
		expect((resolveConfig({}) as any).signals).toBeUndefined();
	});

	test("2. close is idempotent and runs shutdown callbacks once", async () => {
		const lifecycle = new Lifecycle();
		const order: string[] = [];

		const first = lifecycle.close(
			{
				timeout: 10,
			},
			async () => {
				order.push("hook");
			},
		);
		const second = lifecycle.close();

		expect(second).toBe(first);
		await first;
		expect(order).toEqual([
			"hook",
		]);
		expect(lifecycle.isShuttingDown).toBe(true);
	});

	test("3. stops a tracked server", async () => {
		const server = http.createServer();
		const lifecycle = new Lifecycle();
		lifecycle.track(server);

		await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
		expect(server.listening).toBe(true);

		await lifecycle.close({
			timeout: 10,
		});

		expect(server.listening).toBe(false);
	});
});

describe("FalconFrame.close", () => {
	test("4. runs hooks before disconnecting SSE clients", async () => {
		const app = new FalconFrame({
			loggerOpts: {
				transports: [],
			},
		});
		const order: string[] = [];

		app.onShutdown(() => {
			order.push("hook");
		});
		app.sseManagers.add({
			disconnectAll: () => order.push("sse"),
		} as any);

		await app.close();

		expect(order).toEqual([
			"hook",
			"sse",
		]);
	});
});
