const VALIDATION_META = Symbol.for("ff.validation");
export function attachValidationMeta(handler, meta) {
    handler[VALIDATION_META] = meta;
    return handler;
}
export function getValidationMeta(handler) {
    return handler?.[VALIDATION_META];
}
