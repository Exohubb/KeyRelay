/**
 * Test environment defaults. Real services are never required for unit-level tests;
 * the encryption key below is a throwaway value that only exists for tests.
 */
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
// Each Vitest worker uses its own database so test files can run in parallel safely.
const mongoHost = process.env.MONGODB_TEST_HOST ?? 'mongodb://127.0.0.1:27017';
process.env.MONGODB_URI = `${mongoHost}/keyrelay_test_${process.env.VITEST_POOL_ID ?? '0'}`;
process.env.WEB_ORIGIN ??= 'http://localhost:5173';
process.env.ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
