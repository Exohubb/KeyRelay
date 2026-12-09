/**
 * Central error handling.
 * Converts known error shapes (application, validation, Mongo, body parser) into the
 * standard error response and hides internal details for unexpected failures.
 */
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, notFound } from '../errors.js';
import { logger } from '../logger.js';

interface MongoDuplicateKeyError {
  code: 11000;
  keyPattern?: Record<string, unknown>;
}

const isDuplicateKeyError = (error: unknown): error is MongoDuplicateKeyError =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000;

const isBodyParserError = (error: unknown): error is { type: string; status: number } =>
  typeof error === 'object' &&
  error !== null &&
  typeof (error as { type?: unknown }).type === 'string' &&
  typeof (error as { status?: unknown }).status === 'number';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(notFound('Route'));
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const send = (status: number, code: string, message: string, details?: unknown) =>
    res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });

  if (error instanceof AppError) {
    return send(error.status, error.code, error.message, error.details);
  }
  if (error instanceof ZodError) {
    return send(422, 'VALIDATION_FAILED', 'The request contains invalid fields.', error.issues);
  }
  if (isDuplicateKeyError(error)) {
    return send(409, 'CONFLICT', 'A record with these values already exists.');
  }
  if (isBodyParserError(error)) {
    if (error.type === 'entity.too.large') {
      return send(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large.');
    }
    return send(400, 'BAD_REQUEST', 'The request body could not be read as valid JSON.');
  }

  logger.error({ err: error, method: req.method, path: req.path }, 'Unhandled request error');
  return send(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.');
};
