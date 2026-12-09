/**
 * Test database lifecycle. Connects to the per-worker database, builds indexes so unique
 * constraints behave as in production, and clears all data between tests.
 */
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { env } from '../../src/config/env.js';

export function useTestDatabase() {
  beforeAll(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
  });

  beforeEach(async () => {
    // Drop collections directly: the audit model blocks deleteMany by design.
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
