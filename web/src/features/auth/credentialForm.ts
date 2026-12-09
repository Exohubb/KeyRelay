/**
 * Client-side validation for sign-in and sign-up. Mirrors the server rules for fast feedback;
 * the server remains the authority.
 */
import { z } from 'zod';

const email = z.email('Enter a valid email address');

export const signInFormSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
});

export const signUpFormSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name'),
  email,
  password: z.string().min(10, 'Use at least 10 characters').max(128),
});

export type SignInForm = z.infer<typeof signInFormSchema>;
export type SignUpForm = z.infer<typeof signUpFormSchema>;
