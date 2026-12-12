import { describe, expect, it } from 'vitest';
import { normalizeMountPath } from '../src/mongo-explorer.module.js';

describe('normalizeMountPath', () => {
  it('produces one leading slash and no trailing slash', () => {
    expect(normalizeMountPath('mongo-explorer')).toBe('/mongo-explorer');
    expect(normalizeMountPath('/admin//mongo/')).toBe('/admin/mongo');
  });

  it('refuses to mount at the root', () => {
    expect(() => normalizeMountPath('')).toThrow(/must not be empty/);
    expect(() => normalizeMountPath('/')).toThrow(/must not be empty/);
  });
});
