/**
 * Zod schema for MongoDB ObjectId strings, used to validate route params and body ids.
 */
import { Types } from 'mongoose';
import { z } from 'zod';

export const objectIdSchema = z
  .string()
  .refine((value) => Types.ObjectId.isValid(value) && /^[a-f0-9]{24}$/i.test(value), {
    message: 'must be a valid id',
  });
