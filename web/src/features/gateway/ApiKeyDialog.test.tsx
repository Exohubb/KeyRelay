/**
 * Tests virtual key handling in the UI: the full key appears once, on creation only.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Grant } from '@/features/grants/grantsApi';
import { ApiKeyDialog } from './ApiKeyDialog';

const grant: Grant = {
  id: 'g1',
  resource: {
    id: 'r1',
    name: 'Gemini API',
    provider: 'Google',
    maxDurationHours: 168,
    githubRepo: null,
  },
  user: { id: 'u1', name: 'Eli', email: 'eli@acme.test' },
  permissionLevel: 'read',
  mechanism: 'gateway',
  externalUser: null,
  syncError: null,
  stalled: false,
  status: 'active',
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  createdAt: new Date().toISOString(),
  revokedAt: null,
  revocationReason: null,
};

const FULL_KEY = 'kr_live_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcdefg';
const meta = {
  id: 'k1',
  grantId: 'g1',
  hint: 'kr_live_AbCd…defg',
  status: 'active',
  createdAt: new Date().toISOString(),
  lastUsedAt: null,
  revokedAt: null,
};

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ApiKeyDialog orgId="o1" grant={grant} onClose={() => undefined} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('ApiKeyDialog', () => {
  it('shows the full key once after creating it, with the gateway address', async () => {
    let created = false;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          created = true;
          return Promise.resolve(
            Response.json(
              {
                data: {
                  ...meta,
                  key: FULL_KEY,
                  gatewayBaseUrl: 'https://keyrelay.test/gateway/v1',
                },
              },
              { status: 201 },
            ),
          );
        }
        return Promise.resolve(Response.json({ data: created ? [meta] : [] }));
      }),
    );
    renderDialog();

    await userEvent.click(await screen.findByRole('button', { name: 'Create key' }));
    expect(await screen.findByTestId('new-api-key')).toHaveTextContent(FULL_KEY);
    expect(screen.getByText(/shown only once/)).toBeInTheDocument();
    expect(screen.getByText('https://keyrelay.test/gateway/v1')).toBeInTheDocument();
    expect(screen.getByTestId('example-chat')).toHaveTextContent(
      'curl https://keyrelay.test/gateway/v1/chat/completions',
    );
    expect(screen.getByTestId('example-list-models')).toHaveTextContent(
      'https://keyrelay.test/gateway/v1/models',
    );
    expect(screen.queryByText('<model>')).not.toBeInTheDocument();
  });
  it('has a copy button for the key, the address and each command', async () => {
    let created = false;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          created = true;
          return Promise.resolve(
            Response.json(
              {
                data: {
                  ...meta,
                  key: FULL_KEY,
                  gatewayBaseUrl: 'https://keyrelay.test/gateway/v1',
                },
              },
              { status: 201 },
            ),
          );
        }
        return Promise.resolve(Response.json({ data: created ? [meta] : [] }));
      }),
    );
    renderDialog();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Create key' }));
    await screen.findByTestId('new-api-key');
    for (const name of [
      'Copy API key',
      'Copy gateway address',
      'Copy the list-models command',
      'Copy the chat command',
    ]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    await user.click(screen.getByRole('button', { name: 'Copy the chat command' }));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain(`Bearer ${FULL_KEY}`);
    expect(copied).toContain('/chat/completions');
  });

  it('lists an existing key by hint only, and offers to revoke or replace it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ data: [meta] }))),
    );
    renderDialog();
    expect(await screen.findByText('kr_live_AbCd…defg')).toBeInTheDocument();
    expect(screen.queryByText(FULL_KEY)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create new key' })).toBeInTheDocument();
    expect(screen.getByText(/revokes the current one/)).toBeInTheDocument();
  });

  it('shows why a key could not be created', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) =>
        Promise.resolve(
          init?.method === 'POST'
            ? Response.json(
                {
                  error: {
                    code: 'CONFLICT',
                    message: 'This access is no longer active, so a key cannot be created.',
                  },
                },
                { status: 409 },
              )
            : Response.json({ data: [] }),
        ),
      ),
    );
    renderDialog();
    await userEvent.click(await screen.findByRole('button', { name: 'Create key' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no longer active');
    expect(screen.queryByTestId('new-api-key')).not.toBeInTheDocument();
  });
});
