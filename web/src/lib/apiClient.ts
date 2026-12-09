/**
 * Thin fetch wrapper for the KeyRelay API.
 * Unwraps the `{ data }` envelope and turns error responses into typed ApiError values
 * so UI code can show a meaningful message and branch on the stable error code.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string; details?: unknown };
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      credentials: 'include',
      ...init,
      headers: { 'Content-Type': 'application/json', ...init.headers },
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
  }

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const { error } = (body ?? {}) as ErrorBody;
    throw new ApiError(
      response.status,
      error?.code ?? 'UNKNOWN_ERROR',
      error?.message ?? 'Unexpected response from the server.',
      error?.details,
    );
  }
  return (body as { data: T }).data;
}
