/**
 * Tests cross-cutting HTTP behaviour: response shapes, error handling and validation.
 * No database is needed, so the health endpoint is expected to report "degraded".
 */
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { errorHandler } from '../src/shared/middleware/errorHandler.js';
import { validateRequest } from '../src/shared/middleware/validateRequest.js';

describe('app', () => {
  it('reports degraded health when the database is not connected', async () => {
    const response = await request(createApp()).get('/api/v1/health');
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ data: { status: 'degraded', database: false } });
  });

  it('returns the standard error shape for unknown routes', async () => {
    const response = await request(createApp()).get('/api/v1/nope');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('sets security headers and hides the framework', async () => {
    const response = await request(createApp()).get('/api/v1/health');
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('rejects malformed JSON with 400', async () => {
    const response = await request(createApp())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('BAD_REQUEST');
  });

  it('rejects oversized bodies with 413', async () => {
    const response = await request(createApp())
      .post('/api/v1/health')
      .send({ filler: 'x'.repeat(200_000) });
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('validateRequest', () => {
  const app = express();
  app.use(express.json());
  app.post(
    '/echo',
    validateRequest({ body: z.object({ name: z.string().min(2) }) }),
    (req, res) => {
      res.json({ data: req.body });
    },
  );
  app.use(errorHandler);

  it('passes valid input through and strips unknown keys', async () => {
    const response = await request(app).post('/echo').send({ name: 'Ada', extra: 1 });
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ name: 'Ada' });
  });

  it('returns 422 with field details for invalid input', async () => {
    const response = await request(app).post('/echo').send({ name: 'A' });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
    expect(response.body.error.details[0]).toMatchObject({ in: 'body', path: 'name' });
  });
});
