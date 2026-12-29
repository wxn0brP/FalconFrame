import { getValidationMeta } from "./metadata";
import type {
	Method,
	Middleware,
	OpenApiOptions,
	OpenApiRouteMeta,
	ValidationMeta,
	ValidationSchema,
} from "./types";

interface SchemaObject {
	type?: string;
	format?: string;
	nullable?: boolean;
	enum?: any[];
	not?: SchemaObject;
	items?: SchemaObject;
	properties?: Record<string, SchemaObject>;
	required?: string[];
	pattern?: string;
	minLength?: number;
	maxLength?: number;
	minimum?: number;
	maximum?: number;
	minItems?: number;
	maxItems?: number;
}

interface ParsedRule {
	name: string;
	param?: string;
}

function parseRules(value: string): ParsedRule[] {
	return value.split("|").map(rule => {
		const [name, ...rest] = rule.split(":");
		return {
			name,
			param: rest.join(":"),
		};
	});
}

function normalizePath(value: string) {
	return value.replace(/\/+/g, "/").replace(/\/$/, "") || "/";
}

function paramNames(path: string) {
	return [
		...path.matchAll(/:([A-Za-z0-9_]+)/g),
	].map(match => match[1]);
}

function openApiPath(path: string) {
	return path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

function schemaToJsonSchema(
	schema: ValidationSchema,
	regexRules?: Record<string, RegExp | string>,
) {
	const properties: Record<string, SchemaObject> = {};
	const required: string[] = [];

	for (const key in schema) {
		const rules = parseRules(schema[key]);
		const names = rules.map(rule => rule.name);
		const property: SchemaObject = {};

		if (
			names.some(name =>
				[
					"string",
					"str",
					"s",
				].includes(name),
			)
		) {
			property.type = "string";
		} else if (
			names.some(name =>
				[
					"number",
					"num",
					"n",
				].includes(name),
			)
		) {
			property.type = "number";
		} else if (
			names.some(name =>
				[
					"integer",
					"int",
					"i",
				].includes(name),
			)
		) {
			property.type = "integer";
		} else if (
			names.some(name =>
				[
					"boolean",
					"bool",
					"b",
				].includes(name),
			)
		) {
			property.type = "boolean";
		} else if (
			names.some(name =>
				[
					"array",
					"arr",
					"a",
				].includes(name),
			)
		) {
			property.type = "array";
			property.items = {};
		} else if (
			names.some(name =>
				[
					"object",
					"obj",
					"o",
				].includes(name),
			)
		) {
			property.type = "object";
		}

		if (names.includes("email")) {
			property.type ??= "string";
			property.format = "email";
		}
		if (regexRules?.[key] !== undefined) {
			const rule = regexRules[key];
			property.type ??= "string";
			property.pattern = rule instanceof RegExp ? rule.source : String(rule);
		}

		const sizeRule = (name: string, apply: (value: number) => void) => {
			const rule = rules.find(item => item.name === name);
			if (rule?.param !== undefined) apply(Number(rule.param));
		};

		const isNumeric = property.type === "number" || property.type === "integer";
		const isArray = property.type === "array";
		const enumValue = (value: string) => {
			if (isNumeric) return Number(value);
			if (property.type === "boolean") return value === "true";
			return value;
		};

		sizeRule("min", value => {
			if (isNumeric) property.minimum = value;
			else if (isArray) property.minItems = value;
			else property.minLength = value;
		});
		sizeRule("max", value => {
			if (isNumeric) property.maximum = value;
			else if (isArray) property.maxItems = value;
			else property.maxLength = value;
		});

		const between = rules.find(rule => rule.name === "between");
		if (between?.param) {
			const [min, max] = between.param.split(",");
			if (isNumeric) {
				property.minimum = Number(min);
				property.maximum = Number(max);
			} else if (isArray) {
				property.minItems = Number(min);
				property.maxItems = Number(max);
			} else {
				property.minLength = Number(min);
				property.maxLength = Number(max);
			}
		}

		const inRule = rules.find(rule => rule.name === "in");
		if (inRule?.param !== undefined) {
			property.enum = inRule.param.split(",").map(enumValue);
		}

		const notInRule = rules.find(rule => rule.name === "not_in");
		if (notInRule?.param !== undefined) {
			property.not = {
				enum: notInRule.param.split(",").map(enumValue),
			};
		}

		if (
			names.some(name =>
				[
					"nullable",
					"optional",
					"opt",
				].includes(name),
			)
		) {
			property.nullable = true;
		} else if (
			names.some(name =>
				[
					"required",
					"r",
				].includes(name),
			)
		) {
			required.push(key);
		}

		properties[key] = property;
	}

	const result: SchemaObject = {
		type: "object",
		properties,
	};
	if (required.length) result.required = required;
	return result;
}

function parametersFrom(meta: ValidationMeta, location: "path" | "query") {
	const converted = schemaToJsonSchema(meta.schema, meta.regexRules);
	return Object.entries(converted.properties ?? {}).map(([name, schema]) => ({
		name,
		in: location,
		required:
			location === "path" ? true : (converted.required ?? []).includes(name),
		schema,
	}));
}

export function buildOpenApi(
	middlewares: Middleware[],
	opts: OpenApiOptions = {},
) {
	const paths: Record<string, Record<string, any>> = {};
	const seen = new Set<string>();

	const visit = (list: Middleware[], base: string) => {
		for (const middleware of list) {
			const ownPath = (middleware.path || "").replace(/\/+$/g, "");
			const fullPath = normalizePath(`${base}/${ownPath}`);
			const specPath = openApiPath(fullPath);

			// Wildcards have no OpenAPI path-template equivalent.
			if (specPath.includes("*")) continue;

			if (middleware.router) {
				visit(middleware.router, fullPath);
				continue;
			}

			if (middleware.use || middleware.route || !middleware.method) continue;
			const method = middleware.method.toLowerCase();
			if (method === "all") continue;

			const key = `${method} ${specPath}`;
			if (seen.has(key)) continue;
			seen.add(key);

			const meta = middleware.openapi;
			const responses = meta?.responses ?? {
				"200": "OK",
			};
			const operation: Record<string, any> = {
				summary: meta?.summary ?? `${method.toUpperCase()} ${specPath}`,
				responses: Object.fromEntries(
					Object.entries(responses).map(([status, description]) => [
						status,
						{
							description,
						},
					]),
				),
			};

			if (meta?.description) operation.description = meta.description;
			if (meta?.tags) operation.tags = meta.tags;
			if (meta?.deprecated) operation.deprecated = true;
			if (meta?.operationId) operation.operationId = meta.operationId;

			const validations = middleware.validation ?? [];
			const paramsMeta = validations.find(item => item.source === "params");
			const queryMeta = validations.find(item => item.source === "query");
			const bodyMeta = validations.find(item => item.source === "body");
			const parameters = [] as any[];

			for (const name of paramNames(fullPath)) {
				const rawSchema = paramsMeta
					? (schemaToJsonSchema(paramsMeta.schema, paramsMeta.regexRules)
							.properties?.[name] ?? {
							type: "string",
						})
					: {
							type: "string",
						};
				const schema = {
					...rawSchema,
				};
				delete schema.nullable;
				parameters.push({
					name,
					in: "path",
					required: true,
					schema,
				});
			}

			if (queryMeta) parameters.push(...parametersFrom(queryMeta, "query"));
			if (parameters.length) operation.parameters = parameters;

			if (bodyMeta) {
				const bodySchema = schemaToJsonSchema(
					bodyMeta.schema,
					bodyMeta.regexRules,
				);
				operation.requestBody = {
					required: (bodySchema.required ?? []).length > 0,
					content: {
						"application/json": {
							schema: bodySchema,
						},
					},
				};
			}

			if (bodyMeta || queryMeta || paramsMeta) {
				operation.responses["400"] = {
					description: "Validation error",
				};
			}

			paths[specPath] ??= {};
			paths[specPath][method] = operation;
		}
	};

	visit(middlewares, "");

	return {
		openapi: "3.0.3",
		info: {
			title: opts.title ?? "FalconFrame API",
			version: opts.version ?? "1.0.0",
			...(opts.description
				? {
						description: opts.description,
					}
				: {}),
		},
		...(opts.servers
			? {
					servers: opts.servers,
				}
			: {}),
		paths,
	};
}

export function setRouteMeta(
	middlewares: Middleware[],
	method: Method,
	path: string,
	meta: OpenApiRouteMeta,
) {
	const targetMethod = method.toLowerCase();
	const targetPath = normalizePath(path.replace(/\{([A-Za-z0-9_]+)\}/g, ":$1"));

	const visit = (list: Middleware[], base: string): boolean => {
		for (const middleware of list) {
			const ownPath = (middleware.path || "").replace(/\/+$/g, "");
			const fullPath = normalizePath(`${base}/${ownPath}`);

			if (middleware.router && visit(middleware.router, fullPath)) return true;
			if (
				!middleware.use &&
				!middleware.route &&
				middleware.method === targetMethod &&
				fullPath === targetPath
			) {
				middleware.openapi = {
					...middleware.openapi,
					...meta,
				};
				return true;
			}
		}
		return false;
	};

	return visit(middlewares, "");
}

export function collectValidationMeta(middlewares: any[]) {
	return middlewares
		.map(getValidationMeta)
		.filter((meta): meta is ValidationMeta => !!meta);
}
