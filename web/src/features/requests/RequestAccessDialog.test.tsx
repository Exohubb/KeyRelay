/**
 * Tests the request dialog: policy limits are enforced before anything is sent, valid requests reach
 * the API with the chosen terms, and GitHub requests ask for (and remember) a username.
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
const githubTarget: RequestTarget = {
  ...target,
  resourceName: 'Platform repo',
  permissionLevels: ['pull', 'push'],
  githubRepo: 'acme/platform',
};

const session = (githubUsername: string | null) => ({
  user: { id: 'u1', name: 'Eli', email: 'eli@acme.test', githubUsername },
  workspaces: [],
  csrfToken: 'csrf',
});

/** Answers the session lookup, and sends everything else to `onRequest`. */
function stubApi(options: {
  githubUsername?: string | null;
  onRequest?: (url: string, init: RequestInit) => Response;
}) {
  const submissions: [string, RequestInit][] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit = {}) => {
      if (url.endsWith('/auth/me'))
        return Promise.resolve(Response.json({ data: session(options.githubUsername ?? null) }));
      submissions.push([url, init]);
      return Promise.resolve(
        options.onRequest?.(url, init) ??
          Response.json({ data: { id: 'q1', status: 'pending' } }, { status: 201 }),
      );
    }),
  );
  return submissions;
}

function renderDialog(dialogTarget: RequestTarget = target) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <RequestAccessDialog orgId="o1" target={dialogTarget} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

afterEach(() => vi.unstubAllGlobals());

describe('RequestAccessDialog', () => {
  it('blocks a duration above the policy maximum and a too-short reason without calling the API', async () => {
    const submissions = stubApi({});
    renderDialog();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Duration unit' }), 'days');
    const amount = screen.getByRole('spinbutton');
    await userEvent.clear(amount);
    await userEvent.type(amount, '10');
    await userEvent.type(screen.getByLabelText('Reason'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));

    expect(await screen.findByText('The maximum is 3 days')).toBeInTheDocument();
    expect(screen.getByText(/at least 10 characters/)).toBeInTheDocument();
    expect(submissions).toHaveLength(0);
  });

  it('sends the chosen level, duration in hours and reason, then closes', async () => {
    const submissions = stubApi({});
    const { onClose } = renderDialog();

    await userEvent.selectOptions(screen.getByLabelText('Permission level'), 'write');
    await userEvent.type(screen.getByLabelText('Reason'), 'Prototype for the launch demo');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [url, init] = submissions[0]!;
    expect(url).toBe('/api/v1/orgs/o1/requests');
    expect(JSON.parse(init.body as string)).toEqual({
      resourceId: 'r1',
      permissionLevel: 'write',
      durationHours: 24,
      reason: 'Prototype for the launch demo',
    });
  });

  it('shows the server message when the request is rejected', async () => {
    stubApi({
      onRequest: () =>
        Response.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'You already have an open request for this resource.',
            },
          },
          { status: 409 },
        ),
    });
    const { onClose } = renderDialog();
    await userEvent.type(screen.getByLabelText('Reason'), 'Prototype for the launch demo');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already have an open request');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks for a GitHub username for GitHub resources and will not send without one', async () => {
    const submissions = stubApi({ githubUsername: null });
    renderDialog(githubTarget);
    expect(await screen.findByLabelText('GitHub username')).toHaveValue('');
    expect(screen.getByText(/invite this account to acme\/platform/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Reason'), 'Need to review the pull requests');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText('Enter your GitHub username')).toBeInTheDocument();
    expect(submissions).toHaveLength(0);
  });

  it('prefills the saved GitHub username and sends it with the request', async () => {
    const submissions = stubApi({ githubUsername: 'eli-dev' });
    const { onClose } = renderDialog(githubTarget);
    await waitFor(() => expect(screen.getByLabelText('GitHub username')).toHaveValue('eli-dev'));

    await userEvent.type(screen.getByLabelText('Reason'), 'Need to review the pull requests');
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(JSON.parse(submissions[0]![1].body as string)).toMatchObject({
      permissionLevel: 'pull',
      githubUsername: 'eli-dev',
    });
  });

  it('does not ask for a GitHub username on other resources', async () => {
    stubApi({});
    renderDialog();
    expect(screen.queryByLabelText('GitHub username')).not.toBeInTheDocument();
  });
});
