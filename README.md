# FalconFrame

A minimal, modular TypeScript http server library.

## Features

- Zero-dependency routing engine
- Middleware chaining
- Static file serving
- Request validation via inline schemas
- Cookie management
- Debuggable logger
- Debug panel
- Proxy-aware client IP resolution
- HTTPS via environment variables, both servers with `app.l()`
- Body limits and read timeouts
- Compression middleware
- OpenAPI 3.0.3 generation from validation schemas
- HTML template engine with layout chains, blocks and yield
- Server-Sent Events
- npm template packs with templates, layouts, and partials
- API JSON error handlers and graceful shutdown hooks

## Installation

```bash
bun add @wxn0brp/falcon-frame
```

## API Review

A single-file tour of the library's API, combining routing, validation, templates, SSE, OpenAPI, error handling and shutdown in one place. It is a feature showcase rather than a recommended production layout.

```ts
import FalconFrame, {
    compressionMiddleware,
    validateBody,
    validateParams,
    validateQuery,
} from "@wxn0brp/falcon-frame";

const app = new FalconFrame({
    bodyLimit: "1m",
    bodyTimeout: 15_000,
    proxy: "auto", // trust X-Forwarded-* only from loopback proxies (nginx, tunnels)
    accessLog: true,
    xRequestId: "auto", // sets req.id and the x-request-id response header
});

const tasks = new Map<number, { id: number; title: string; done: boolean }>();
let nextId = 1;

// Error responses: API routers get JSON errors by default, these override the defaults
app.errorHandlers.set400Formatter(errors => ({ error: "validation_failed", fields: errors }));
app.errorHandlers.set404((req, res) => res.status(404).json({ error: "not_found", path: req.path }));
app.errorHandlers.set500Api((err, req, res) => {
    console.error(err);
    return res.status(500).json({ error: "internal_error" });
});

// Compression (Brotli/gzip based on Accept-Encoding) and a middleware awaiting downstream
app.use(compressionMiddleware);
app.use(async (req, res, next) => {
    const start = Date.now();
    await next();
    const ms = Date.now() - start;
    if (ms > 500) console.warn(`slow request: ${req.method} ${req.path} (${ms}ms)`);
});

app.debug(); // /debug request inspector, token printed on listen
app.setOrigin(["https://example.com"]);
app.setVar("views", "views");
app.setVar("layout", "layouts/main.html");
app.static("/assets", "public", { render: false });

// Server-rendered page using the template engine and layout chain
app.get("/", (req, res) => {
    res.render("index", { tasks: [...tasks.values()] });
});

// Nested router: /api prefix, JSON error handlers, API-first design
const api = app.router("/api");

const requireAuth = (req, res, next) => {
    if (req.cookies.session !== "admin") {
        return res.status(401).json({ error: "unauthorized" });
    }
    return next();
};

api.post(
    "/login",
    validateBody({ username: "required|string", password: "required|string" }),
    (req, res) => {
        if (req.body.username === "admin" && req.body.password === "hunter2") {
            res.cookie("session", "admin", {
                httpOnly: true,
                sameSite: "Lax",
                maxAge: 3600,
            });
            return { ok: true };
        }
        return res.status(401).json({ error: "invalid_credentials" });
    },
);

api.post("/logout", (req, res) => {
    res.clearCookie("session");
    return { ok: true };
});

// Server-Sent Events: broadcast changes to connected browsers
const events = api.sse("/events", (req, res) => {
    res.sseSend({ type: "connected", id: req.sseId });
});

// Query and params validation coerces "42" to 42 before the handler runs
api.get(
    "/tasks",
    validateQuery({ page: "optional|integer|min:1" }),
    (req, res) => ({ page: req.query.page ?? 1, items: [...tasks.values()] }),
);

api.post("/tasks", requireAuth, (req, res) => {
    // Validate on demand with a regex rule, using the configured 400 formatter
    const { valid, validErrors } = req.valid(
        {
            title: "required|string|min:3|max:80",
            tags: "optional|array|max:5",
        },
        { title: /^[A-Z].*/ },
    );
    if (!valid) return res.status(400).json({ fields: validErrors });

    const task = { id: nextId++, title: req.body.title, done: false };
    tasks.set(task.id, task);
    events.sendAll({ type: "task.created", task });
    res.status(201);
    return task; // returning an object sends JSON
});

api.patch(
    "/tasks/:id",
    requireAuth,
    validateParams({ id: "required|integer|min:1" }), // coerces "1" to 1
    (req, res) => {
        const { valid, validErrors } = req.valid({ done: "required|boolean" });
        if (!valid) return res.status(400).json({ fields: validErrors });

        const task = tasks.get(req.params.id as number); // coerced by validateParams
        if (!task) return res.status(404).json({ error: "task_not_found" });
        task.done = req.body.done;
        events.sendAll({ type: "task.updated", task });
        return task;
    },
);

// OpenAPI 3.0.3 built from the registered routes and validation schemas
app.describe("get", "/api/tasks", {
    summary: "List tasks",
    tags: ["tasks"],
});
app.serveOpenApi({ title: "Tasks API", version: "1.0.0" });

// Shutdown hooks run first, then SSE streams are closed and in-flight requests drained
app.onShutdown(() => console.log("shutting down"));
app.l(3000); // or PORT from the environment; HTTPS starts with HTTPS_KEY + HTTPS_CERT
process.once("SIGINT", () => app.close());
process.once("SIGTERM", () => app.close());
```

## License

Published under the MIT license.
