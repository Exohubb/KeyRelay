/**
 * Tests mapping of server validation errors onto form fields.
 */
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './apiClient';
import { applyServerErrors } from './formErrors';

describe('applyServerErrors', () => {
  it('assigns field problems to their fields and returns no general message', () => {
    const setError = vi.fn();
    const error = new ApiError(422, 'VALIDATION_FAILED', 'Invalid', [
      { in: 'body', path: 'email', message: 'must be a valid email address' },
    ]);
    expect(applyServerErrors(error, setError)).toBeNull();
    expect(setError).toHaveBeenCalledWith('email', {
      type: 'server',
      message: 'must be a valid email address',
    });
  });

  it('returns the server message for non-field errors', () => {
    expect(applyServerErrors(new ApiError(409, 'CONFLICT', 'Email already exists.'), vi.fn())).toBe(
      'Email already exists.',
    );
  });

  it('returns a generic message for unknown failures', () => {
    expect(applyServerErrors(new Error('boom'), vi.fn())).toMatch(/Something went wrong/);
  });
});
