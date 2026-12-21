# Server Lifecycle

FalconFrame does not install `SIGINT` or `SIGTERM` handlers. The caller owns process lifecycle and can call `close()` from its own signal handler when needed.

## Graceful shutdown

```typescript
await app.close({ timeout: 10_000 });
```

`close()`:

1. sets `app.isShuttingDown` to `true`,
2. runs callbacks registered with `onShutdown()` in registration order,
3. disconnects all active SSE clients,
4. stops HTTP and HTTPS listeners and closes idle keep-alive connections,
5. waits up to `timeout` ms for in-flight requests, then destroys remaining sockets,
6. removes connection listeners.

The default timeout is `10000` ms and can also be set with `shutdownTimeout` in the constructor. `close()` is idempotent: repeated calls return the same promise. It is safe to call when no server was started.

```typescript
app.onShutdown(async () => {
  await db.close();
});
```

## Access log

Enable a completion log with method, path, status, duration and request id:

```typescript
const app = new FalconFrame({ accessLog: true });
```

The line is written on `res.finish`, so it includes the final status code. It is disabled by default and does not replace the existing "Incoming request" entry.

## SSE during shutdown

Every `app.sse()` manager is tracked, including managers created on nested routers. `close()` ends all active streams through `disconnectAll()`, so `server.close()` does not hang on open event streams.
