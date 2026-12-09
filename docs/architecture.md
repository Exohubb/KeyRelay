# Architecture

KeyRelay is a modular monolith: one Express API, one React single-page app and one worker process that shares the API codebase. MongoDB stores data. Redis holds rate-limit counters and the job queue.

```
 Browser (React SPA)
        |  HTTPS, session cookie
        v
 +---------------- Express API ----------------+        +-------------+
 |  middleware: helmet, cors, rate limit, auth  |        |   Worker    |
 |  modules: auth, organizations, members,      |        |  (BullMQ)   |
 |  resources, requests, grants, vault,         |        |  expiry,    |
 |  gateway, integrations, audit, notifications |        |  revocation |
 +------+--------------------+-----------+------+        +------+------+
        |                    |           |                      |
        v                    v           v                      v
    MongoDB                Redis    Provider APIs  <------------+
 (data, audit)       (limits, queue) (GitHub, Gemini, OpenAI-compatible)
```

The gateway is a route group inside the API (`/gateway/*`), authenticated by virtual key instead of session. It shares services with the rest of the app. It is not a separate service.

## Repository layout

```
server/                     Express + TypeScript API and worker
  src/
    config/                 Environment validation, constants
    shared/                 Errors, logger, crypto helpers, pagination, middleware
    modules/<feature>/      One folder per feature
      <feature>.routes.ts
      <feature>.controller.ts
      <feature>.service.ts
      <feature>.model.ts
      <feature>.schemas.ts  Zod request validation
    providers/              Provider adapters (github, gemini, openai-compatible)
    worker/                 Job definitions and worker entry point
  tests/
web/                        React + Vite + TypeScript SPA
  src/
    app/                    Router, providers, layouts
    features/<feature>/     Components, hooks, API calls per feature
    components/ui/          Shared UI primitives
    lib/                    API client, utilities
docs/
```

Rules for layers:

- Routes declare paths, validation and permission requirements. Nothing else.
- Controllers translate HTTP to service calls and back.
- Services hold business rules and talk to models. Services never read `req` or `res`.
- Models define schema and indexes only.

## Key decisions

**Sessions, not JWTs in local storage.** The API issues a random session id stored in an `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie. Session records live in MongoDB and are revocable. Mutating requests require a CSRF token header. This avoids token theft through XSS and allows immediate sign-out of a user during offboarding.

**Passwords with argon2id.** Passwords are hashed with the `argon2` package. GitHub OAuth login is a later addition.

**Envelope for secrets.** Secrets are encrypted with AES-256-GCM using a random 12-byte IV per encryption and the credential id and version as additional authenticated data. The master key comes from `ENCRYPTION_KEY` (32 bytes, base64) in the environment, never from the database. Each stored value keeps a `keyId` so the master key can be rotated later. Ciphertext, IV and auth tag are stored together.

**Virtual keys.** Format `kr_live_<32 random bytes, base64url>`. Only a SHA-256 hash and a short display prefix are stored. SHA-256 is appropriate here because the key has 256 bits of entropy, so a slow hash adds nothing. The full key is shown once.

**Gateway safety.** Upstream destinations come from an allowlist of provider base URLs held in code and checked against the resource configuration. Clients cannot supply a URL. Request bodies are size-limited. Provider credentials are decrypted per request and never logged or returned. Upstream response headers are filtered.

**Expiry at check time.** Every grant lookup filters on `status` and `expiresAt > now`. The worker only moves state and calls providers.

**Idempotency.** Provisioning and revocation jobs use a deterministic job id (`grant:<id>:provision`) and transition state with conditional updates (`findOneAndUpdate` with the expected current status). A retried job that finds the grant already in the target state does nothing. Duplicate open requests are blocked by a partial unique index.

**Audit log is append-only.** The audit model exposes only `create` and reads. No update or delete code path exists, and the audit collection is written through one service function. Each entry stores actor, action, target, organization, IP and a redacted metadata object.

**Tenant isolation.** Every tenant-scoped model has `organizationId`. Services receive the organization from the authenticated membership, never from the request body. Queries always include it. Tests assert cross-tenant access returns 404.

## Data model

| Collection       | Purpose                                              | Notable indexes                                               |
| ---------------- | ---------------------------------------------------- | ------------------------------------------------------------- |
| `users`          | Account, password hash, optional linked GitHub login | unique `email`                                                |
| `sessions`       | Server-side sessions, CSRF secret, expiry            | TTL on `expiresAt`                                            |
| `organizations`  | Workspace                                            | unique `slug`                                                 |
| `memberships`    | User in organization with role, department, status   | unique `(organizationId, userId)`                             |
| `invitations`    | Pending invites with hashed token                    | unique token hash, TTL                                        |
| `departments`    | Groups with manager ids                              | unique `(organizationId, name)`                               |
| `integrations`   | Connected providers, encrypted provider token        | `(organizationId, provider)`                                  |
| `resources`      | Catalog entries, mechanism, config, policy           | `(organizationId, name)`, text search                         |
| `credentials`    | Encrypted vault versions                             | `(organizationId, resourceId, version)` unique                |
| `accessRequests` | Requests and decisions                               | partial unique on open `(organizationId, userId, resourceId)` |
| `accessGrants`   | Granted access with lifecycle state                  | `(organizationId, userId, status)`, `expiresAt`               |
| `virtualKeys`    | Hashed gateway keys, limits                          | unique `keyHash`                                              |
| `usageRecords`   | One row per gateway call                             | `(organizationId, userId, createdAt)`                         |
| `notifications`  | Per-user notifications                               | `(userId, readAt, createdAt)`                                 |
| `auditLogs`      | Append-only events                                   | `(organizationId, createdAt)`, text search                    |

## API conventions

- Base path `/api/v1`. JSON only.
- Success: `{ "data": ..., "meta": { ... } }`. Lists include `meta.page`, `meta.pageSize`, `meta.total`.
- Error: `{ "error": { "code": "FORBIDDEN", "message": "...", "details": [...] } }`. Codes are stable strings, messages are for people.
- Validation failures return 422 with field-level `details`.
- Status codes: 401 not signed in, 403 signed in but not allowed, 404 not found or not in your organization, 409 conflict (duplicate, wrong state), 429 rate limited, 502/504 upstream failures.

## Provider adapter interface

```ts
interface ProviderAdapter {
  id: string;
  capabilities: { provision: boolean; revoke: boolean; verify: boolean; gateway: boolean };
  verifyConnection?(integration): Promise<VerifyResult>;
  provision?(grant): Promise<ProvisionResult>; // direct providers
  revoke?(grant): Promise<RevokeResult>;
  forward?(request, credential): Promise<Response>; // gateway providers
}
```

An adapter only implements what the provider officially supports. The UI reads `capabilities` to decide which mechanisms to offer, so unsupported actions never appear as buttons.

## Testing approach

- Vitest and Supertest against a real MongoDB (container) with a fresh database per test file. Provider calls are mocked at the adapter boundary.
- React Testing Library for key forms and states.
- Playwright for the request, approve and use flow.
- Real GitHub and Gemini calls are verified manually with development accounts and recorded in `docs/testing.md`.
