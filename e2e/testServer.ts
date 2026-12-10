/**
 * API server for end-to-end tests. It is the real application with two substitutions: outbound calls go
 * to a fake GitHub and a canned Gemini, so tests need no secrets and no network. It also exposes
 * control endpoints under /__e2e to simulate things only GitHub can do (accepting an invitation) and to
 * run the background worker on demand.
 */
import express from 'express';
import mongoose from 'mongoose';
import { createApp } from '../server/src/app.js';
import { connectDatabase } from '../server/src/shared/database.js';
import { MemoryRateLimiter } from '../server/src/shared/rateLimiter.js';
import { runWorkerCycle } from '../server/src/worker/cycle.js';
import { createFakeGithub } from '../server/tests/helpers/fakeGithub.js';

export const E2E_GITHUB_TOKEN = 'github_pat_e2e_token_0123456789';
const github = createFakeGithub(E2E_GITHUB_TOKEN);

const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
  const target = String(url);
  if (target.startsWith('https://api.github.com')) return github.fetchImpl(url, init);
  if (target.startsWith('https://generativelanguage.googleapis.com')) {
    return Response.json({
      id: 'e2e',
      choices: [{ index: 0, message: { role: 'assistant', content: 'pong' } }],
      usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 },
      data: [],
    });
  }
  throw new Error(`E2E server refused an unexpected outbound call to ${target}`);
}) as typeof fetch;

await connectDatabase();
await mongoose.connection.dropDatabase();
await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

let clockOffsetMs = 0;
const server = express();
server.post('/__e2e/accept/:user', (req, res) => {
  github.accept(req.params.user);
  res.json({ ok: true });
});
server.post('/__e2e/cycle', async (_req, res) => {
  clockOffsetMs += 5 * 60_000;
  res.json(await runWorkerCycle({ fetchImpl }, new Date(Date.now() + clockOffsetMs)));
});
server.get('/__e2e/github', (_req, res) =>
  res.json({
    collaborators: [...github.collaborators],
    invitations: [...github.invitations.values()],
  }),
);
server.use(
  createApp({
    authAttemptLimit: 10_000,
    requestsPerMinute: 100_000,
    deps: { fetchImpl, rateLimiter: new MemoryRateLimiter() },
  }),
);

const port = Number(process.env.PORT ?? 4100);
server.listen(port);
