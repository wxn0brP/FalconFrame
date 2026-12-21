import type http from "http";
import type https from "https";

export interface CloseOptions {
	/** Maximum time in ms to wait for in-flight requests. */
	timeout?: number;
}

type ManagedServer = http.Server | https.Server;

function waitForSockets(sockets: Set<any>, timeout: number) {
	return new Promise<void>(resolve => {
		if (sockets.size === 0) return resolve();

		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			clearInterval(timer);
			clearTimeout(timeoutId);
			resolve();
		};
		const timer = setInterval(() => {
			if (sockets.size === 0) finish();
		}, 25);
		const timeoutId = setTimeout(finish, timeout);
	});
}

export class Lifecycle {
	isShuttingDown = false;

	private _servers: ManagedServer[] = [];
	private _sockets = new Set<any>();
	private _listeners = new Map<ManagedServer, (socket: any) => void>();
	private _closing?: Promise<void>;

	track(server: ManagedServer) {
		if (this._servers.includes(server)) return;
		this._servers.push(server);

		const onConnection = (socket: any) => {
			this._sockets.add(socket);
			socket.once("close", () => this._sockets.delete(socket));
		};
		server.on("connection", onConnection);
		this._listeners.set(server, onConnection);
	}

	close(opts: CloseOptions = {}, onShutdown?: () => any) {
		this._closing ??= this._close(opts, onShutdown);
		return this._closing;
	}

	private async _close(opts: CloseOptions = {}, onShutdown?: () => any) {
		this.isShuttingDown = true;

		if (onShutdown) await onShutdown();

		for (const server of this._servers) {
			if (server.listening) {
				server.close(() => {});
				server.closeIdleConnections?.();
			}
		}

		await waitForSockets(this._sockets, opts.timeout ?? 10_000);

		for (const socket of this._sockets) {
			if (!socket.destroyed) socket.destroy();
		}

		for (const [server, listener] of this._listeners) {
			server.off("connection", listener);
		}
		this._listeners.clear();
		this._sockets.clear();
		this._servers = [];
	}
}
