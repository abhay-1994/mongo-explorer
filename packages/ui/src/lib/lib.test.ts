import { describe as suite, expect, it } from 'vitest';
import { describe, preview, toRelaxed } from './ejson';
import { formatBytes } from './format';
import { expandShellHelpers, parseQueryText, parseSortText, sortTextFor } from './queryText';
import { buildHash, collectionRoute, parseHash } from './route';

it('keeps the storage page distinct from a collection named storage', () => {
  expect(parseHash(buildHash({ name: 'storage' }))).toEqual({ name: 'storage' });
  expect(parseHash('#/c/storage')).toEqual(collectionRoute('storage'));
});

suite('describe', () => {
  it.each([
    [{ $oid: '65a1b2c3d4e5f60718293a4b' }, 'objectId', "ObjectId('65a1b2c3d4e5f60718293a4b')"],
    [{ $date: { $numberLong: '1704067200000' } }, 'date', '2024-01-01T00:00:00.000Z'],
    [{ $date: '2024-01-01T00:00:00Z' }, 'date', '2024-01-01T00:00:00.000Z'],
    [{ $numberInt: '7' }, 'number', '7'],
    [{ $numberDouble: '1.0' }, 'number', '1.0'],
    [{ $numberLong: '9007199254740993' }, 'number', '9007199254740993'],
    [{ $numberDecimal: '19.99' }, 'number', '19.99'],
    [{ $regularExpression: { pattern: '^a', options: 'i' } }, 'regex', '/^a/i'],
    [{ $binary: { base64: 'AAECAw==', subType: '00' } }, 'binary', 'Binary(4 bytes, subtype 0)'],
    [{ $binary: { base64: 'ASNFZ4mrze8BI0VniavN7w==', subType: '04' } }, 'binary', "UUID('01234567-89ab-cdef-0123-456789abcdef')"],
    [{ $redacted: true }, 'redacted', 'redacted'],
    ['text', 'string', '"text"'],
    [null, 'null', 'null'],
    [[1, 2], 'array', '2 items'],
    [{ a: 1 }, 'object', '1 field'],
  ] as const)('reads %j', (value, kind, text) => {
    expect(describe(value as never)).toMatchObject({ kind, text });
  });

  it('tags the numeric types that look like any other number', () => {
    expect(describe({ $numberLong: '5' }).tag).toBe('Int64');
    expect(describe({ $numberDecimal: '5' }).tag).toBe('Decimal128');
    expect(describe({ $numberInt: '5' }).tag).toBeUndefined();
  });

  it('leaves ordinary objects that merely resemble a wrapper alone', () => {
    expect(describe({ $oid: 'x', other: 1 }).kind).toBe('object');
    expect(describe({ $date: 'not a date' }).kind).toBe('object');
  });
});

suite('preview', () => {
  it('renders containers on one line and cuts them off', () => {
    expect(preview({ city: 'Oslo', n: { $numberInt: '3' }, tags: ['a'], more: { x: 1 } })).toBe(
      '{ city: "Oslo", n: 3, tags: […], more: {…} }',
    );
    expect(preview([])).toBe('[]');
    expect(preview(Array.from({ length: 50 }, () => 'abcdefghij'), 30)).toBe('[ "abcdefghij", "abcdefghij", … ]');
    expect(preview('plain')).toBe('plain');
  });
});

suite('toRelaxed', () => {
  it('unwraps what a JavaScript number or ISO date holds exactly, and nothing else', () => {
    expect(
      toRelaxed({
        _id: { $oid: '65a1b2c3d4e5f60718293a4b' },
        int: { $numberInt: '7' },
        double: { $numberDouble: '1.5' },
        nan: { $numberDouble: 'NaN' },
        long: { $numberLong: '42' },
        bigLong: { $numberLong: '9007199254740993' },
        price: { $numberDecimal: '19.99' },
        at: { $date: { $numberLong: '1704067200000' } },
        nested: [{ n: { $numberInt: '1' } }],
      }),
    ).toEqual({
      _id: { $oid: '65a1b2c3d4e5f60718293a4b' },
      int: 7,
      double: 1.5,
      nan: { $numberDouble: 'NaN' },
      long: 42,
      bigLong: { $numberLong: '9007199254740993' },
      price: { $numberDecimal: '19.99' },
      at: { $date: '2024-01-01T00:00:00.000Z' },
      nested: [{ n: 1 }],
    });
  });
});

