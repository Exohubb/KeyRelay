# Architecture

KeyRelay is a modular monolith: one Express API, one React single-page app and one worker process that shares the API codebase. MongoDB stores all data. Redis holds the gateway and credential-reveal rate-limit counters. There is no job queue: the worker finds due work in MongoDB (see "Background worker").

```

```

Browser (React SPA) API client with a virtual key (OpenAI-compatible)
| HTTPS, session cookie | Authorization: Bearer kr_live_...
v v
+---------------------- Express API ----------------------+ +--------------+
| /api/v1/* sessions + CSRF, tenant and role checks | | Worker |
| /gateway/v1/* virtual key, limits, forwarding | | every 15 s: |
| modules: auth, organizations, members, departments, | | expiry, |
| resources, requests, grants, vault, gateway, usage, | | warnings, |
| notifications, audit, analytics | | GitHub sync |
+---------+----------------------+------------------+------+ +------+-------+
| | | |
v v v v
MongoDB Redis Provider APIs <-------------+
(data, audit, work state) (rate limits) (Gemini and other OpenAI-compatible, GitHub)

```

The gateway is a route group inside the API (`/gateway/*`), authenticated by virtual key instead of session. It shares services with the rest of the app. It is not a separate service.

## Repository layout

```

server/ Express + TypeScript API and worker
src/
config/ Environment validation, constants
shared/ Errors, logger, crypto helpers, pagination, middleware
modules/<feature>/ One folder per feature
<feature>.routes.ts
<feature>.controller.ts
<feature>.service.ts
<feature>.model.ts
<feature>.schemas.ts Zod request validation
providers/ Provider descriptions and the GitHub client
worker/ Background worker cycle and entry point
tests/
web/ React + Vite + TypeScript SPA
src/
app/ Router, providers, layouts
features/<feature>/ Components, hooks, API calls per feature
components/ui/ Shared UI primitives
lib/ API client, utilities
docs/

````

Rules for layers:

- Routes declare paths, validation and permission requirements. Nothing else.
- Controllers translate HTTP to service calls and back.
- Services hold business rules and talk to models. Services never read `req` or `res`.
- Models define schema and indexes only.

## Key decisions

**Sessions, not JWTs in local storage.** The API issues a random session id stored in an `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie. Session records live in MongoDB and are revocable. Mutating requests require a CSRF token header. This avoids token theft through XSS and allows immediate sign-out of a user during offboarding.

**Passwords with argon2id.** Passwords are hashed with the `argon2` package. There is no GitHub sign-in: people type their GitHub username when requesting GitHub access, and GitHub itself requires them to accept the invitation.

**Envelope for secrets.** Secrets are encrypted with AES-256-GCM using a random 12-byte IV per encryption and the credential id and version as additional authenticated data. The master key comes from `ENCRYPTION_KEY` (32 bytes, base64) in the environment, never from the database. Each stored value keeps a `keyId` so the master key can be rotated later. Ciphertext, IV and auth tag are stored together.

**Virtual keys.** Format `kr_live_<32 random bytes, base64url>`. Only a SHA-256 hash and a short non-secret hint are stored. SHA-256 is appropriate here because the key has 256 bits of entropy, so a slow hash adds nothing. The full key is shown once.

**Gateway safety.** Upstream destinations come from an allowlist of provider base URLs held in code and checked against the resource configuration. Clients cannot supply a URL. Request bodies are size-limited. Provider credentials are decrypted per request and never logged or returned. Upstream response headers are filtered.

**Expiry at check time.** Every access check compares `expiresAt` with the current time, so an expired grant is denied even if the worker has not run. The worker only tidies state and talks to providers.

**Idempotency.** Every state change is a conditional update that names the state it expects (for example "only if still pending"), so retries and concurrent requests cannot apply a change twice. Partial unique indexes allow one open request and one live grant per person and resource. Provider calls are written to be repeatable: inviting someone who is already invited, or removing someone who is already gone, changes nothing.


**Audit log is append-only.** The audit model exposes only `create` and reads. No update or delete code path exists, and the audit collection is written through one service function. Each entry stores actor, action, target, organization, IP and a redacted metadata object.

**Tenant isolation.** Every tenant-scoped model has `organizationId`. Services receive the organization from the authenticated membership, never from the request body. Queries always include it. Tests assert cross-tenant access returns 404.

## Data model

| Collection       | Purpose                                              | Notable indexes                                               |
| ---------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| `users`          | Account, password hash, optional GitHub username     | unique `email`                                                |
| `sessions`       | Server-side sessions, CSRF secret, expiry            | TTL on `expiresAt`                                            |
| `organizations`  | Workspace                                            | unique `slug`                                                 |
| `memberships`    | User in organization with role, department, status   | unique `(organizationId, userId)`                             |
| `invitations`    | Pending invites with hashed token                    | unique token hash, TTL                                        |
| `departments`    | Groups with manager ids                              | unique `(organizationId, name)`                               |
| `resources`      | Catalog entries, mechanism, config, policy           | unique `(organizationId, name)` ignoring case                 |
| `credentials`    | Encrypted vault versions                             | `(organizationId, resourceId, version)` unique                |
| `accessRequests` | Requests and decisions                               | partial unique on open `(organizationId, userId, resourceId)` |
| `accessGrants`   | Granted access, lifecycle state, provider sync state | one live grant per person and resource, `sync.nextAttemptAt`  |
| `virtualKeys`    | Hashed gateway keys, limits                          | unique `keyHash`                                              |
| `usageRecords`   | One row per gateway call                             | `(organizationId, userId, createdAt)`                         |
| `notifications`  | Per-user notifications                               | `(userId, readAt, createdAt)`                                 |
| `auditLogs`      | Append-only events                                   | `(organizationId, createdAt)`, `(organizationId, action, createdAt)`                    |

## API conventions

- Base path `/api/v1`. JSON only.
- Success: `{ "data": ..., "meta": { ... } }`. Lists include `meta.page`, `meta.pageSize`, `meta.total`.
- Error: `{ "error": { "code": "FORBIDDEN", "message": "...", "details": [...] } }`. Codes are stable strings, messages are for people.
- Validation failures return 422 with field-level `details`.
- Status codes: 401 not signed in, 403 signed in but not allowed, 404 not found or not in your organization, 409 conflict (duplicate, wrong state), 429 rate limited, 502/504 upstream failures.

## Provider integrations

Providers are described by what they can really do, taken from their documentation:

```ts
interface ProviderCapabilities {
  gateway: boolean; // can be forwarded to with a company key
  verify: boolean; // a stored credential can be checked
  provision: boolean; // can grant access to a person on the provider
  revoke: boolean; // can remove that access
}
````

- `server/src/providers/gatewayProviders.ts`: Gemini, OpenAI, Groq and OpenRouter share one OpenAI-compatible code path. Each entry fixes the base URL, the allowed routes and how to recognize a refused credential. Gemini answers HTTP 400, not 401, for an invalid key, which was found by testing the live API.
- `server/src/providers/githubAdapter.ts`: invites, checks and removes repository collaborators. GitHub sends an invitation that the person must accept, so access is not active until GitHub shows the person as a collaborator.

The UI and API only offer what the resource's provider supports, so unsupported actions never appear.

## Access lifecycle

```
requested -> approved -> active -> expired
                |          |
                |          +--> revocation_pending -> revoked
                v
          provisioning (GitHub only) -> failed
```

- Vault and gateway access is delivered by KeyRelay, so it is `active` at approval and `expired` or `revoked` immediately when it ends.
- GitHub access starts as `provisioning`. It becomes `active` only when GitHub shows the person as a collaborator, and `revoked` or `expired` only after GitHub shows they are gone. Until then it reads "removing access". A deadline passing does not make a GitHub grant "expired" by itself.

## Background worker

`server/src/worker/` runs one cycle every 15 seconds (`npm run dev:worker`, or `node dist/worker/index.js`):

1. Expire local grants whose time ran out and disable their keys.
2. Start removal of GitHub grants whose time ran out.
3. Warn people about access ending within 24 hours, once per grant.
4. Run due GitHub steps (invite, check acceptance, remove, retry).

**Why not BullMQ.** The original plan used a queue. The work here is "find grants that are due", which MongoDB already answers, and the state must live next to the grant anyway (attempts, last error, next attempt time). A queue would duplicate that state and add Redis as a hard dependency for correctness. Instead:

- A step is claimed with a conditional update that pushes `sync.nextAttemptAt` two minutes ahead (a lease), so two workers never handle the same grant. A crashed worker's lease simply expires.
- Failures back off exponentially (30 s, 1 min, 2 min, ... up to 1 hour). Provisioning gives up after 6 attempts and tells the person and admins. Removal never gives up: after 6 attempts the grant is flagged as stalled and admins are alerted to remove the person by hand.
- Because correctness never depends on the worker running on time, a delayed or stopped worker only delays cleanup and notifications.

The trade-off is polling every 15 seconds instead of instant dispatch. That is fine for this workload and is easy to explain and test.

## Notifications

In-app only, stored in MongoDB and shown with an unread count that refreshes every 30 seconds. There is no email and no real-time push (Socket.IO was considered and left out because polling meets the need). A failure to create a notification is logged and never fails the action that caused it.

## Testing approach

See `docs/testing.md`. In short: Vitest and Supertest against a real MongoDB and Redis for the API, React Testing Library for forms and states, and Playwright for the main journeys. GitHub is tested against a stateful fake and Gemini against a mock plus live checks, as described there.
