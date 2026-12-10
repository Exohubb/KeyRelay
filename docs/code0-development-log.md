# Code0 development log

This log records what was actually done with the Code0 VS Code extension, and nothing else.

**Scope, stated plainly:** one activity was completed with Code0 (an authorization review of the API, two prompts in one session). The assessment asks for three to five. I started using Code0 late in the project and chose to document one real activity in full instead of writing up activities that did not happen.

**Other AI tools:** most of this project (the application, tests, documentation and deployment) was built with a separate AI coding assistant, Kiro. Code0 was not used for that work. Kiro also checked Code0's answers against the source code for this log.

Setup used: Code0 chat inside VS Code, agent "Code-Zero", provider OpenRouter with the free "Auto" model, in "asks first" mode (it asks before changing any file). It made no changes to the repository.

---

## Activity 1: Review which API routes have no permission check

**Objective:** find every route that does not call `requirePermission` and understand what protects it instead. This matters because the API's access rules are the most security-sensitive part of the project, and `docs/api-reference.md` claims a permission for every route.

**Prompt 1:**

> List every route in server/src/modules/\*\*/\*.routes.ts that has no requirePermission call, and explain how access is controlled for each one.

Code0 searched the route files, read 18 files including `tenant.ts` and `requireAuth.ts` (23 tool calls, about 1 min 40 s, about 118k tokens) and answered **per file**: `health`, `gateway`, `auth`, `organizations` and `notifications`.

**Prompt 2 (follow-up, because several files mix protected and unprotected routes):**

> You listed whole files, but several files mix protected and unprotected routes. List the individual routes that have no requirePermission, for example the /mine routes, GET /requests/:requestId and POST /keys/:keyId/revoke, and explain what restricts each one to the right person.

Code0 then read `virtualKeys.service.ts` and `requests.service.ts` and returned a list of 15 individual routes, each with a restriction and an explanation.

### How Code0 helped

It found the relevant files quickly and gave a first map of the routes that rely on something other than a named permission (rate limiting, a virtual key, session only, ownership). The follow-up showed that the way a question is framed matters: the first answer was correct at file level but not useful at route level.

### Where Code0 was right

- The five files from prompt 1 really are the only files with no `requirePermission` call.
- `/gateway` is protected inside the handler by the virtual key (`authenticateVirtualKey`), not by a permission.
- `POST /logout` and `GET /me` need a session. `POST /signup` and `POST /login` are public and rate limited.
- `POST /orgs` needs a login only. `GET /orgs/:orgId` needs an active membership (`requireTenant`).
- `GET /keys/mine` and `GET /requests/mine` return only the signed-in user's records.
- `GET /requests/:requestId` is limited to the requester or a manager whose team includes the requester.
- `POST /invitations/:token/accept` needs a login and the invitation must be valid.

### Where Code0 was wrong or imprecise

| Code0 said                                                                     | What the code does                                                                                                         | Source                                         |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Prompt 2: `GET /health` "requires an active tenant"                            | Public. It is mounted directly at `/api/v1/health` with no authentication. Code0's own first answer had said it was public | `server/src/app.ts` line 61                    |
| `POST /requests/:requestId/cancel` is allowed for "the requester or a manager" | Requester only. The update filters on `requesterId: actor.userId`                                                          | `cancelRequest` in `requests.service.ts`       |
| `GET /invitations/:token` checks the user's "relationship" to the invitation   | No login at all. Anyone holding the secret token can preview it. The token is the protection                               | `invitations.routes.ts` lines 26 to 31         |
| `POST /keys/:keyId/revoke` is for "the owner or a manager"                     | Also admins. The employee and manager checks are skipped for admins, so they can revoke any key in the workspace           | `revokeVirtualKey` in `virtualKeys.service.ts` |
| Prompt 1: signup and login are "protected by authentication"                   | They are how a person authenticates. They are public and protected by a rate limiter                                       | `auth.routes.ts`                               |
| Prompt 1: `notifications` is controlled "by tenant isolation"                  | Only half of it. Each query is also filtered by the signed-in user's id, so people see only their own                      | `notifications.routes.ts`                      |
| `GET /requests/:requestId` allows the requester or a manager                   | Also admins, who can read any request in the workspace (minor omission)                                                    | `getRequestDetail` in `requests.service.ts`    |

### What Code0 missed

Routes with no named permission that it did not list:

- `GET /grants/mine` and `GET /usage/mine`: both limited to the signed-in user's own records.
- `GET /notifications`, `GET /notifications/unread-count` and `POST /notifications/read`: each uses the signed-in user's id.
- `POST /requests/:requestId/reply`: only the requester can reply, and only while the request is waiting for more information (`replyToRequest`).

### How the answers were checked

Each claim in the tables above was compared with the source files named in the Source column, plus `docs/api-reference.md`. The comparison was done by reading the code with the help of Kiro. I did not run any code for this activity, since it was a read-only review.

### Outcome

No code change. The review confirmed that the access rules in the code match `docs/api-reference.md`: every route without a named permission is protected by something else (a session, an active membership, ownership, the secret token, a virtual key or a rate limit). It also produced seven corrections to Code0's answers, listed above.

---

## What I learned

- Code0 is useful for finding where to look. It located the route files and the service functions quickly, which would take longer by hand.
- Its explanations sounded confident even when wrong. Several errors were small but real, for example claiming a public route needs a tenant, or that a manager can cancel someone else's request. For an authorization review, those are exactly the details that matter.
- Its second, more detailed answer was not more accurate than the first in every place, and it contradicted the first about `/health`. A longer answer is not a verified one.
- Every claim from an AI tool about access control needs to be checked against the code, and the tests are the best evidence (`server/tests/tenancy.test.ts` and `security.test.ts` cover these rules).

## Not done

Four other activities were considered (reviewing the approval race condition, tests for the encryption helpers, debugging a deliberately broken lifecycle rule, and refactoring the gateway handler). They were **not** done with Code0, so they are not recorded here.
