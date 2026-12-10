/**
 * Tests the sign-in form: client validation, server error display and successful sign-in.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const session = {
  user: { id: '1', name: 'Ada Admin', email: 'ada@acme.test' },
  workspaces: [],
  csrfToken: 'csrf',
};

function renderLogin() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/home', element: <p>Signed-in home</p> },
    ],
    { initialEntries: ['/login'] },
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

/** First call is the session check (signed out); later calls are handled by the test. */
function stubApi(loginResponse: Response) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      url.endsWith('/auth/me')
        ? Response.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in' } }, { status: 401 })
        : loginResponse,
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('LoginPage', () => {
  it('shows field errors without calling the API when the form is invalid', async () => {
    const fetchMock = stubApi(Response.json({ data: session }));
    renderLogin();
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/auth/login'))).toBe(false);
  });

  it('shows the server error when credentials are wrong', async () => {
    stubApi(
      Response.json(
        { error: { code: 'UNAUTHENTICATED', message: 'Invalid email or password.' } },
        { status: 401 },
      ),
    );
    renderLogin();
    await userEvent.type(await screen.findByLabelText('Email'), 'ada@acme.test');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
  });

  it('signs in and navigates home on success', async () => {
    stubApi(Response.json({ data: session }));
    renderLogin();
    await userEvent.type(await screen.findByLabelText('Email'), 'ada@acme.test');
    await userEvent.type(screen.getByLabelText('Password'), 'correct-horse');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByText('Signed-in home')).toBeInTheDocument());
  });
});
