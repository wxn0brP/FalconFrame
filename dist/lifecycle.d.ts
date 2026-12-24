import type http from "http";
import type https from "https";
export interface CloseOptions {
    /** Maximum time in ms to wait for in-flight requests. */
    timeout?: number;
}
type ManagedServer = http.Server | https.Server;
export declare class Lifecycle {
    isShuttingDown: boolean;
    private _servers;
    private _sockets;
    private _listeners;
    private _closing?;
    track(server: ManagedServer): void;
    close(opts?: CloseOptions, onShutdown?: () => any): Promise<void>;
    private _close;
}
export {};
