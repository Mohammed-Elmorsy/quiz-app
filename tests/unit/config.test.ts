import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

describe('loadConfig: ADMIN_API_KEY', () => {
  it('is optional (admin endpoints disabled when absent)', () => {
    expect(loadConfig({}).ADMIN_API_KEY).toBeUndefined();
  });

  it('accepts a key of 32+ characters', () => {
    const key = 'k'.repeat(32);
    expect(loadConfig({ ADMIN_API_KEY: key }).ADMIN_API_KEY).toBe(key);
  });

  it('rejects a key shorter than 32 characters', () => {
    expect(() => loadConfig({ ADMIN_API_KEY: 'too-short' })).toThrow(/ADMIN_API_KEY/);
  });
});
