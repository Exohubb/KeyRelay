/**
 * Request validation middleware backed by Zod schemas.
 * Replaces body, query and params with the parsed (typed, stripped) values so handlers
 * never work with unvalidated input.
 */
import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { validationFailed } from '../errors.js';

interface RequestSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validateRequest(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const problems: unknown[] = [];

    for (const part of ['body', 'query', 'params'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (!result.success) {
        problems.push(
          ...result.error.issues.map((issue) => ({
            in: part,
            path: issue.path.join('.'),
            message: issue.message,
          })),
        );
        continue;
      }
      // Express 5 exposes `query` as a getter, so it must be redefined instead of assigned.
      Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true });
    }

    next(problems.length > 0 ? validationFailed(problems) : undefined);
  };
}
