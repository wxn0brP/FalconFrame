import { attachValidationMeta } from "./metadata.js";
const optionalKeys = new Set([
    "nullable",
    "optional",
    "opt",
]);
const integerRules = new Set([
    "integer",
    "int",
    "i",
]);
const numberRules = new Set([
    "number",
    "num",
    "n",
]);
const booleanRules = new Set([
    "boolean",
    "bool",
    "b",
]);
export function validateData(schema, data, regexRules) {
    const errors = {};
    let isValid = true;
    for (const key in schema) {
        const rules = schema[key].split("|");
        const value = data[key];
        const fieldErrors = [];
        const isOptional = rules.some(rule => optionalKeys.has(rule));
        if (isOptional && (value === null || value === undefined)) {
            continue;
        }
        for (const rule of rules) {
            const [ruleName, param] = rule.split(":");
            switch (ruleName) {
                case "required":
                case "r":
                    if (value === undefined ||
                        value === null ||
                        value === "" ||
                        (typeof value === "number" && Number.isNaN(value))) {
                        fieldErrors.push(`${key} is required`);
                    }
                    break;
                case "string":
                case "str":
                case "s":
                    if (typeof value !== "string") {
                        fieldErrors.push(`${key} must be a string`);
                    }
                    break;
                case "number":
                case "num":
                case "n":
                    if (typeof value !== "number") {
                        fieldErrors.push(`${key} must be a number`);
                    }
                    break;
                case "integer":
                case "int":
                case "i":
                    if (!Number.isInteger(value)) {
                        fieldErrors.push(`${key} must be an integer`);
                    }
                    break;
                case "boolean":
                case "bool":
                case "b":
                    if (typeof value !== "boolean") {
                        fieldErrors.push(`${key} must be a boolean`);
                    }
                    break;
                case "array":
                case "arr":
                case "a":
                    if (!Array.isArray(value)) {
                        fieldErrors.push(`${key} must be an array`);
                    }
                    break;
                case "object":
                case "obj":
                case "o":
                    if (typeof value !== "object" ||
                        Array.isArray(value) ||
                        value === null) {
                        fieldErrors.push(`${key} must be an object`);
                    }
                    break;
                case "min":
                    if (typeof value === "string" && value.length < parseInt(param)) {
                        fieldErrors.push(`${key} must be at least ${param} characters long`);
                    }
                    if (typeof value === "number" && value < parseInt(param)) {
                        fieldErrors.push(`${key} must be at least ${param}`);
                    }
                    if (Array.isArray(value) && value.length < parseInt(param)) {
                        fieldErrors.push(`${key} must have at least ${param} items`);
                    }
                    break;
                case "max":
                    if (typeof value === "string" && value.length > parseInt(param)) {
                        fieldErrors.push(`${key} must not exceed ${param} characters`);
                    }
                    if (typeof value === "number" && value > parseInt(param)) {
                        fieldErrors.push(`${key} must not exceed ${param}`);
                    }
                    if (Array.isArray(value) && value.length > parseInt(param)) {
                        fieldErrors.push(`${key} must not exceed ${param} items`);
                    }
                    break;
                case "between": {
                    const [min, max] = param.split(",");
                    if (typeof value === "number" &&
                        (value < parseInt(min) || value > parseInt(max))) {
                        fieldErrors.push(`${key} must be between ${min} and ${max}`);
                    }
                    if (typeof value === "string" &&
                        (value.length < parseInt(min) || value.length > parseInt(max))) {
                        fieldErrors.push(`${key} must be between ${min} and ${max} characters`);
                    }
                    break;
                }
                case "in": {
                    const values = param.split(",");
                    if (!values.includes(String(value))) {
                        fieldErrors.push(`${key} must be one of: ${values.join(", ")}`);
                    }
                    break;
                }
                case "not_in": {
                    const values = param.split(",");
                    if (values.includes(String(value))) {
                        fieldErrors.push(`${key} must not be one of: ${values.join(", ")}`);
                    }
                    break;
                }
                case "email": {
                    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                    if (!emailRegex.test(value)) {
                        fieldErrors.push(`${key} must be a valid email`);
                    }
                    break;
                }
                case "same": {
                    const otherValue = data[param];
                    if (value !== otherValue) {
                        fieldErrors.push(`${key} must be the same as ${param}`);
                    }
                    break;
                }
                case "diff":
                case "different": {
                    const otherValue = data[param];
                    if (value === otherValue) {
                        fieldErrors.push(`${key} must be different from ${param}`);
                    }
                    break;
                }
            }
        }
        if (regexRules && regexRules[key] !== undefined) {
            const regex = regexRules[key] instanceof RegExp
                ? regexRules[key]
                : new RegExp(regexRules[key]);
            if (!regex.test(value)) {
                fieldErrors.push(`${key} format is invalid`);
            }
        }
        if (fieldErrors.length > 0) {
            isValid = false;
            errors[key] = fieldErrors;
        }
    }
    return {
        valid: isValid,
        validErrors: errors,
    };
}
export function validate(opts) {
    if (!opts.isBodyParsed) {
        return {
            valid: false,
            validErrors: {
                _body: [
                    "Request body could not be parsed. Check Content-Type header and body format.",
                ],
            },
        };
    }
    return validateData(opts.schema, opts.data, opts.regexRules);
}
/** Converts string query/path values to the types declared in the schema. */
export function coerceBySchema(schema, data) {
    for (const key in schema) {
        const value = data[key];
        if (typeof value !== "string")
            continue;
        const names = schema[key].split("|").map(rule => rule.split(":")[0]);
        const trimmed = value.trim();
        if (names.some(name => integerRules.has(name)) && /^-?\d+$/.test(trimmed)) {
            data[key] = Number(trimmed);
        }
        else if (names.some(name => numberRules.has(name)) &&
            trimmed !== "" &&
            !Number.isNaN(Number(value))) {
            data[key] = Number(value);
        }
        else if (names.some(name => booleanRules.has(name))) {
            if (trimmed.toLowerCase() === "true")
                data[key] = true;
            else if (trimmed.toLowerCase() === "false")
                data[key] = false;
        }
    }
    return data;
}
function respondValidationError(res, validErrors) {
    const errorResponse = res.FF.errorHandlers._400_formatter(validErrors);
    res.status(400).json(errorResponse);
}
function validateRequestData(data, schema, regexRules, opts) {
    if (opts.coerce !== false)
        coerceBySchema(schema, data);
    return validateData(schema, data, regexRules);
}
export function validateQuery(schema, regexRules, opts = {}) {
    return attachValidationMeta((req, res, next) => {
        const result = validateRequestData(req.query, schema, regexRules, opts);
        if (!result.valid)
            return respondValidationError(res, result.validErrors);
        return next();
    }, {
        source: "query",
        schema,
        regexRules,
        coerce: opts.coerce !== false,
    });
}
export function validateParams(schema, regexRules, opts = {}) {
    return attachValidationMeta((req, res, next) => {
        const result = validateRequestData(req.params, schema, regexRules, opts);
        if (!result.valid)
            return respondValidationError(res, result.validErrors);
        return next();
    }, {
        source: "params",
        schema,
        regexRules,
        coerce: opts.coerce !== false,
    });
}
export function validateBody(schema, regexRules) {
    return attachValidationMeta((req, res, next) => {
        const validationResult = req.valid(schema, regexRules);
        if (!validationResult.valid) {
            return respondValidationError(res, validationResult.validErrors);
        }
        next();
    }, {
        source: "body",
        schema,
        regexRules,
    });
}
