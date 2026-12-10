# KeyRelay

**Grant access, not secrets.**

KeyRelay is a multi-tenant access and credential management platform for startups and engineering teams. Employees request access to company resources. Managers approve it with a duration and limits. KeyRelay delivers it without passing raw credentials around in chat or email, ends it on schedule, and keeps an audit trail of everything.

Built as the technical assessment for the Software Developer Intern role at Frigga Cloud Labs. The stack is MongoDB, Express, React and Node.js, in TypeScript.

![Overview dashboard](docs/screenshots/02-overview-admin.png)

The public home page (`/`) explains how roles, permissions, delivery and the access lifecycle work, with small animated examples. It is built with React and CSS only, respects reduced-motion settings, and its permission table is tested against the server's real permission table.

![Landing page](docs/screenshots/14-landing-page.png)

## The problem

Teams share API keys and repository access through chat and email. There is no approval record, no expiry, no per-person usage, and offboarding depends on someone remembering what a person had.

## How access is delivered

KeyRelay does not pretend every tool can be managed the same way. Each resource uses the mechanism its provider genuinely supports:

| Mechanism                                          | What the employee gets                                                                                                                                             | When it ends                                                                                                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| **API gateway** (Gemini, OpenAI, Groq, OpenRouter) | Their own virtual key (`kr_live_...`). The company's real key never leaves the server. Requests are limited, metered per person and restricted to approved models. | The key stops working on the next request.                                                                         |
| **GitHub repository**                              | A collaborator invitation to their GitHub account.                                                                                                                 | KeyRelay removes them and only reports it done once GitHub confirms.                                               |
| **Credential vault**                               | Audited, time-limited viewing of a stored secret (for tools with no API for granting access).                                                                      | Viewing stops. A secret already copied stays valid until it is rotated at the provider, and the interface says so. |

## What you can do

**Admin:** runs the platform and never uses access (no requests, keys or viewing stored secrets). Create a workspace, invite people, set up departments and managers, add resources with an access policy (levels, maximum duration, approval, department limits), store credentials, review active access and usage, revoke instantly, offboard people, search the audit log.

**Manager:** review requests from the departments you manage. Approve (optionally with a shorter duration, lower level or lower daily limit), reject with a reason, or ask a question. Revoke access for your team. See your team's usage.

**Employee:** join by invitation, browse the catalog, request access with a reason and duration, answer reviewer questions, use approved access, renew it, and see your own usage.

## Features

- Sign-up and sign-in with server-side sessions, CSRF protection and rate limiting
- Multi-tenant workspaces with strict data isolation and role-based plus resource-level authorization
- Invitations, departments, role management and employee offboarding
- Resource catalog with per-resource policies and optional department restriction
- Request, approval, question and renewal workflow, with no self-approval
- Encrypted credential vault (AES-256-GCM) with versions, masked previews and audited reveal
- Virtual API keys and an OpenAI-compatible gateway with per-person limits, model allowlist, streaming and usage records
- GitHub integration with confirmed provisioning and revocation, retries and clear failure states
- Background worker for expiry, warnings and provider synchronization
- In-app notifications, searchable append-only audit log, and workspace analytics from real data
- Light and dark themes, responsive layouts, keyboard and screen-reader support

## Screenshots

All screenshots show seeded demo data (the "Northwind Labs" workspace). Nothing in the app is hardcoded.

|                                                                          |                                                          |
| ------------------------------------------------------------------------ | -------------------------------------------------------- |
| ![Resources](docs/screenshots/03-resources-admin.png)                    | ![Approvals](docs/screenshots/05-approvals-manager.png)  |
| Resource catalog                                                         | Manager's review queue                                   |
| ![Review](docs/screenshots/06-review-request.png)                        | ![My access](docs/screenshots/07-my-access-employee.png) |
| Reviewing a request                                                      | An employee's access and API key                         |
| ![GitHub waiting](docs/screenshots/08-github-waiting-for-acceptance.png) | ![Usage](docs/screenshots/09-usage.png)                  |
| GitHub access waits for acceptance                                       | Per-person gateway usage                                 |
| ![Audit](docs/screenshots/11-audit-log.png)                              | ![Dark](docs/screenshots/12-overview-dark.png)           |
| Audit log                                                                | Dark theme                                               |

More in [`docs/screenshots`](docs/screenshots), including the sign-in page and a mobile view.

## Technology

| Area     | Choice                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, React Hook Form, Zod, Radix UI, Recharts (usage page only, loaded on demand) |
| Backend  | Node.js 22, Express 5, TypeScript, Mongoose, Zod, Pino, argon2                                                                                         |
| Data     | MongoDB, Redis (rate limits)                                                                                                                           |
| Tests    | Vitest, Supertest, React Testing Library, Playwright, axe-core                                                                                         |
| Delivery | GitHub Actions, Docker (API, worker, web with nginx)                                                                                                   |

Not used, on purpose: BullMQ and Socket.IO. See [`docs/architecture.md`](docs/architecture.md) for why.

## Architecture

```
 Browser (React) -- session cookie --> Express API --> MongoDB
                                          |   \-----> Redis (rate limits)
 Your tools -- virtual key --> /gateway --+   \-----> Gemini and other providers
                                          |
 Worker (every 15 s) ---------------------+---------> GitHub
```

A modular monolith: one API with feature modules (routes, controllers, services, models, validation schemas), one web app with feature folders, and one worker process that shares the API code. Details, the data model, the access lifecycle and design decisions are in [`docs/architecture.md`](docs/architecture.md).

