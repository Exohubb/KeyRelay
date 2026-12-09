/**
 * Tests the request dialog: policy limits are enforced before anything is sent, and valid
 * requests reach the API with the chosen terms.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestAccessDialog, type RequestTarget } from './RequestAccessDialog';

const target: RequestTarget = {
  kind: 'new',
  resourceId: 'r1',
  resourceName: 'Gemini API',
  permissionLevels: ['read', 'write'],
  maxDurationHours: 72,
  requiresApproval: true,
};

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <RequestAccessDialog orgId="o1" target={target} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

afterEach(() => vi.unstubAllGlobals());

describe('RequestAccessDialog', () => {
  it('blocks a duration above the policy maximum and a too-short reason without calling the API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderDialog();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Duration unit' }), 'days');
    const amount = screen.getByRole('spinbutton');
    await userEvent.clear(amount);
    await userEvent.type(amount, '10');
    await userEvent.type(screen.getByLabelText('Reason'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('The maximum is 3 days')).toBeInTheDocument();
    expect(screen.getByText(/at least 10 characters/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the chosen level, duration in hours and reason, then closes', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(Response.json({ data: { id: 'q1', status: 'pending' } }, { status: 201 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const { onClose } = renderDialog();

    await userEvent.selectOptions(screen.getByLabelText('Permission level'), 'write');
    await userEvent.type(screen.getByLabelText('Reason'), 'Prototype for the launch demo');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/orgs/o1/requests');
    expect(JSON.parse(init.body as string)).toEqual({
      resourceId: 'r1',
      permissionLevel: 'write',
      durationHours: 24,
      reason: 'Prototype for the launch demo',
    });
  });

  it('shows the server message when the request is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            {
              error: {
                code: 'CONFLICT',
                message: 'You already have an open request for this resource.',
              },
            },
            { status: 409 },
          ),
        ),
      ),
    );
    const { onClose } = renderDialog();
    await userEvent.type(screen.getByLabelText('Reason'), 'Prototype for the launch demo');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already have an open request');
    expect(onClose).not.toHaveBeenCalled();
  });
});
