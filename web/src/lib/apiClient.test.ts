/**
 * Tests the API client: envelope unwrapping, CSRF header, and error translation.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, setCsrfToken } from './apiClient';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

/** Each call gets a fresh Response, because a response body can only be read once. */
const stubFetch = (respond: () => Response | Error) => {
  const fetchMock = vi.fn(() => {
    const result = respond();
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

describe('apiRequest', () => {
  it('unwraps the data envelope', async () => {
    stubFetch(() => Response.json({ data: { id: 1 } }));
    expect(await apiRequest('/thing')).toEqual({ id: 1 });
  });

  it('sends the CSRF token on writes but not on reads', async () => {
    setCsrfToken('abc');
    const fetchMock = stubFetch(() => Response.json({ data: {} }));
    await apiRequest('/thing', { method: 'POST', body: { a: 1 } });
    await apiRequest('/thing');
    const calls = fetchMock.mock.calls as unknown as [string, RequestInit][];
    expect((calls[0]?.[1].headers as Record<string, string>)['X-CSRF-Token']).toBe('abc');
    expect((calls[1]?.[1].headers as Record<string, string>)['X-CSRF-Token']).toBeUndefined();
  });

  it('turns API errors into ApiError with code and message', async () => {
    stubFetch(() =>
      Response.json({ error: { code: 'CONFLICT', message: 'Already exists.' } }, { status: 409 }),
    );
    const error = await apiRequest('/thing').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'CONFLICT', message: 'Already exists.' });
  });

  it('reports network failures distinctly', async () => {
    stubFetch(() => new TypeError('Failed to fetch'));
    await expect(apiRequest('/thing')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('handles empty 204 responses', async () => {
    stubFetch(() => new Response(null, { status: 204 }));
    expect(await apiRequest('/thing', { method: 'DELETE' })).toBeUndefined();
  });
});
