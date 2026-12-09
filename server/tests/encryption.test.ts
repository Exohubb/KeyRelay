/**
 * Tests AES-256-GCM encryption: round trips, tamper detection, context binding and key handling.
 */
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createEncryptor } from '../src/shared/crypto/encryption.js';

const key = () => randomBytes(32);
const encryptor = createEncryptor({ v1: key() }, 'v1');

describe('encryption', () => {
  it('round-trips secrets including unicode', () => {
    for (const secret of ['sk-live-abc123', 'pässwörd 🔑 日本語', 'x'.repeat(5000)]) {
      expect(encryptor.decrypt(encryptor.encrypt(secret, 'ctx'), 'ctx')).toBe(secret);
    }
  });

  it('never stores the plaintext and uses a fresh IV every time', () => {
    const a = encryptor.encrypt('super-secret-value', 'ctx');
    const b = encryptor.encrypt('super-secret-value', 'ctx');
    expect(JSON.stringify(a)).not.toContain('super-secret-value');
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(Buffer.from(a.iv, 'base64')).toHaveLength(12);
    expect(Buffer.from(a.tag, 'base64')).toHaveLength(16);
  });

  it('rejects a ciphertext used under a different context (copied between records)', () => {
    const stored = encryptor.encrypt('secret', 'credential:org1:res1:v1');
    expect(() => encryptor.decrypt(stored, 'credential:org1:res2:v1')).toThrow();
    expect(() => encryptor.decrypt(stored, 'credential:org2:res1:v1')).toThrow();
  });

  it('detects tampering with ciphertext, tag or IV', () => {
    const stored = encryptor.encrypt('secret', 'ctx');
    const flip = (value: string) =>
      Buffer.from(
        Buffer.from(value, 'base64').map((byte, i) => (i === 0 ? byte ^ 1 : byte)),
      ).toString('base64');
    expect(() =>
      encryptor.decrypt({ ...stored, ciphertext: flip(stored.ciphertext) }, 'ctx'),
    ).toThrow();
    expect(() => encryptor.decrypt({ ...stored, tag: flip(stored.tag) }, 'ctx')).toThrow();
    expect(() => encryptor.decrypt({ ...stored, iv: flip(stored.iv) }, 'ctx')).toThrow();
  });

  it('cannot be decrypted with a different key', () => {
    const other = createEncryptor({ v1: key() }, 'v1');
    expect(() => other.decrypt(encryptor.encrypt('secret', 'ctx'), 'ctx')).toThrow();
  });

  it('still decrypts old values after the master key changes, and tags new ones with the new key id', () => {
    const oldKey = key();
    const newKey = key();
    const before = createEncryptor({ v1: oldKey }, 'v1').encrypt('old secret', 'ctx');
    const rotated = createEncryptor({ v1: oldKey, v2: newKey }, 'v2');
    expect(rotated.decrypt(before, 'ctx')).toBe('old secret');
    expect(rotated.encrypt('new secret', 'ctx').keyId).toBe('v2');
  });

  it('rejects keys of the wrong length and unknown key ids', () => {
    expect(() => createEncryptor({ v1: randomBytes(16) }, 'v1')).toThrow(/32 bytes/);
    expect(() => createEncryptor({ v1: key() }, 'v9')).toThrow(/Unknown/);
    const stored = encryptor.encrypt('secret', 'ctx');
    expect(() => encryptor.decrypt({ ...stored, keyId: 'missing' }, 'ctx')).toThrow(
      /unknown key id/,
    );
  });
});
