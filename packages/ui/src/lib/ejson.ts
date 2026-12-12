/**
 * The API sends documents as canonical MongoDB Extended JSON, where every
 * BSON type that JSON lacks is a small wrapper object: `{ "$oid": "…" }`,
 * `{ "$numberLong": "…" }`. This module reads those wrappers for display.
 */

export type Json = null | boolean | number | string | Json[] | JsonObject;
export type JsonObject = { [key: string]: Json };

export type ValueKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'objectId'
  | 'date'
  | 'binary'
  | 'regex'
  | 'special'
  | 'redacted'
  | 'array'
  | 'object';

export interface Described {
  kind: ValueKind;
  /** BSON type name. */
  type: string;
  /** How the value reads in a document tree. */
  text: string;
  /** Shorter form for table cells; equals `text` unless stated. */
  compact: string;
  /** Type worth showing next to the value because its text alone does not reveal it. */
  tag?: string;
}

export const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const scalar = (kind: ValueKind, type: string, text: string, extra: Partial<Described> = {}): Described => ({
  kind,
  type,
  text,
  compact: text,
  ...extra,
});

function hasOnlyKeys(value: JsonObject, ...keys: string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => key in value);
}

function describeDate(raw: Json): Described | undefined {
  const millis =
    typeof raw === 'string' ? Date.parse(raw) : isObject(raw) && typeof raw.$numberLong === 'string' ? Number(raw.$numberLong) : NaN;
  if (Number.isNaN(millis)) return undefined;
  const date = new Date(millis);
  // Dates outside what JavaScript can represent still have a meaningful millisecond value.
  const text = Number.isNaN(date.getTime()) ? `Date(${millis})` : date.toISOString();
  return scalar('date', 'Date', text);
}

