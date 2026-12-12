/** True for object literals; false for arrays, dates and BSON values such as ObjectId. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if ('_bsontype' in value) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Trims the configured paths and drops empty ones. */
export function normalizeRedactFields(fields: readonly string[] = []): string[] {
  const paths = new Set<string>();
  for (const field of fields) {
    const path = String(field).trim();
    if (!path) continue;
    if (path === '_id') throw new Error('Mongo Explorer: "_id" cannot be redacted, documents are addressed by it.');
    paths.add(path);
  }
  return [...paths];
}

/**
 * True when a field path used in a filter or sort touches a redacted path.
 * Array indexes in the path (`tokens.0.value`) are ignored.
 */
export function touchesRedactedPath(path: string, redactPaths: readonly string[]): boolean {
  if (redactPaths.length === 0) return false;
  const normalized = path
    .split('.')
    .filter((segment) => !/^\d+$/.test(segment))
    .join('.');
  return redactPaths.some((redacted) => normalized === redacted || normalized.startsWith(`${redacted}.`));
}

function redactAt(node: unknown, segments: readonly string[], index: number): void {
  if (Array.isArray(node)) {
    for (const item of node) redactAt(item, segments, index);
    return;
  }
  if (!isPlainObject(node)) return;
  const key = segments[index]!;
  if (!(key in node)) return;
  if (index === segments.length - 1) {
    node[key] = { $redacted: true };
  } else {
    redactAt(node[key], segments, index + 1);
  }
}

/** Replaces the value at each redacted path with a `{ $redacted: true }` marker, in place. */
export function redactDocument<T>(document: T, redactPaths: readonly string[]): T {
  for (const path of redactPaths) redactAt(document, path.split('.'), 0);
  return document;
}
