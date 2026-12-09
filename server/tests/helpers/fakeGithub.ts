/**
 * A stateful fake of the parts of the GitHub REST API that KeyRelay uses.
 * It follows GitHub's documented behavior: inviting returns 201 with an invitation that must be accepted,
 * collaborators answer 204 and everyone else 404, and removing someone twice is harmless.
 * Failures can be injected per call to test retries.
 */
type Method = 'GET' | 'PUT' | 'DELETE';

export function createFakeGithub(validToken: string) {
  const collaborators = new Set<string>();
  const invitations = new Map<number, string>();
  let nextInvitationId = 1000;
  const calls: { method: string; path: string; token: string | undefined }[] = [];
  const failures: { match: RegExp; status: number; times: number }[] = [];
  let unreachable = 0;
  let ignoreRemovals = 0;

  const json = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });

  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    if (unreachable > 0) {
      unreachable -= 1;
      throw new TypeError('fetch failed');
    }
    const parsed = new URL(String(url));
    if (parsed.origin !== 'https://api.github.com')
      throw new Error(`Unexpected host called: ${parsed.origin}`);
    const method = (init?.method ?? 'GET') as Method;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const token = headers.Authorization?.replace('Bearer ', '');
    const path = parsed.pathname;
    calls.push({ method, path: `${method} ${path}`, token });

    const injected = failures.find((f) => f.times > 0 && f.match.test(`${method} ${path}`));
    if (injected) {
      injected.times -= 1;
      return json(injected.status, { message: 'injected failure' });
    }
    if (token !== validToken) return json(401, { message: 'Bad credentials' });

    const repo = /^\/repos\/([^/]+)\/([^/]+)$/.exec(path);
    if (repo && method === 'GET')
      return repo[2] === 'missing'
        ? json(404, {})
        : json(200, { full_name: `${repo[1]}/${repo[2]}` });

    const collaborator = /^\/repos\/[^/]+\/[^/]+\/collaborators\/([^/]+)$/.exec(path);
    if (collaborator) {
      const user = decodeURIComponent(collaborator[1]!).toLowerCase();
      if (method === 'GET') return collaborators.has(user) ? json(204) : json(404, {});
      if (method === 'PUT') {
        if (collaborators.has(user)) return json(204);
        const existing = [...invitations].find(([, invitee]) => invitee === user);
        const id = existing?.[0] ?? nextInvitationId++;
        invitations.set(id, user);
        return json(201, { id, invitee: { login: user } });
      }
      if (method === 'DELETE') {
        // Models a provider that says "removed" while the person is still listed.
        if (ignoreRemovals > 0) ignoreRemovals -= 1;
        else collaborators.delete(user);
        return json(204);
      }
    }
    if (path.endsWith('/invitations') && method === 'GET') {
      return json(
        200,
        [...invitations].map(([id, login]) => ({ id, invitee: { login } })),
      );
    }
    const invitation = /\/invitations\/(\d+)$/.exec(path);
    if (invitation && method === 'DELETE') {
      invitations.delete(Number(invitation[1]));
      return json(204);
    }
    return json(404, { message: `Unhandled ${method} ${path}` });
  }) as typeof fetch;

  return {
    fetchImpl,
    calls,
    collaborators,
    invitations,
    /** The invited person accepts the invitation in GitHub. */
    accept(username: string) {
      const user = username.toLowerCase();
      for (const [id, login] of invitations) {
        if (login === user) {
          invitations.delete(id);
          collaborators.add(user);
        }
      }
    },
    /** The next `times` calls matching "METHOD /path" fail with `status`. */
    failNext(match: RegExp, status: number, times = 1) {
      failures.push({ match, status, times });
    },
    /** The next `times` removals answer 204 but leave the person in place. */
    ignoreRemovals(times = 1) {
      ignoreRemovals = times;
    },
    /** The next `times` calls cannot reach GitHub at all. */
    goOffline(times = 1) {
      unreachable = times;
    },
  };
}
