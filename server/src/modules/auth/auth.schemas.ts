/**
 * Request validation schemas for authentication endpoints.
 */
import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('must be a valid email address'));

export const signUpSchema = z.object({
  name: z.string().trim().min(2, 'must be at least 2 characters').max(100),
  email,
  password: z.string().min(10, 'must be at least 10 characters').max(128),
});

export const signInSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
