# OpenAPI

FalconFrame builds an OpenAPI 3.0.3 document from registered routes and validation schemas. No separate schema definitions are needed: the same `validateBody`, `validateQuery` and `validateParams` calls that validate requests also describe them.

## Serving the document

```typescript
app.serveOpenApi({
  path: "/openapi.json",
  title: "My API",
  version: "1.0.0",
  description: "Example service",
  servers: [{ url: "https://api.example.com" }],
});
```

`serveOpenApi` registers a GET endpoint at `path`, which defaults to `/openapi.json`. The document is built on each request, so routes registered later are included automatically.

Use `app.openapi(opts)` to get the plain object instead of mounting a route:

```typescript
const spec = app.openapi({ title: "My API" });
```

## How schemas are collected

Validation middleware attaches its schema to the route when it is registered with `addRoute` (`app.get`, `app.post`, and so on). Nested routers are traversed with their prefixes intact. Middleware registered with `app.use` is not treated as an endpoint.

```typescript
app.post("/register",
  validateBody({
    username: "required|string|min:3|max:20",
    email: "required|email",
    age: "optional|integer|min:18"
  }),
  handler
);
```

This produces a `requestBody` with `application/json` schema, `required` fields and `nullable: true` for optional fields.

## Parameters

Path segments declared with `:name` become required path parameters. When `validateParams` is present, its rules are used for the parameter schema; otherwise the parameter is typed as a string.

```typescript
app.get("/users/:id",
  validateParams({ id: "required|integer|min:1" }),
  handler
);
```

`validateQuery` adds `in: "query"` parameters. Any route with validation also gets a documented `400` response.

## Rule mapping

| Rule | OpenAPI output |
|------|----------------|
| `string`, `str`, `s` | `type: string` |
| `number`, `num`, `n` | `type: number` |
| `integer`, `int`, `i` | `type: integer` |
| `boolean`, `bool`, `b` | `type: boolean` |
| `array`, `arr`, `a` | `type: array` with empty `items` |
| `object`, `obj`, `o` | `type: object` |
| `min:N`, `max:N` | `minLength`/`maxLength`, `minimum`/`maximum` or `minItems`/`maxItems` |
| `between:min,max` | both bounds for the inferred type |
| `in:a,b` | `enum` |
| `not_in:a,b` | `not.enum` |
| `email` | `format: email` |
| `regexRules` entry | `pattern` |
| `required`, `r` | field added to `required` |
| `optional`, `nullable`, `opt` | `nullable: true` |

`same` and `different` have no OpenAPI equivalent and are omitted from the schema. They still run during validation.

## Route metadata

Use `describe()` to add summary, description, tags, operation id or deprecation. It returns `true` when a matching route was found.

```typescript
app.describe("get", "/users/:id", {
  summary: "Get a user",
  description: "Returns a single user by id",
  tags: ["users"],
  operationId: "getUser",
  deprecated: false,
});
```

`describe` works on the app and on nested routers created with `app.router()`. When no summary is given, the generated summary is the uppercased method followed by the path.

`responses` replaces the default `200` response with a map of status codes to descriptions. A documented `400` is still added when the route has validation.

```typescript
app.describe("post", "/users", {
  responses: { "201": "Created" },
});
```

Routes whose path contains `*` are omitted because wildcards have no OpenAPI path-template equivalent.
