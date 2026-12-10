# API reference

Base path `/api/v1`. JSON only. This list was generated from the route definitions, so it matches the code. Request and response bodies are validated with Zod schemas in each module's `*.schemas.ts` file.

## Conventions

- **Success:** `{ "data": ..., "meta": { "page", "pageSize", "total" } }`. `meta` appears on lists.
- **Error:** `{ "error": { "code": "FORBIDDEN", "message": "...", "details": [...] } }`. Codes are stable strings. Validation failures return 422 with one entry per field in `details`.
- **Status codes:** 401 not signed in, 403 not allowed, 404 not found or not in your organization, 409 conflict or wrong state, 413 body too large, 422 invalid input, 429 rate limited, 502/503/504 upstream or availability problems.
- **Auth:** an `HttpOnly` session cookie. Every `POST`, `PUT`, `PATCH` and `DELETE` also needs the `X-CSRF-Token` header (returned by sign-in, sign-up and `GET /auth/me`).
- **Tenancy:** everything under `/orgs/:orgId` requires an active membership. Non-members get 404.
- **Pagination:** `?page=1&pageSize=25` (page size 1 to 100).

"Permission" below is the named permission the route requires. Roles map to permissions in `server/src/shared/permissions.ts`:

| Permission                                                   | admin | manager | employee |
| ------------------------------------------------------------ | :---: | :-----: | :------: |
| `members:read`                                               |  yes  |   yes   |          |
| `members:manage`, `invitations:manage`, `departments:manage` |  yes  |         |          |
| `departments:read`, `resources:read`                         |  yes  |   yes   |   yes    |
| `requests:create` (ask for, renew and use access)            |       |   yes   |   yes    |
| `resources:manage`, `audit:read`                             |  yes  |         |          |
| `requests:review`, `grants:manage`, `analytics:read`         |  yes  |   yes   |          |

Managers act only on people in departments they manage. Admins manage the platform and hold no access: they cannot request or renew access, create gateway keys or view stored secrets, and a key owned by an admin is refused by the gateway. Someone must hand back their access before being made an admin (`409` otherwise).

## Accounts

| Method | Path                         | Notes                                                               |
| ------ | ---------------------------- | ------------------------------------------------------------------- |
| POST   | `/auth/signup`               | Creates an account and signs in. Rate limited.                      |
| POST   | `/auth/login`                | Rate limited. Same error for a wrong password and an unknown email. |
| POST   | `/auth/logout`               |                                                                     |
| GET    | `/auth/me`                   | Current user, workspaces with role and permissions, CSRF token.     |
| GET    | `/invitations/:token`        | Public preview of an invitation.                                    |
| POST   | `/invitations/:token/accept` | Signed in, and the email must match the invitation.                 |
| GET    | `/health`                    | Reports real database state (503 when degraded).                    |

## Workspace (`/orgs`)

| Method        | Path                                     | Permission                                 |
| ------------- | ---------------------------------------- | ------------------------------------------ |
| POST          | `/orgs`                                  | any signed-in user (creator becomes admin) |
| GET           | `/orgs/:orgId`                           | member                                     |
| GET           | `/orgs/:orgId/members`                   | `members:read` (search, role filter)       |
| PATCH         | `/orgs/:orgId/members/:userId`           | `members:manage` (role, department)        |
| POST          | `/orgs/:orgId/members/:userId/offboard`  | `members:manage`                           |
| GET, POST     | `/orgs/:orgId/invitations`               | `invitations:manage`                       |
| DELETE        | `/orgs/:orgId/invitations/:invitationId` | `invitations:manage`                       |
| GET           | `/orgs/:orgId/departments`               | `departments:read`                         |
| POST          | `/orgs/:orgId/departments`               | `departments:manage`                       |
| PATCH, DELETE | `/orgs/:orgId/departments/:departmentId` | `departments:manage`                       |

## Resources and credentials