```
server/src/modules/   auth, organizations, members, departments, invitations, resources,
                      requests, grants, vault, gateway, usage, notifications, audit, analytics
server/src/providers/ Gemini and OpenAI-compatible description, GitHub client
server/src/worker/    Background worker
web/src/features/     One folder per screen area
e2e/                  Playwright journeys
docs/                 Architecture, API reference, security, testing, limitations
```

## Run it

### Prerequisites

Node.js 22 or newer, and Docker or Podman for MongoDB and Redis.

### Development

```bash
git clone https://github.com/Exohubb/KeyRelay.git
cd KeyRelay
npm install

docker compose up -d                    # MongoDB and Redis (podman compose works too)

cp .env.example server/.env
# Put a real key in ENCRYPTION_KEY:  openssl rand -base64 32

npm run dev:server                      # API on http://localhost:4000
npm run dev:worker                      # background worker (second terminal)
npm run dev:web                         # web app on http://localhost:5173 (third terminal)
```

Open http://localhost:5173, create an account and a workspace. There are no built-in demo accounts: the first person to sign up creates a workspace and becomes its admin, then invites others. Invitation links are shown to the admin once, because email delivery is not implemented. Copy the link and open it in a private window to join as a second person. Admins cannot request access, so use a manager or employee account to try the request flow.

### Full stack in containers

```bash
ENCRYPTION_KEY=$(openssl rand -base64 32) docker compose --profile full up -d --build
# open http://localhost:8080
```

This builds the production images and starts MongoDB, Redis, the API, the worker and the web app behind nginx. The encryption key is required and is never stored in the compose file.

### Environment variables

| Variable                                             | Purpose                                                                                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                        | MongoDB connection string                                                                                                         |
| `REDIS_URL`                                          | Redis for shared rate limits. If unset, limits are kept in memory (one process only)                                              |
| `ENCRYPTION_KEY`                                     | 32 random bytes, base64. Encrypts stored credentials. Keep it outside the database. Losing it makes stored credentials unreadable |
| `WEB_ORIGIN`                                         | Address of the web app (used for CORS)                                                                                            |
| `PUBLIC_API_URL`                                     | Public address of the API, shown to employees as the gateway address                                                              |
| `PORT`, `LOG_LEVEL`, `SESSION_TTL_HOURS`, `NODE_ENV` | Optional                                                                                                                          |

Provider keys (Gemini, GitHub tokens) are not environment variables. An admin stores them in the app, where they are encrypted.

### Using the gateway

After a request is approved, the employee creates a key under **My access**, then points any OpenAI-compatible client at the gateway:

```bash
curl http://localhost:4000/gateway/v1/chat/completions \
  -H "Authorization: Bearer kr_live_..." \
  -H "Content-Type: application/json" \
  -d '{"model": "gemini-flash-latest", "messages": [{"role": "user", "content": "Hello"}]}'
```

## Tests and checks

```bash
npm run check          # lint, format, types, unit and integration tests
npm run test:e2e       # Playwright journeys (needs MongoDB; run `npx playwright install chromium` once)
```

221 server tests and 28 web tests, plus 2 end-to-end journeys, all running in CI. The tests that matter most for security were checked by removing each protection and confirming a test fails. Full details, including what was verified against real services and what was not, are in [`docs/testing.md`](docs/testing.md).

## Security

Credentials are encrypted at rest and bound to their record. The company's provider key is never returned to anyone. Virtual keys are stored only as hashes. Expiry and revocation are checked on every request, not left to a background job. Organizations cannot see each other's data. Every sensitive action is written to an append-only audit log. See [`docs/security.md`](docs/security.md) for the controls, the evidence, and what is not covered.

## Honest limits

What was and was not tested against the real services:

- **Gemini and Redis:** tested live (credential check, chat, streaming, rate limiting, revocation).
- **GitHub:** tested against a faithful fake only. The adapter follows GitHub's documented endpoints, but it has not been run against the real GitHub API.
- **OpenAI, Groq, OpenRouter:** share the Gemini code path and are documented as OpenAI-compatible, but were not tested live.

Other known limits: no email delivery (invitation links are shared by hand), no password reset or email verification, in-app notifications only, one master encryption key with no rotation tool yet, and no load testing. The full list is in [`docs/known-limitations.md`](docs/known-limitations.md).

## Documentation

| Document                                                     | Contents                                                 |
| ------------------------------------------------------------ | -------------------------------------------------------- |
| [Product scope](docs/product-scope.md)                       | Roles, mechanisms, verified provider capabilities, rules |
| [Architecture](docs/architecture.md)                         | Design, data model, lifecycle, worker                    |
| [API reference](docs/api-reference.md)                       | Every endpoint and its permission                        |
| [Security](docs/security.md)                                 | Controls and their evidence                              |
| [Testing](docs/testing.md)                                   | What is tested, and how it was checked                   |
| [Known limitations](docs/known-limitations.md)               | What it does not do                                      |
| [Code0 development log](docs/code0-development-log.md)       | AI-assisted development activities                       |
| [Implementation checklist](docs/implementation-checklist.md) | Progress by phase                                        |

## AI development with Code0

See [`docs/code0-development-log.md`](docs/code0-development-log.md). Code0 activities are recorded there only after they were actually performed, with what was accepted, changed or rejected, and what was independently verified.
