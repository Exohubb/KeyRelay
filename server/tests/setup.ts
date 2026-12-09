/**
 * Test environment defaults. Real services are never required for unit-level tests;
 * the encryption key below is a throwaway value that only exists for tests.
 */
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/keyrelay_test';
process.env.WEB_ORIGIN ??= 'http://localhost:5173';
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
