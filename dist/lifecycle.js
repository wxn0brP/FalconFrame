function waitForSockets(sockets, timeout) {
    return new Promise(resolve => {
        if (sockets.size === 0)
            return resolve();
        let done = false;
        const finish = () => {
            if (done)
                return;
            done = true;
            clearInterval(timer);
            clearTimeout(timeoutId);
            resolve();
        };
        const timer = setInterval(() => {
            if (sockets.size === 0)
                finish();
        }, 25);
        const timeoutId = setTimeout(finish, timeout);
    });
}
export class Lifecycle {
    isShuttingDown = false;
    _servers = [];
    _sockets = new Set();
    _listeners = new Map();
    _closing;
    track(server) {
        if (this._servers.includes(server))
            return;
        this._servers.push(server);
        const onConnection = (socket) => {
            this._sockets.add(socket);
            socket.once("close", () => this._sockets.delete(socket));
        };
        server.on("connection", onConnection);
        this._listeners.set(server, onConnection);
    }
    close(opts = {}, onShutdown) {
        this._closing ??= this._close(opts, onShutdown);
        return this._closing;
    }
    async _close(opts = {}, onShutdown) {
        this.isShuttingDown = true;
        if (onShutdown)
            await onShutdown();
        for (const server of this._servers) {
            if (server.listening) {
                server.close(() => { });
                server.closeIdleConnections?.();
            }
        }
        await waitForSockets(this._sockets, opts.timeout ?? 10_000);
        for (const socket of this._sockets) {
            if (!socket.destroyed)
                socket.destroy();
        }
        for (const [server, listener] of this._listeners) {
            server.off("connection", listener);
        }
        this._listeners.clear();
        this._sockets.clear();
        this._servers = [];
    }
}
