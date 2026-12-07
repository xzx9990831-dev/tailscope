type Validator = (value: unknown) => boolean;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export const isString = (value: unknown): value is string => typeof value === "string";
export const isScalar = (value: unknown) => value === null || isString(value)
  || (typeof value === "number" && Number.isFinite(value));

export function shape(fields: Record<string, Validator>): Validator {
  return value => isRecord(value) && Object.entries(fields).every(([key, check]) => check(value[key]));
}

export function optional(check: Validator): Validator {
  return value => value == null || check(value);
}

export function arrayOf(check: Validator): Validator {
  return value => Array.isArray(value) && value.every(check);
}
