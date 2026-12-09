/**
 * Tests controlled retrieval in the UI: nothing is fetched until asked, the secret hides itself,
 * and failures are explained.
 */
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RevealCredentialDialog } from './RevealCredentialDialog';

const resource = { id: 'r1', name: 'Production DB' };
const SECRET = 'postgres://ro:Pr0dS3cret@db';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('RevealCredentialDialog', () => {
  it('does not request or show the secret until the person asks', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<RevealCredentialDialog orgId="o1" resource={resource} onClose={() => undefined} />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
    expect(screen.getByText(/recorded in the audit log/)).toBeInTheDocument();
  });

  it('shows the secret after asking, warns about copies, and hides it on request', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(Response.json({ data: { secret: SECRET, version: 2 } })),
    );
    vi.stubGlobal('fetch', fetchMock);
    render(<RevealCredentialDialog orgId="o1" resource={resource} onClose={() => undefined} />);

    await userEvent.click(screen.getByRole('button', { name: /Show credential/ }));
    expect(await screen.findByTestId('revealed-secret')).toHaveTextContent(SECRET);
    expect(screen.getByText(/does not invalidate the copy/)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/orgs/o1/resources/r1/credential/reveal');
    expect(init.method).toBe('POST');

    await userEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
  });

  it('hides the secret by itself after 30 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ data: { secret: SECRET, version: 1 } }))),
    );
    render(<RevealCredentialDialog orgId="o1" resource={resource} onClose={() => undefined} />);

    await user.click(screen.getByRole('button', { name: /Show credential/ }));
    await screen.findByTestId('revealed-secret');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_000);
    });
    expect(screen.getByTestId('revealed-secret')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(screen.queryByText(SECRET)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Show credential/ })).toBeInTheDocument();
  });

  it('explains why a reveal was refused and shows no secret', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            {
              error: {
                code: 'FORBIDDEN',
                message: 'You need active access to this resource to view its credential.',
              },
            },
            { status: 403 },
          ),
        ),
      ),
    );
    render(<RevealCredentialDialog orgId="o1" resource={resource} onClose={() => undefined} />);
    await userEvent.click(screen.getByRole('button', { name: /Show credential/ }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('need active access'));
    expect(screen.queryByTestId('revealed-secret')).not.toBeInTheDocument();
  });
});