| Method | Path                                                   | Permission                                                                                                                                                   |
| ------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/orgs/:orgId/resources`                               | `resources:read` (search, category, status). Includes your own access and open request per resource.                                                         |
| POST   | `/orgs/:orgId/resources`                               | `resources:manage`                                                                                                                                           |
| PATCH  | `/orgs/:orgId/resources/:resourceId`                   | `resources:manage` (policy, archive)                                                                                                                         |
| GET    | `/orgs/:orgId/resources/:resourceId/credential`        | `resources:manage`. Masked version history only.                                                                                                             |
| PUT    | `/orgs/:orgId/resources/:resourceId/credential`        | `resources:manage`. Saves a new encrypted version.                                                                                                           |
| POST   | `/orgs/:orgId/resources/:resourceId/credential/verify` | `resources:manage`. Gateway and GitHub resources: asks the provider if the credential works.                                                                 |
| POST   | `/orgs/:orgId/resources/:resourceId/credential/reveal` | Vault resources only, for someone with active access (never an admin). Audited. 10 per minute per person. Never available for gateway or GitHub credentials. |

## Requests and access

| Method | Path                                            | Permission                                                                                       |
| ------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| POST   | `/orgs/:orgId/requests`                         | `requests:create`                                                                                |
| GET    | `/orgs/:orgId/requests/mine`                    | member                                                                                           |
| GET    | `/orgs/:orgId/requests/review`                  | `requests:review` (managers: their departments only)                                             |
| GET    | `/orgs/:orgId/requests/review/count`            | `requests:review`                                                                                |
| GET    | `/orgs/:orgId/requests/:requestId`              | requester, or a reviewer in scope                                                                |
| POST   | `/orgs/:orgId/requests/:requestId/cancel`       | requester                                                                                        |
| POST   | `/orgs/:orgId/requests/:requestId/reply`        | requester                                                                                        |
| POST   | `/orgs/:orgId/requests/:requestId/approve`      | `requests:review`. Can change level, duration and the daily request cap. Never your own request. |
| POST   | `/orgs/:orgId/requests/:requestId/reject`       | `requests:review`. A reason is required.                                                         |
| POST   | `/orgs/:orgId/requests/:requestId/request-info` | `requests:review`                                                                                |
| GET    | `/orgs/:orgId/grants/mine`                      | member                                                                                           |
| GET    | `/orgs/:orgId/grants`                           | `grants:manage` (status: `current`, `ending`, `active`, `expired`, `revoked`)                    |
| POST   | `/orgs/:orgId/grants/:grantId/revoke`           | `grants:manage`                                                                                  |
| POST   | `/orgs/:orgId/grants/:grantId/renewals`         | `requests:create`, on your own grant                                                             |

## API keys and usage

| Method | Path                                | Permission                                                |
| ------ | ----------------------------------- | --------------------------------------------------------- |
| POST   | `/orgs/:orgId/grants/:grantId/keys` | Your own active gateway grant. Returns the full key once. |
| GET    | `/orgs/:orgId/keys/mine`            | member. Hints only.                                       |
| POST   | `/orgs/:orgId/keys/:keyId/revoke`   | owner, or a reviewer in scope                             |
| GET    | `/orgs/:orgId/usage/mine`           | member (`?days=1..90`)                                    |
| GET    | `/orgs/:orgId/usage/team`           | `grants:manage`                                           |

## Notifications, audit and analytics

| Method | Path                                      | Permission                                                               |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------ |
| GET    | `/orgs/:orgId/notifications`              | yours only                                                               |
| GET    | `/orgs/:orgId/notifications/unread-count` | yours only                                                               |
| POST   | `/orgs/:orgId/notifications/read`         | yours only (`{ ids? }`)                                                  |
| GET    | `/orgs/:orgId/audit`                      | `audit:read` (search, action prefix such as `grant.`, actor, date range) |
| GET    | `/orgs/:orgId/analytics/overview`         | `analytics:read` (managers see their team)                               |

## API gateway (`/gateway/v1`)

Authenticated with a virtual key, not a session: `Authorization: Bearer kr_live_...`. There is no CORS and no CSRF here. Use any OpenAI-compatible client with this base URL.

| Method | Path                           | Notes                                   |
| ------ | ------------------------------ | --------------------------------------- |
| POST   | `/gateway/v1/chat/completions` | All providers. Supports `stream: true`. |
| POST   | `/gateway/v1/embeddings`       | OpenAI and OpenRouter resources only.   |
| GET    | `/gateway/v1/models`           | All providers.                          |

Any other route returns 404. Errors use the standard error shape. Notable ones: 401 unknown key, 403 revoked or expired access or a disallowed model, 429 over the per-minute or per-day limit (with `Retry-After`), 502 when the provider rejects the company credential or is down, 504 on timeout, 503 when the rate limiter is unavailable.