function describeBinary(raw: Json): Described | undefined {
  if (!isObject(raw) || typeof raw.base64 !== 'string' || typeof raw.subType !== 'string') return undefined;
  const base64 = raw.base64;
  const bytes = Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  const subType = parseInt(raw.subType, 16);
  if (subType === 4 && bytes === 16) {
    const hex = [...atob(base64)].map((char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    return scalar('binary', 'UUID', `UUID('${uuid}')`, { compact: uuid });
  }
  const size = `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
  return scalar('binary', 'Binary', `Binary(${size}, subtype ${subType})`, { compact: `Binary(${size})` });
}

/** Reads an Extended JSON wrapper object; undefined when `value` is an ordinary object. */
function describeWrapper(value: JsonObject): Described | undefined {
  if (hasOnlyKeys(value, '$oid') && typeof value.$oid === 'string') {
    return scalar('objectId', 'ObjectId', `ObjectId('${value.$oid}')`, { compact: value.$oid });
  }
  if (hasOnlyKeys(value, '$date')) return describeDate(value.$date!);
  if (hasOnlyKeys(value, '$numberInt') && typeof value.$numberInt === 'string') {
    return scalar('number', 'Int32', value.$numberInt);
  }
  if (hasOnlyKeys(value, '$numberDouble') && typeof value.$numberDouble === 'string') {
    return scalar('number', 'Double', value.$numberDouble);
  }
  if (hasOnlyKeys(value, '$numberLong') && typeof value.$numberLong === 'string') {
    return scalar('number', 'Int64', value.$numberLong, { tag: 'Int64' });
  }
  if (hasOnlyKeys(value, '$numberDecimal') && typeof value.$numberDecimal === 'string') {
    return scalar('number', 'Decimal128', value.$numberDecimal, { tag: 'Decimal128' });
  }
  if (hasOnlyKeys(value, '$binary')) return describeBinary(value.$binary!);
  if (hasOnlyKeys(value, '$uuid') && typeof value.$uuid === 'string') {
    return scalar('binary', 'UUID', `UUID('${value.$uuid}')`, { compact: value.$uuid });
  }
  if (hasOnlyKeys(value, '$regularExpression') && isObject(value.$regularExpression)) {
    const { pattern, options } = value.$regularExpression;
    return scalar('regex', 'RegExp', `/${String(pattern)}/${String(options ?? '')}`);
  }
  if (hasOnlyKeys(value, '$timestamp') && isObject(value.$timestamp)) {
    const { t, i } = value.$timestamp;
    return scalar('special', 'Timestamp', `Timestamp(${String(t)}, ${String(i)})`);
  }
  if (hasOnlyKeys(value, '$minKey')) return scalar('special', 'MinKey', 'MinKey');
  if (hasOnlyKeys(value, '$maxKey')) return scalar('special', 'MaxKey', 'MaxKey');
  if (hasOnlyKeys(value, '$undefined')) return scalar('null', 'Undefined', 'undefined');
  if (hasOnlyKeys(value, '$symbol') && typeof value.$symbol === 'string') {
    return scalar('string', 'Symbol', JSON.stringify(value.$symbol), { compact: value.$symbol, tag: 'Symbol' });
  }
  if (typeof value.$code === 'string' && (hasOnlyKeys(value, '$code') || hasOnlyKeys(value, '$code', '$scope'))) {
    return scalar('special', 'Code', `Code(${JSON.stringify(value.$code)})`);
  }
  if (hasOnlyKeys(value, '$redacted') && value.$redacted === true) {
    return scalar('redacted', 'Redacted', 'redacted');
  }
  return undefined;
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** Classifies a value from a document and renders it as text. */
export function describe(value: Json): Described {
  if (value === null) return scalar('null', 'Null', 'null');
  if (typeof value === 'string') return scalar('string', 'String', JSON.stringify(value), { compact: value });
  if (typeof value === 'number') return scalar('number', 'Number', String(value));
  if (typeof value === 'boolean') return scalar('boolean', 'Boolean', String(value));
  if (Array.isArray(value)) return scalar('array', 'Array', count(value.length, 'item'));
  return describeWrapper(value) ?? scalar('object', 'Object', count(Object.keys(value).length, 'field'));
}

/**
 * One-line preview of a value for table cells: scalars as they are, objects
 * and arrays as `{ city: "Oslo", zip: "0150" }`, cut off at about `budget` characters.
 */
export function preview(value: Json, budget = 80): string {
  const described = describe(value);
  if (described.kind !== 'array' && described.kind !== 'object') return described.compact;

  const isArray = Array.isArray(value);
  const entries = isArray ? value.map((item) => [null, item] as const) : Object.entries(value as JsonObject);
  if (entries.length === 0) return isArray ? '[]' : '{}';

  const parts: string[] = [];
  let length = 0;
  for (const [key, item] of entries) {
    const inner = describe(item);
    const text =
      inner.kind === 'array' ? '[…]' : inner.kind === 'object' ? '{…}' : inner.kind === 'string' ? inner.text : inner.compact;
    const part = key === null ? text : `${key}: ${text}`;
    if (parts.length > 0 && length + part.length > budget) {
      parts.push('…');
      break;
    }
    parts.push(part);
    length += part.length + 2;
  }
  return isArray ? `[ ${parts.join(', ')} ]` : `{ ${parts.join(', ')} }`;
}

const SAFE_DATE_MIN = 0;
const SAFE_DATE_MAX = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

/**
 * Converts canonical Extended JSON to the relaxed form, which reads like
 * ordinary JSON: plain numbers and ISO dates. Values that would lose
 * precision as a JavaScript number keep their wrapper.
 */
export function toRelaxed(value: Json): Json {
  if (Array.isArray(value)) return value.map(toRelaxed);
  if (!isObject(value)) return value;

  if (hasOnlyKeys(value, '$numberInt') && typeof value.$numberInt === 'string') return Number(value.$numberInt);
  if (hasOnlyKeys(value, '$numberDouble') && typeof value.$numberDouble === 'string') {
    const number = Number(value.$numberDouble);
    return Number.isFinite(number) ? number : value;
  }
  if (hasOnlyKeys(value, '$numberLong') && typeof value.$numberLong === 'string') {
    const number = Number(value.$numberLong);
    return Number.isSafeInteger(number) ? number : value;
  }
  if (hasOnlyKeys(value, '$date') && isObject(value.$date) && typeof value.$date.$numberLong === 'string') {
    const millis = Number(value.$date.$numberLong);
    return millis >= SAFE_DATE_MIN && millis <= SAFE_DATE_MAX ? { $date: new Date(millis).toISOString() } : value;
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toRelaxed(item)]));
}

/** Pretty-printed relaxed Extended JSON, ready to paste into a shell or an import. */
export const toClipboardJson = (value: Json) => JSON.stringify(toRelaxed(value), null, 2);
