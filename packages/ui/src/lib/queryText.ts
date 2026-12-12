import JSON5 from 'json5';
import { isObject, type Json, type JsonObject } from './ejson';

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

type Helper = (argument: string | undefined) => JsonObject;

const required = (name: string, argument: string | undefined): string => {
  if (argument === undefined || argument === '') throw new Error(`${name}() needs a value`);
  return argument;
};

function dateHelper(name: string): Helper {
  return (argument) => {
    const date = argument === undefined ? new Date() : new Date(/^-?\d+(\.\d+)?$/.test(argument) ? Number(argument) : argument);
    if (Number.isNaN(date.getTime())) throw new Error(`${name}("${argument}") is not a valid date`);
    return { $date: date.toISOString() };
  };
}

/** The mongosh constructors people type from habit, mapped to Extended JSON. */
const HELPERS: Record<string, Helper> = {
  ObjectId: (argument) => {
    const hex = required('ObjectId', argument);
    if (!/^[0-9a-fA-F]{24}$/.test(hex)) throw new Error('ObjectId() needs 24 hexadecimal characters');
    return { $oid: hex };
  },
  ISODate: dateHelper('ISODate'),
  Date: dateHelper('Date'),
  NumberLong: (argument) => ({ $numberLong: required('NumberLong', argument) }),
  NumberInt: (argument) => ({ $numberInt: required('NumberInt', argument) }),
  NumberDecimal: (argument) => ({ $numberDecimal: required('NumberDecimal', argument) }),
  UUID: (argument) => ({ $uuid: required('UUID', argument) }),
};

// name ( "string" | 'string' | number | nothing ), matched at one position.
const HELPER_CALL =
  /(?:new\s+)?(ObjectId|ISODate|Date|NumberLong|NumberInt|NumberDecimal|UUID)\s*\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|(-?\d+(?:\.\d+)?))?\s*\)/y;

const isIdentifierChar = (char: string | undefined) => char !== undefined && /[\w$.]/.test(char);

/**
 * Rewrites `ObjectId("…")`, `ISODate("…")`, `new Date(…)` and friends into
 * Extended JSON objects. String literals are skipped, so the same text inside
 * quotes is left alone.
 */
export function expandShellHelpers(text: string): string {
  let output = '';
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;

    if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < text.length && text[end] !== char) end += text[end] === '\\' ? 2 : 1;
      output += text.slice(index, end + 1);
      index = end + 1;
      continue;
    }

    if (/[A-Za-z]/.test(char) && !isIdentifierChar(text[index - 1])) {
      HELPER_CALL.lastIndex = index;
      const match = HELPER_CALL.exec(text);
      if (match) {
        const [call, name, doubleQuoted, singleQuoted, numeric] = match;
        output += JSON.stringify(HELPERS[name!]!(doubleQuoted ?? singleQuoted ?? numeric));
        index += call.length;
        continue;
      }
      // Skip the rest of this word so that a helper name is never matched mid-identifier.
      let end = index + 1;
      while (isIdentifierChar(text[end])) end++;
      output += text.slice(index, end);
      index = end;
      continue;
    }

    output += char;
    index++;
  }
  return output;
}

function assertFiniteNumbers(value: Json): void {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('NaN and Infinity are not supported here');
  }
  if (Array.isArray(value)) value.forEach(assertFiniteNumbers);
  else if (isObject(value)) Object.values(value).forEach(assertFiniteNumbers);
}

/**
 * Parses what a person types into the filter box. Accepts strict JSON as well
 * as the looser shell style: unquoted keys, single quotes, trailing commas,
 * `ObjectId("…")`. An empty box means "match everything".
 */
export function parseQueryText(text: string): Parsed<JsonObject> {
  if (!text.trim()) return { ok: true, value: {} };
  try {
    const value = JSON5.parse(expandShellHelpers(text)) as Json;
    if (!isObject(value)) return { ok: false, error: 'Expected an object, for example { status: "active" }' };
    assertFiniteNumbers(value);
    return { ok: true, value };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message.replace(/^JSON5: /, '') };
  }
}

export type SortSpec = Record<string, 1 | -1>;

const DIRECTIONS: Record<string, 1 | -1> = { '1': 1, '-1': -1, asc: 1, desc: -1, ascending: 1, descending: -1 };

/** Parses the sort box: `{ createdAt: -1 }`. `asc` and `desc` are accepted too. */
export function parseSortText(text: string): Parsed<SortSpec> {
  const parsed = parseQueryText(text);
  if (!parsed.ok) return parsed;

  const sort: SortSpec = {};
  for (const [field, raw] of Object.entries(parsed.value)) {
    const direction = DIRECTIONS[String(raw).toLowerCase()];
    if (direction === undefined || isObject(raw) || Array.isArray(raw)) {
      return { ok: false, error: `The direction of "${field}" must be 1 or -1` };
    }
    sort[field] = direction;
  }
  return { ok: true, value: sort };
}

/** The sort box text for sorting on a single field. */
export const sortTextFor = (field: string, direction: 1 | -1) => `{ ${JSON.stringify(field)}: ${direction} }`;