suite('parseQueryText', () => {
  it('accepts shell-style objects', () => {
    expect(parseQueryText(`{ status: 'active', age: { $gte: 21 }, }`)).toEqual({
      ok: true,
      value: { status: 'active', age: { $gte: 21 } },
    });
    expect(parseQueryText('   ')).toEqual({ ok: true, value: {} });
  });

  it('expands shell constructors into Extended JSON', () => {
    const parsed = parseQueryText(
      `{ _id: ObjectId("65a1b2c3d4e5f60718293a4b"), at: { $gt: ISODate('2024-01-01') }, seen: new Date(0), n: NumberLong("9007199254740993"), d: NumberDecimal(19.99) }`,
    );
    expect(parsed).toEqual({
      ok: true,
      value: {
        _id: { $oid: '65a1b2c3d4e5f60718293a4b' },
        at: { $gt: { $date: '2024-01-01T00:00:00.000Z' } },
        seen: { $date: '1970-01-01T00:00:00.000Z' },
        n: { $numberLong: '9007199254740993' },
        d: { $numberDecimal: '19.99' },
      },
    });
  });

  it('does not touch constructors inside strings or longer identifiers', () => {
    expect(expandShellHelpers(`{ note: 'ObjectId("65a1b2c3d4e5f60718293a4b")', "say \\"Date(1)\\"": 1 }`)).toBe(
      `{ note: 'ObjectId("65a1b2c3d4e5f60718293a4b")', "say \\"Date(1)\\"": 1 }`,
    );
    expect(expandShellHelpers('{ lastDate: 1, Date: 2, my.Date(3): 4 }')).toBe('{ lastDate: 1, Date: 2, my.Date(3): 4 }');
  });

  it('reports what is wrong', () => {
    expect(parseQueryText('{ status: }')).toMatchObject({ ok: false });
    expect(parseQueryText('[1]')).toMatchObject({ ok: false, error: expect.stringContaining('Expected an object') });
    expect(parseQueryText('{ _id: ObjectId("123") }')).toMatchObject({ ok: false, error: expect.stringContaining('24 hex') });
    expect(parseQueryText('{ at: ISODate("yesterday") }')).toMatchObject({ ok: false, error: expect.stringContaining('not a valid date') });
    expect(parseQueryText('{ n: Infinity }')).toMatchObject({ ok: false });
  });
});

suite('parseSortText', () => {
  it('reads directions as numbers or words', () => {
    expect(parseSortText('{ createdAt: -1, name: "asc" }')).toEqual({ ok: true, value: { createdAt: -1, name: 1 } });
    expect(parseSortText(sortTextFor('profile.city', -1))).toEqual({ ok: true, value: { 'profile.city': -1 } });
    expect(parseSortText('')).toEqual({ ok: true, value: {} });
  });

  it('rejects other directions', () => {
    expect(parseSortText('{ a: 2 }')).toMatchObject({ ok: false });
    expect(parseSortText('{ a: { b: 1 } }')).toMatchObject({ ok: false });
  });
});

suite('routes', () => {
  it('round-trips a collection view through the hash', () => {
    const route = collectionRoute('order items/2024', {
      filter: '{ status: "active", note: "a&b=c?d#e" }',
      sort: '{ "createdAt": -1 }',
      page: 3,
      size: 50,
      view: 'json',
      doc: '{"$oid":"65a1b2c3d4e5f60718293a4b"}',
    });
    expect(parseHash(buildHash(route))).toEqual(route);
  });

  it('keeps default views short and falls back to home', () => {
    expect(buildHash(collectionRoute('users'))).toBe('#/c/users');
    expect(buildHash({ name: 'home' })).toBe('#/');
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#/nowhere')).toEqual({ name: 'home' });
    expect(parseHash('#/c/users?page=-2&size=abc&view=grid')).toEqual(collectionRoute('users'));
  });
});

suite('formatBytes', () => {
  it('picks a readable unit', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(250 * 1024 * 1024)).toBe('250 MB');
  });
});
