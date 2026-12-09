/**
 * Authenticated encryption for stored secrets (AES-256-GCM).
 *
 * Each value gets a fresh random 12-byte IV. The caller passes "additional authenticated data"
 * (for example the credential's organization, resource and version), which is bound into the
 * authentication tag. A ciphertext copied to a different record therefore fails to decrypt.
 *
 * Every value stores the id of the key that encrypted it, so a new master key can be introduced
 * later without losing access to older values.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface EncryptedValue {
  keyId: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface Encryptor {
  encrypt(plaintext: string, aad: string): EncryptedValue;
  decrypt(value: EncryptedValue, aad: string): string;
}

export function createEncryptor(keyring: Record<string, Buffer>, currentKeyId: string): Encryptor {
  for (const [id, key] of Object.entries(keyring)) {
    if (key.length !== 32) throw new Error(`Encryption key "${id}" must be 32 bytes.`);
  }
  const currentKey = keyring[currentKeyId];
  if (!currentKey) throw new Error(`Unknown current encryption key id "${currentKeyId}".`);

  return {
    encrypt(plaintext, aad) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, currentKey, iv, { authTagLength: TAG_BYTES });
      cipher.setAAD(Buffer.from(aad));
      const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return {
        keyId: currentKeyId,
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        ciphertext: ciphertext.toString('base64'),
      };
    },

    decrypt(value, aad) {
      const key = keyring[value.keyId];
      if (!key) throw new Error(`Cannot decrypt: unknown key id "${value.keyId}".`);
      const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(value.iv, 'base64'), {
        authTagLength: TAG_BYTES,
      });
      decipher.setAAD(Buffer.from(aad));
      decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(value.ciphertext, 'base64')),
        decipher.final(),
      ]).toString('utf8');
    },
  };
}

/** The application's encryptor. The master key comes from the environment, never the database. */
export const secretEncryptor = createEncryptor(
  { v1: Buffer.from(env.ENCRYPTION_KEY, 'base64') },
  'v1',
);
