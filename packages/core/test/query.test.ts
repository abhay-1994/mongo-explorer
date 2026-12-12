import { BSON } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { parseFilter, parsePage, parseSort } from '../src/query.js';
import { normalizeRedactFields, redactDocument, touchesRedactedPath } from '../src/redact.js';

describe('parseFilter', () => {
  it('treats missing and blank filters as match-all', () => {
    expect(parseFilter(undefined, BSON)).toEqual({});
    expect(parseFilter('  ', BSON)).toEqual({});
  });

  it('turns Extended JSON into BSON values', () => {
    const filter = parseFilter(
      '{"_id":{"$oid":"65a1b2c3d4e5f60718293a4b"},"at":{"$gt":{"$date":"2024-01-01T00:00:00Z"}},"n":{"$numberLong":"9007199254740993"}}',
      BSON,
    );
    expect(filter._id).toBeInstanceOf(BSON.ObjectId);
    expect((filter.at as { $gt: unknown }).$gt).toBeInstanceOf(Date);
    expect(String(filter.n)).toBe('9007199254740993');
  });

  it('rejects text that is not a JSON object', () => {
    expect(() => parseFilter('{ status: "active" }', BSON)).toThrow(/not valid JSON/);
    expect(() => parseFilter('[1, 2]', BSON)).toThrow(/must be an object/);
    expect(() => parseFilter('"text"', BSON)).toThrow(/must be an object/);
  });

  it.each([
    ['top level', '{"$where":"sleep(1000)"}'],
    ['inside $or', '{"$or":[{"a":1},{"$where":"true"}]}'],
    ['inside $expr', '{"$expr":{"$function":{"body":"function(){return true}","args":[],"lang":"js"}}}'],
  ])('rejects operators that run JavaScript (%s)', (_, text) => {
    expect(() => parseFilter(text, BSON)).toThrow(/not allowed/);
  });

  it('rejects filters nested beyond the depth limit', () => {
    const deep = '{"a":'.repeat(80) + '1' + '}'.repeat(80);
    expect(() => parseFilter(deep, BSON)).toThrow(/too deeply/);
  });

  describe('with redacted fields', () => {
    const redacted = ['passwordHash', 'profile.ssn', 'tokens.value'];

    it.each([
      ['direct', '{"passwordHash":{"$gt":"a"}}'],
      ['dotted', '{"profile.ssn":"123"}'],
      ['nested object', '{"profile":{"ssn":"123"}}'],
      ['below the redacted path', '{"passwordHash.algo":"bcrypt"}'],
      ['through $elemMatch', '{"tokens":{"$elemMatch":{"value":{"$regex":"^a"}}}}'],
      ['through an array index', '{"tokens.0.value":"x"}'],
      ['inside $and', '{"$and":[{"name":"x"},{"passwordHash":"y"}]}'],
    ])('rejects filters on them (%s)', (_, text) => {
      expect(() => parseFilter(text, BSON, redacted)).toThrow(/redacted field/);
    });

    it.each(['$expr', '$jsonSchema', '$text'])('rejects %s, which could read them indirectly', (operator) => {
      expect(() => parseFilter(`{"${operator}":{}}`, BSON, redacted)).toThrow(/not available while fields are redacted/);
    });

    it('still allows filters on other fields', () => {
      expect(parseFilter('{"profile.city":"Oslo","tokens.label":"cli"}', BSON, redacted)).toEqual({
        'profile.city': 'Oslo',
        'tokens.label': 'cli',
      });
    });
  });
});

describe('parseSort', () => {
  it('accepts 1 and -1 and keeps the field order', () => {
    expect(Object.entries(parseSort('{"b":-1,"a":1}')!)).toEqual([
      ['b', -1],
      ['a', 1],
    ]);
    expect(parseSort('')).toBeUndefined();
    expect(parseSort('{}')).toBeUndefined();
  });

  it('rejects anything else', () => {
    expect(() => parseSort('{"a":"desc"}')).toThrow(/must be 1 or -1/);
    expect(() => parseSort('{"a":{"$meta":"textScore"}}')).toThrow(/must be 1 or -1/);
    expect(() => parseSort('{"$natural":-1}')).toThrow(/cannot be sorted|not a field/);
    expect(() => parseSort('[1]')).toThrow(/must be an object/);
    expect(() => parseSort('{"passwordHash":1}', ['passwordHash'])).toThrow(/redacted field/);
  });
});

describe('parsePage', () => {
  it('defaults, clamps and validates', () => {
    expect(parsePage(null, null, 100)).toEqual({ skip: 0, limit: 25 });
    expect(parsePage(null, null, 10)).toEqual({ skip: 0, limit: 10 });
    expect(parsePage('50', '500', 100)).toEqual({ skip: 50, limit: 100 });
    expect(() => parsePage('-1', null, 100)).toThrow(/skip/);
    expect(() => parsePage(null, '0', 100)).toThrow(/limit/);
    expect(() => parsePage('1.5', null, 100)).toThrow(/skip/);
    expect(() => parsePage(null, 'abc', 100)).toThrow(/limit/);
  });
});

describe('redaction', () => {
  it('replaces values at redacted paths, through arrays, and leaves the rest alone', () => {
    const id = new BSON.ObjectId();
    const document = {
      _id: id,
      name: 'Ada',
      passwordHash: 'secret',
      profile: { ssn: '123', city: 'Oslo' },
      tokens: [{ value: 'a', label: 'cli' }, { value: 'b' }, 'plain'],
    };
    expect(redactDocument(document, ['passwordHash', 'profile.ssn', 'tokens.value', 'missing.path'])).toEqual({
      _id: id,
      name: 'Ada',
      passwordHash: { $redacted: true },
      profile: { ssn: { $redacted: true }, city: 'Oslo' },
      tokens: [{ value: { $redacted: true }, label: 'cli' }, { value: { $redacted: true } }, 'plain'],
    });
  });

  it('matches paths at or below a redacted path only', () => {
    expect(touchesRedactedPath('profile.ssn', ['profile.ssn'])).toBe(true);
    expect(touchesRedactedPath('profile.ssn.last4', ['profile.ssn'])).toBe(true);
    expect(touchesRedactedPath('profile.ssnHint', ['profile.ssn'])).toBe(false);
    expect(touchesRedactedPath('profile', ['profile.ssn'])).toBe(false);
  });

  it('normalizes the configured fields and refuses _id', () => {
    expect(normalizeRedactFields([' passwordHash ', '', 'passwordHash'])).toEqual(['passwordHash']);
    expect(() => normalizeRedactFields(['_id'])).toThrow(/_id/);
  });
});
