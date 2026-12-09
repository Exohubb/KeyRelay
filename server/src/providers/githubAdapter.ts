/**
 * GitHub integration: manages repository collaborators through the REST API.
 *
 * Facts this relies on (from GitHub's REST documentation):
 * - PUT /repos/{owner}/{repo}/collaborators/{username} sends an invitation. The person must accept
 *   it, so access is not "active" until they do. A 201 response returns the invitation; 204 means
 *   the person already has access.
 * - GET .../collaborators/{username} answers 204 for a collaborator and 404 otherwise.
 * - GET .../invitations lists open invitations, DELETE .../invitations/{id} cancels one.
 * - DELETE .../collaborators/{username} removes a collaborator.
 *
 * Every call has a timeout. Results are explicit values (never thrown strings), so the lifecycle
 * code can tell "GitHub said no" apart from "GitHub could not be reached".
 */
import type { ProviderCapabilities } from './gatewayProviders.js';

export const GITHUB_API = 'https://api.github.com';
export const GITHUB_PERMISSIONS = ['pull', 'push'] as const;
const TIMEOUT_MS = 15_000;

export const GITHUB_CAPABILITIES: ProviderCapabilities = {
  gateway: false,
  verify: true,
  provision: true,
  revoke: true,
};

export interface GithubTarget {
  owner: string;
  repo: string;
}

export type InviteResult =
  | { kind: 'invited'; invitationId: number }
  | { kind: 'already_collaborator' }
  | { kind: 'failed'; retryable: boolean; message: string };

export type CollaboratorState = 'collaborator' | 'invited' | 'none' | 'unknown';
export type RemoveResult =
  { kind: 'removed' } | { kind: 'failed'; retryable: boolean; message: string };

/** GitHub account names: 1 to 39 letters, digits or single hyphens, not starting or ending with one. */
export const GITHUB_USERNAME = /^(?!-)(?!.*--)[A-Za-z0-9-]{1,39}(?<!-)$/;

interface Deps {
  fetchImpl: typeof fetch;
  token: string;
}

const segment = (value: string) => encodeURIComponent(value);

function describeFailure(status: number): { retryable: boolean; message: string } {
  if (status === 401)
    return { retryable: false, message: 'GitHub rejected the stored token (401). Replace it.' };
  if (status === 403)
    return {
      retryable: true,
      message: 'GitHub refused the request (403): missing permission or rate limited.',
    };
  if (status === 404)
    return {
      retryable: false,
      message:
        "GitHub could not find the repository or user (404). Check the names and the token's access.",
    };
  if (status === 422)
    return {
      retryable: false,
      message: 'GitHub rejected the request (422): the user may not be allowed as a collaborator.',
    };
  if (status === 429 || status >= 500)
    return {
      retryable: true,
      message: `GitHub is unavailable or rate limiting (${status}). Will retry.`,
    };
  return { retryable: false, message: `Unexpected GitHub response (${status}).` };
}

export function createGithubClient({ fetchImpl, token }: Deps) {
  async function call(method: string, path: string, body?: unknown): Promise<Response> {
    return fetchImpl(`${GITHUB_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'manual',
    });
  }
  const repoPath = ({ owner, repo }: GithubTarget) => `/repos/${segment(owner)}/${segment(repo)}`;
  const unreachable = {
    kind: 'failed',
    retryable: true,
    message: 'Could not reach GitHub. Will retry.',
  } as const;

  return {
    /** Confirms the token can see the repository. */
    async verify(target: GithubTarget): Promise<{ ok: boolean; message: string }> {
      try {
        const response = await call('GET', repoPath(target));
        if (response.ok)
          return { ok: true, message: 'GitHub accepted the token and can see the repository.' };
        return { ok: false, message: describeFailure(response.status).message };
      } catch {
        return { ok: false, message: 'Could not reach GitHub.' };
      }
    },

    async invite(
      target: GithubTarget,
      username: string,
      permission: (typeof GITHUB_PERMISSIONS)[number],
    ): Promise<InviteResult> {
      try {
        const response = await call(
          'PUT',
          `${repoPath(target)}/collaborators/${segment(username)}`,
          { permission },
        );
        if (response.status === 201) {
          const invitation = (await response.json().catch(() => ({}))) as { id?: number };
          return typeof invitation.id === 'number'
            ? { kind: 'invited', invitationId: invitation.id }
            : { kind: 'invited', invitationId: 0 };
        }
        if (response.status === 204) return { kind: 'already_collaborator' };
        return { kind: 'failed', ...describeFailure(response.status) };
      } catch {
        return unreachable;
      }
    },

    /** Reports whether the person is a collaborator, has a pending invitation, or has neither. */
    async stateOf(target: GithubTarget, username: string): Promise<CollaboratorState> {
      try {
        const collaborator = await call(
          'GET',
          `${repoPath(target)}/collaborators/${segment(username)}`,
        );
        if (collaborator.status === 204) return 'collaborator';
        if (collaborator.status !== 404) return 'unknown';
        const invitations = await call('GET', `${repoPath(target)}/invitations?per_page=100`);
        if (!invitations.ok) return 'unknown';
        const open = (await invitations.json().catch(() => [])) as {
          invitee?: { login?: string };
        }[];
        const pending = open.some(
          (item) => item.invitee?.login?.toLowerCase() === username.toLowerCase(),
        );
        return pending ? 'invited' : 'none';
      } catch {
        return 'unknown';
      }
    },

    async cancelInvitation(target: GithubTarget, invitationId: number): Promise<RemoveResult> {
      try {
        const response = await call('DELETE', `${repoPath(target)}/invitations/${invitationId}`);
        if (response.status === 204 || response.status === 404) return { kind: 'removed' };
        return { kind: 'failed', ...describeFailure(response.status) };
      } catch {
        return unreachable;
      }
    },

    async removeCollaborator(target: GithubTarget, username: string): Promise<RemoveResult> {
      try {
        const response = await call(
          'DELETE',
          `${repoPath(target)}/collaborators/${segment(username)}`,
        );
        if (response.status === 204) return { kind: 'removed' };
        return { kind: 'failed', ...describeFailure(response.status) };
      } catch {
        return unreachable;
      }
    },
  };
}

export type GithubClient = ReturnType<typeof createGithubClient>;
