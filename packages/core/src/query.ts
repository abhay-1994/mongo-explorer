import { badRequest } from './errors.js';
import { DEFAULT_PAGE_SIZE } from './defaults.js';
import { isPlainObject, touchesRedactedPath } from './redact.js';

/** The part of the driver's BSON module the explorer uses. */
export interface BsonLike {
  EJSON: {
    parse(text: string, options?: { relaxed?: boolean }): unknown;
    serialize(value: unknown, options?: { relaxed?: boolean }): unknown;
  };
}

/** Operators that run JavaScript on the database server. */
const FORBIDDEN_OPERATORS = new Set(['$where', '$function', '$accumulator']);

/**
 * Operators that can read a field without naming it as a key, which would let
 * a filter probe the value of a redacted field.
 */
const REDACTION_BYPASS_OPERATORS = new Set(['$expr', '$jsonSchema', '$text']);

const MAX_QUERY_LENGTH = 10_000;
const MAX_QUERY_DEPTH = 64;
const MAX_SORT_KEYS = 32;

function assertSafeFilter(node: unknown, path: string, depth: number, redactPaths: readonly string[]): void {
  if (depth > MAX_QUERY_DEPTH) throw badRequest('The filter is nested too deeply.');
  if (Array.isArray(node)) {
    for (const item of node) assertSafeFilter(item, path, depth + 1, redactPaths);
    return;
  }
  if (!isPlainObject(node)) return;

  for (const [key, value] of Object.entries(node)) {
    if (!key.startsWith('$')) {
      const fieldPath = path ? `${path}.${key}` : key;
      if (touchesRedactedPath(fieldPath, redactPaths)) {
        throw badRequest(`"${fieldPath}" is a redacted field and cannot be used in a filter.`);
      }
      assertSafeFilter(value, fieldPath, depth + 1, redactPaths);
      continue;
    }
    if (FORBIDDEN_OPERATORS.has(key)) {
      throw badRequest(`The ${key} operator is not allowed: it runs JavaScript on the database server.`);
    }
    if (redactPaths.length > 0 && REDACTION_BYPASS_OPERATORS.has(key)) {
      throw badRequest(`The ${key} operator is not available while fields are redacted.`);
    }
    assertSafeFilter(value, path, depth + 1, redactPaths);
  }
}

/**
 * Parses a filter sent as Extended JSON text. The text is only ever parsed as
 * data, and operators that execute JavaScript are rejected.
 */
export function parseFilter(
  text: string | null | undefined,
  bson: BsonLike,
  redactPaths: readonly string[] = [],
): Record<string, unknown> {
  if (!text?.trim()) return {};
  if (text.length > MAX_QUERY_LENGTH) throw badRequest('The filter is too long.');

  let filter: unknown;
  try {
    // Canonical mode keeps $numberLong and friends exact instead of rounding them to doubles.
    filter = bson.EJSON.parse(text, { relaxed: false });
  } catch (err) {
    throw badRequest(`The filter is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!isPlainObject(filter)) throw badRequest('The filter must be an object, for example { "status": "active" }.');

  assertSafeFilter(filter, '', 0, redactPaths);
  return filter;
}

export type SortSpec = Record<string, 1 | -1>;

/** Parses a sort sent as JSON text: `{ "createdAt": -1 }`. */
export function parseSort(text: string | null | undefined, redactPaths: readonly string[] = []): SortSpec | undefined {
  if (!text?.trim()) return undefined;
  if (text.length > MAX_QUERY_LENGTH) throw badRequest('The sort is too long.');

  let sort: unknown;
  try {
    sort = JSON.parse(text);
  } catch (err) {
    throw badRequest(`The sort is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!isPlainObject(sort)) throw badRequest('The sort must be an object, for example { "createdAt": -1 }.');

  const entries = Object.entries(sort);
  if (entries.length === 0) return undefined;
  if (entries.length > MAX_SORT_KEYS) throw badRequest('The sort has too many fields.');

  const spec: SortSpec = {};
  for (const [field, direction] of entries) {
    if (!field || field.startsWith('$')) throw badRequest(`"${field}" is not a field that can be sorted on.`);
    if (direction !== 1 && direction !== -1) {
      throw badRequest(`The sort direction of "${field}" must be 1 or -1.`);
    }
    if (touchesRedactedPath(field, redactPaths)) {
      throw badRequest(`"${field}" is a redacted field and cannot be sorted on.`);
    }
    spec[field] = direction;
  }
  return spec;
}

function parseCount(text: string | null | undefined, name: string, fallback: number, min: number): number {
  if (text === null || text === undefined || text === '') return fallback;
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value < min) {
    throw badRequest(`"${name}" must be a whole number of at least ${min}.`);
  }
  return value;
}

export interface Page {
  skip: number;
  limit: number;
}

export function parsePage(
  skip: string | null | undefined,
  limit: string | null | undefined,
  maxPageSize: number,
): Page {
  return {
    skip: parseCount(skip, 'skip', 0, 0),
    limit: Math.min(parseCount(limit, 'limit', Math.min(DEFAULT_PAGE_SIZE, maxPageSize), 1), maxPageSize),
  };
}
