/**
 * Tests environment validation: bad configuration must fail at startup with a clear message.
 */
import { describe, expect, it } from 'vitest';
import { parseEnvironment } from '../src/config/env.js';

const validSource = {
  MONGODB_URI: 'mongodb://localhost:27017/test',
  WEB_ORIGIN: 'http://localhost:5173',
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('parseEnvironment', () => {
  it('applies defaults for optional values', () => {
    const parsed = parseEnvironment(validSource);
    expect(parsed.PORT).toBe(4000);
    expect(parsed.NODE_ENV).toBe('development');
  });

  it('rejects an encryption key that is not 32 bytes', () => {
    const source = { ...validSource, ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') };
    expect(() => parseEnvironment(source)).toThrow(/ENCRYPTION_KEY/);
  });

  it('rejects a missing database URI', () => {
    const { MONGODB_URI: _omitted, ...source } = validSource;
    expect(() => parseEnvironment(source)).toThrow(/MONGODB_URI/);
  });
});
