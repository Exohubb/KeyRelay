/**
 * Helpers for the standard success response shape: `{ data, meta? }`.
 */
import type { Response } from 'express';

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export function sendData<T>(res: Response, data: T, status = 200, meta?: PageMeta): void {
  res.status(status).json(meta ? { data, meta } : { data });
}
