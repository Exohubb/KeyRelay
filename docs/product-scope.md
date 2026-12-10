# Product scope

KeyRelay lets a company grant access to resources without sharing raw secrets. This document fixes the MVP so that the project can be finished and demonstrated within the assessment deadline.

## Problem

Teams share API keys and repository access through chat and email. There is no approval record, no expiry, no per-person usage tracking, and offboarding relies on someone remembering what a person had.

## Roles

Roles are assigned per organization membership, so one user can belong to several organizations with different roles.

| Role       | Can do                                                                                                                                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin`    | Runs the organization: members, departments, integrations, resources, vault, policies, offboarding, audit logs. Never requests, holds or views access.                                             |
| `manager`  | Review requests from members of the departments they manage, approve with modified duration/permission/limits, request more information, revoke grants they approved or that belong to their team. |
| `employee` | Browse the catalog, request access, track requests, retrieve approved access, request renewal, view own usage.                                                                                     |

Authorization is checked on the server for every request. Resource-level checks come on top of roles: a manager only acts on requests from their own departments.

## Access mechanisms

| Mechanism                             | What the employee receives                                                  | Revocation                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `direct` (GitHub)                     | A repository invitation to their linked GitHub account.                     | KeyRelay removes the collaborator or cancels the invitation, then confirms it through the GitHub API.           |
| `gateway` (Gemini, OpenAI-compatible) | A virtual API key (`kr_live_...`). The company key never leaves the server. | Key is disabled immediately in KeyRelay. Effective on the next request.                                         |
| `vault` (anything else)               | Controlled, audited retrieval of a stored credential.                       | Vault access ends. A credential already copied stays valid until it is rotated at the provider. The UI says so. |

## Verified provider capabilities

Only capabilities confirmed in official documentation are implemented. Each row says whether it was also tested against the real service.

| Provider   | Capability                                                                                                                                                                                                              | Source                                                                                               |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| GitHub     | Add, change and remove repository collaborators. Adding sends an invitation the user must accept. Permission levels apply only to organization-owned repositories. Limit of 50 invitations per repository per 24 hours. | GitHub REST docs, "Collaborators"                                                                    |
| Gemini     | Gateway forwarding to the OpenAI-compatible endpoint `https://generativelanguage.googleapis.com/v1beta/openai` with `Authorization: Bearer`. Routes: chat completions, list models.                                     | Google AI docs, **and tested against the live API** (connection check, chat, streaming, model list). |
| OpenAI     | Gateway forwarding to `https://api.openai.com/v1` with bearer auth. Routes: chat completions, embeddings, list models.                                                                                                  | OpenAI API reference. **Not tested live** (no key available).                                        |
| Groq       | Gateway forwarding to `https://api.groq.com/openai/v1`. Routes: chat completions, list models.                                                                                                                          | Groq docs. **Not tested live.**                                                                      |
| OpenRouter | Gateway forwarding to `https://openrouter.ai/api/v1`. Routes: chat completions, embeddings, list models.                                                                                                                | OpenRouter docs. **Not tested live.**                                                                |
| All others | Vault storage only.                                                                                                                                                                                                     | n/a                                                                                                  |

Provider API keys cannot be minted per employee through these APIs in the general case, which is why the gateway issues KeyRelay-owned virtual keys instead.

## MVP scope

In scope (must work end to end):

1. Authentication with password sign-up and sign-in, server-side sessions.
2. Organizations, memberships, invitations, departments, roles.
3. Resource catalog and per-resource access policies (maximum duration, allowed permission levels, approval required).
4. Access requests with approve, reject, modify and request-more-information.
5. Access grants with lifecycle states, expiry enforced at check time, renewal requests.
6. Encrypted credential vault with masked preview, versioning and audited reveal.
7. Virtual API keys and a gateway for Gemini and OpenAI-compatible providers, with rate limits, usage records and instant revocation.
8. GitHub repository access through collaborator invitations.
9. Background jobs for expiry, revocation and provisioning retries.
10. Employee offboarding that revokes all managed access and reports what could not be confirmed.
11. Notifications and searchable, append-only audit logs.
12. Organization dashboard and employee dashboard built from real data.

After the core is stable (only if time allows): Socket.IO push notifications, onboarding bundles, multi-level approvals, emergency access, cost analytics, GitHub login, extra providers.

Out of scope: billing, SSO/SAML, mobile apps, secret rotation inside providers, automatic provisioning for providers without a verified API.

## Access grant lifecycle

```
requested -> approved -> provisioning -> active -> expired
                              |            |
                              v            v
                           failed    revocation_pending -> revoked
                                           |
                                           v
                                        failed
```

- `active` for direct access means the provider confirmed the access, not that KeyRelay sent a request.
- `revoked` is only written after the provider confirms removal. Until then the state is `revocation_pending`.
- Expiry is checked on every authorization decision using `expiresAt`, so an expired grant is denied even if the worker has not run yet.

## Access request lifecycle

`pending` -> `approved` | `rejected` | `needs_info` | `cancelled`. `needs_info` returns to `pending` when the requester replies.

A partial unique index allows only one open request per user, resource and organization, which prevents duplicates from double clicks and concurrent calls.

## Approval rules (implemented)

- A request needs a reviewer other than its requester. Admins can review anyone's request, but cannot make requests themselves: they manage the platform and never hold access. Managers can review requests from members of departments they manage.
- Reviewers can approve with a different permission level or a shorter duration, within the resource policy. They can also reject (a reason is required) or ask a question, which returns the request to the requester until they reply.
- A request moves out of the open state with a single conditional update, so concurrent decisions cannot both succeed.
- One open request and one live grant are allowed per person and resource, enforced by partial unique indexes.
- A renewal extends the existing grant. The new end time is the later of the current end time and the approval time plus the approved duration, so approval never shortens access.
- A resource can be limited to specific departments. People outside them cannot see it or request it.

## Gateway behavior (implemented)

- Employees get a virtual key (`kr_live_...`) per grant. It works with any OpenAI-compatible client pointed at `/gateway/v1`.
- The key is checked on every request against the live grant, the person's membership and the resource. Revocation, expiry, offboarding and archiving take effect at once.
- Limits: requests per minute and per day per person and resource (Redis-backed, shared between instances). A reviewer can lower the daily cap when approving. The gateway refuses requests (503) if the limiter is unavailable instead of allowing unlimited use.
- Restrictions: fixed provider URLs, a route allowlist per provider, an optional model allowlist per resource, a 1 MB body limit, no redirects and a 2-minute upstream timeout.
- Gemini returns HTTP 400 (not 401) for an invalid key, found by testing the live API. The gateway treats this as "company credential rejected", flags the resource and shows a clear error.
- Usage records keep metadata only (route, model, status, duration, token counts). Prompts and responses are not stored.
