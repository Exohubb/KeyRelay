/**
 * Tests the API status indicator for healthy, degraded and unreachable states.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiStatus } from './ApiStatus';

function renderStatus() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApiStatus />
    </QueryClientProvider>,
  );
}

function mockFetchOnce(response: Response | Error) {
  const fetchMock = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('ApiStatus', () => {
  it('shows the connected state when the database is up', async () => {
    mockFetchOnce(Response.json({ data: { status: 'ok', database: true } }));
    renderStatus();
    expect(await screen.findByText('API and database connected')).toBeInTheDocument();
  });

  it('shows a degraded state when the database is unavailable', async () => {
    mockFetchOnce(Response.json({ data: { status: 'degraded', database: false } }));
    renderStatus();
    expect(await screen.findByText('API running, database unavailable')).toBeInTheDocument();
  });

  it('shows an error with a working retry when the API is unreachable', async () => {
    const fetchMock = mockFetchOnce(new TypeError('Failed to fetch'));
    renderStatus();
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');

    fetchMock.mockImplementation(() =>
      Promise.resolve(Response.json({ data: { status: 'ok', database: true } })),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('API and database connected')).toBeInTheDocument();
  });
});
