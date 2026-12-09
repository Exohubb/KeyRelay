/**
 * Maps API validation errors (422) onto react-hook-form fields and returns a general
 * message for anything that is not tied to a field.
 */
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from './apiClient';

interface FieldProblem {
  path?: string;
  message?: string;
}

export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
): string | null {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  if (error.code === 'VALIDATION_FAILED' && Array.isArray(error.details)) {
    let mapped = false;
    for (const problem of error.details as FieldProblem[]) {
      if (problem.path && problem.message) {
        setError(problem.path as Path<T>, { type: 'server', message: problem.message });
        mapped = true;
      }
    }
    if (mapped) return null;
  }
  return error.message;
}

export const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
