<div align="center">

<img src="web/public/favicon.svg" alt="KeyRelay logo" width="72" height="72" />

# KeyRelay

**Grant access, not secrets.**

Time-limited, approved and audited access to company keys and repositories, without ever pasting a secret into chat.

[![CI](https://github.com/Exohubb/KeyRelay/actions/workflows/ci.yml/badge.svg)](https://github.com/Exohubb/KeyRelay/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js_22-339933?logo=nodedotjs&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)

[How it works](#how-it-works) · [Roles](#roles-and-permissions) · [Screenshots](#product-tour) · [Architecture](#architecture) · [Quick start](#quick-start) · [Docs](#documentation)

<br />

<img src="docs/screenshots/14-landing-page.png" alt="KeyRelay home page" width="860" />

</div>

<br />

KeyRelay is a multi-tenant access and credential management platform for engineering teams. People ask for access, a manager decides, and KeyRelay delivers exactly that access for exactly that long, then takes it away and keeps a record. Built as the technical assessment for the Software Developer Intern role at Frigga Cloud Labs (MERN stack, TypeScript).

| Without KeyRelay                                         | With KeyRelay                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------ |
| Keys and repo access are passed around in chat and email | The real key never leaves the server. People get their own revocable key |
| No record of who approved what                           | Every request, decision and use is in an append-only audit log           |
| Access lasts until someone remembers to remove it        | Every grant has an end date, enforced on each request                    |
| Leaving the company means hunting for what a person had  | One click offboards a person and ends everything they held               |

## How it works

```mermaid
sequenceDiagram
    autonumber
    actor E as Employee
    actor M as Manager
    participant K as KeyRelay
    participant P as Provider (Gemini or GitHub)

    E->>K: Request access (resource, level, duration, reason)
    K->>M: Notify the department manager
    M->>K: Approve, optionally with less time, a lower level or a lower daily limit
    K-->>E: Access granted
    alt API gateway
        E->>K: Call the gateway with their own kr_live_ key
        K->>P: Forward using the company key (never shown to anyone)
    else GitHub repository
        K->>P: Invite the person as a collaborator
        P-->>K: Person accepts, so access becomes active
    end
    Note over K,P: Time runs out, or an admin or manager revokes
    K->>K: Gateway key stops on the very next request
    K->>P: GitHub removal is confirmed before it is reported as done
```

### Three ways to deliver access

KeyRelay uses what each tool genuinely supports instead of pretending they are all the same.

|                     | API gateway                                                                                                                                 | GitHub repository                                                      | Credential vault                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **For**             | Gemini, OpenAI, Groq, OpenRouter                                                                                                            | One repository per resource                                            | Tools with no way to grant access                                                                     |
| **The person gets** | Their own `kr_live_…` key for any OpenAI-compatible client, with per-minute and daily limits, optional model allowlist and per-person usage | A collaborator invitation to their own GitHub account (read or write)  | Time-limited viewing of a stored secret, hidden again after 30 seconds, every view logged             |
| **How it ends**     | The key stops on the next request                                                                                                           | KeyRelay removes them and says "removing access" until GitHub confirms | Viewing stops. A secret already copied stays valid until rotated at the provider, and the app says so |

## Roles and permissions

Roles belong to a person inside a workspace, so one person can be an admin in one and an employee in another. Every route asks for a named permission, and the table below is checked by a test against the server's real permission table.

| Capability                                   |    Admin    |      Manager       | Employee |
| -------------------------------------------- | :---------: | :----------------: | :------: |
| Browse the resource catalog                  |     ✅      |         ✅         |    ✅    |
| Request, renew and use access                |      —      |         ✅         |    ✅    |
| Approve, ask about or reject requests        |   ✅ all    | ✅ own departments |    —     |
| See and revoke active access                 |   ✅ all    |    ✅ own team     |    —     |
| See usage and analytics                      | ✅ everyone |    ✅ own team     | own only |
| Invite people, change roles, offboard        |     ✅      |         —          |    —     |
| Create departments, assign managers          |     ✅      |         —          |    —     |
| Add resources, set policy, store credentials |     ✅      |         —          |    —     |
| Search the audit log                         |     ✅      |         —          |    —     |
| View a stored secret they were granted       |      —      |         ✅         |    ✅    |

> **Admins manage the platform and never use access.** They cannot request or renew access, hold a gateway key or view a stored secret, so the people who store the company's credentials cannot use them. The gateway also refuses any key owned by an admin, and a person who still holds access cannot be promoted to admin.

Other rules that apply to everyone: nobody approves their own request, managers only see the departments they manage, and another workspace's data answers `404`, not `403`, so ids cannot be probed.

### Access lifecycle

```mermaid
stateDiagram-v2
    [*] --> approved
    approved --> active: Gateway or vault, immediately
    approved --> provisioning: GitHub, invitation sent
    provisioning --> active: Person accepts the invitation
    provisioning --> failed: Gives up after 6 attempts
    active --> expired: Time runs out
    active --> revoked: Admin or manager revokes
    active --> revocation_pending: GitHub, removal started
    revocation_pending --> revoked: GitHub confirms removal
    revocation_pending --> expired: GitHub confirms removal after time ran out
    expired --> [*]
    revoked --> [*]
    failed --> [*]
```

GitHub access only counts as active after the person accepts, and only counts as removed after GitHub confirms it. Until then the grant says exactly what is happening.

### What the gateway checks on every request

Nothing is left to a background job, so revocation and expiry take effect on the next call.

```mermaid
flowchart LR
    S(["kr_live_ key"]) --> C1["1. Key<br/>known, not revoked<br/><i>else 401 or 403</i>"]
    C1 --> C2["2. Owner<br/>active member, not an admin<br/><i>else 403</i>"]
    C2 --> C3["3. Access<br/>grant active, not expired,<br/>resource active<br/><i>else 403</i>"]
    C3 --> C4["4. Route<br/>on the allowlist<br/><i>else 404</i>"]
    C4 --> C5["5. Limits<br/>per minute and per day<br/><i>else 429, or 503<br/>if the limiter is down</i>"]
    C5 --> C6["6. Model<br/>allowed for this resource<br/><i>else 403</i>"]
    C6 --> F(["Decrypt the company key<br/>for this one call, forward,<br/>record usage metadata only"])
```

## Product tour

The screenshots show a seeded demo workspace ("Northwind Labs") built through the real API. The AI answers in the demo come from a stand-in provider.

### Admin: set up the workspace and oversee it

|                                                                          |                                                                                                                 |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| ![Overview](docs/screenshots/02-overview-admin.png)                      | ![Resources](docs/screenshots/03-resources-admin.png)                                                           |
| **Overview.** What needs attention, workspace numbers and setup progress | **Resources.** Catalog with delivery method and policy. Admins store credentials but never request or view them |

### Manager: decide for the team

|                                                           |                                                                        |
| --------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![Approvals](docs/screenshots/05-approvals-manager.png)   | ![Review](docs/screenshots/06-review-request.png)                      |
| **Approvals.** Only requests from departments they manage | **Review.** Approve with less, ask a question, or reject with a reason |

### Employee: ask, then get on with work

|                                                                                      |                                                                            |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| ![My access](docs/screenshots/07-my-access-employee.png)                             | ![API key](docs/screenshots/16-api-key-dialog.png)                         |
| **My access.** Live access, a GitHub invitation waiting to be accepted, and requests | **Their own key.** Shown once, with copy buttons and ready-to-run commands |

<details>
<summary><b>More screens</b> (active access, audit log, people, usage, resource form, dark theme, mobile)</summary>

<br />

|                                                              |                                                      |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| ![Active access](docs/screenshots/10-active-access.png)      | ![Audit log](docs/screenshots/11-audit-log.png)      |
| Active access, with instant revoke                           | Append-only audit log, searchable                    |
| ![People](docs/screenshots/15-people.png)                    | ![Usage](docs/screenshots/09-usage.png)              |
| People, roles and departments                                | Gateway usage per person                             |
| ![Add resource](docs/screenshots/04-add-resource-github.png) | ![Dark theme](docs/screenshots/12-overview-dark.png) |
| Connecting a GitHub repository                               | Dark theme                                           |

<img src="docs/screenshots/13-mobile-my-access.png" alt="Mobile view" width="260" />

</details>

## Architecture

A modular monolith: one API with feature modules, one web app with feature folders, and one worker process that shares the API code.

```mermaid
flowchart LR
    B["Browser<br/>React app"] -- "session cookie + CSRF" --> API
    T["Your tools and SDKs"] -- "kr_live_ key to /gateway" --> API

    subgraph KeyRelay
        API["Express API<br/>feature modules"]
        W["Worker<br/>every 15 s"]
    end

    API --- DB[("MongoDB")]
    W --- DB
    API -- "rate limits" --> R[("Redis")]
    API -- "company key, one call at a time" --> AI["Gemini and other<br/>OpenAI-compatible providers"]
    W -- "invite, check, remove" --> GH["GitHub"]
```

The worker finds due work with plain MongoDB queries and claims each step with a short lease, so two workers never handle the same grant and a crashed worker's lease simply expires. A queue (BullMQ) and WebSockets (Socket.IO) were considered and left out on purpose. The reasons are in [`docs/architecture.md`](docs/architecture.md).

<details>
<summary><b>Data model</b></summary>

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : "belongs through"
    ORGANIZATION ||--o{ DEPARTMENT : has
    DEPARTMENT ||--o{ MEMBERSHIP : groups
    ORGANIZATION ||--o{ RESOURCE : offers
    RESOURCE ||--o{ CREDENTIAL : "has encrypted versions"
    USER ||--o{ ACCESS_REQUEST : makes
    RESOURCE ||--o{ ACCESS_REQUEST : "is asked for"
    USER ||--o{ ACCESS_GRANT : holds
    RESOURCE ||--o{ ACCESS_GRANT : grants
    ACCESS_GRANT ||--o{ VIRTUAL_KEY : issues
    VIRTUAL_KEY ||--o{ USAGE_RECORD : "is metered by"
    ORGANIZATION ||--o{ AUDIT_LOG : records
```

Every document carries its organization id, and every query is scoped by it.

</details>

```text
server/src/modules/   auth, organizations, members, departments, invitations, resources, requests,
                      grants, vault, gateway, usage, notifications, audit, analytics
server/src/providers/ Gemini and OpenAI-compatible descriptions, GitHub client
server/src/worker/    Background worker
web/src/features/     One folder per screen area, plus the public landing page
e2e/                  Playwright journeys
```

| Area     | Choice                                                                                                                                                      |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, React Hook Form, Zod, Radix UI. Recharts only on the Usage page, loaded on demand |
| Backend  | Node.js 22, Express 5, TypeScript, Mongoose, Zod, Pino, argon2                                                                                              |
| Data     | MongoDB, Redis (rate limits)                                                                                                                                |
| Quality  | Vitest, Supertest, React Testing Library, Playwright, axe-core, GitHub Actions                                                                              |
| Delivery | Docker images for the API, worker and web (nginx), plus a compose profile                                                                                   |

## Security at a glance

| Control               | How it works                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Credentials at rest   | AES-256-GCM, each value with its own IV and bound to its organization, resource and version, so a copied ciphertext will not decrypt elsewhere |
| Company provider key  | Decrypted only inside the gateway for one upstream call. Never returned by any endpoint, and scrubbed from provider responses                  |
| Virtual keys          | Shown once, stored only as SHA-256 hashes                                                                                                      |
| Sessions              | Server-side sessions in an HttpOnly cookie with CSRF tokens. Passwords hashed with argon2. Sign-in is rate limited                             |
| Tenant isolation      | Every query is scoped by organization. Out-of-scope ids answer `404`                                                                           |
| Expiry and revocation | Checked on every request, not left to a job                                                                                                    |
| Abuse limits          | Per-minute and daily limits per person. If the limiter is down, the gateway stops instead of running unlimited                                 |
| Audit                 | Append-only log of sensitive actions, including actions the system takes by itself                                                             |

The important protections were checked by removing each one and confirming a test fails. Details, evidence and gaps are in [`docs/security.md`](docs/security.md).

## Quality

```mermaid
pie showData title Automated checks (281, all run in CI)
    "Server unit and integration" : 227
    "Web component and unit" : 50
    "End-to-end, real browser" : 4
```

The end-to-end journeys drive the real UI with an admin, a manager and an employee. Pages were also scanned with axe (both themes, desktop and 390 px) and checked for horizontal overflow.

| Integration                                                | Status                                                                                                                |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Gemini through the gateway (chat, streaming, rejected key) | Verified live                                                                                                         |
| Redis rate limiting                                        | Verified live                                                                                                         |
| GitHub invitations and removal                             | Tested against a faithful fake that follows GitHub's documented behavior. **Not yet run against the real GitHub API** |
| OpenAI, Groq, OpenRouter                                   | Share the Gemini code path. Not tested live                                                                           |

## Quick start

**Needs** Node.js 22+, and Docker or Podman for MongoDB and Redis.

```bash
git clone https://github.com/Exohubb/KeyRelay.git
cd KeyRelay
npm install
docker compose up -d                 # MongoDB and Redis (podman compose works too)
cp .env.example server/.env          # then set ENCRYPTION_KEY: openssl rand -base64 32
npm run dev:server                   # API on http://localhost:4000
npm run dev:worker                   # background worker (second terminal)
npm run dev:web                      # web app on http://localhost:5173 (third terminal)
```

Open <http://localhost:5173>, create an account and a workspace. The first person to sign up becomes the admin and invites the others. There are no built-in demo accounts and no email delivery, so copy the invitation link (shown once) into a private window to join as a second person. Admins cannot request access, so use a manager or employee account to try the request flow.

<details>
<summary><b>Run everything in containers</b></summary>

```bash
ENCRYPTION_KEY=$(openssl rand -base64 32) docker compose --profile full up -d --build
# open http://localhost:8080
```

Builds the production images and starts MongoDB, Redis, the API, the worker and the web app behind nginx. The encryption key is required and is never stored in the compose file.

</details>

<details>
<summary><b>Environment variables</b></summary>

| Variable                                             | Purpose                                                                                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                        | MongoDB connection string                                                                                                         |
| `REDIS_URL`                                          | Redis for shared rate limits. If unset, limits live in memory (one process only)                                                  |
| `ENCRYPTION_KEY`                                     | 32 random bytes, base64. Encrypts stored credentials. Keep it outside the database: losing it makes stored credentials unreadable |
| `WEB_ORIGIN`                                         | Address of the web app (CORS)                                                                                                     |
| `PUBLIC_API_URL`                                     | Public address of the API, shown to employees as the gateway address                                                              |
| `PORT`, `LOG_LEVEL`, `SESSION_TTL_HOURS`, `NODE_ENV` | Optional                                                                                                                          |

Provider keys (Gemini, GitHub tokens) are not environment variables. An admin stores them in the app, where they are encrypted.

</details>

<details>
<summary><b>Deploy to a server with HTTPS</b></summary>

On any Linux host with Docker, with ports 80 and 443 open and a name pointing at it (a free `<ip-with-dashes>.sslip.io` name works too). HTTPS is required: in production the session cookie is `Secure`, so sign-in does not work over plain HTTP.

```bash
git clone https://github.com/Exohubb/KeyRelay.git && cd KeyRelay
printf "DOMAIN=keyrelay.example.com\nENCRYPTION_KEY=%s\n" "$(openssl rand -base64 32)" > .env && chmod 600 .env
docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile full up -d --build
```

[Caddy](deploy/Caddyfile) gets and renews the certificate itself and is the only proxy in front of the API, which the rate limits depend on. MongoDB and Redis are not exposed. Back up the `mongo-data` volume and keep `ENCRYPTION_KEY` somewhere safe: without it, stored credentials cannot be decrypted.

</details>

### Try the gateway

After a request is approved, the employee creates a key under **My access**. First list the models the company key can use, then send a message:

```bash
curl http://localhost:4000/gateway/v1/models \
  -H "Authorization: Bearer kr_live_..."

curl http://localhost:4000/gateway/v1/chat/completions \
  -H "Authorization: Bearer kr_live_..." \
  -H "Content-Type: application/json" \
  -d '{"model": "MODEL_NAME", "messages": [{"role": "user", "content": "Hello"}]}'
```

### Checks

```bash
npm run check          # lint, format, types, unit and integration tests
npm run test:e2e       # Playwright journeys (needs MongoDB; run `npx playwright install chromium` once)
```

## Documentation

| Document                                                     | What it covers                                                 |
| ------------------------------------------------------------ | -------------------------------------------------------------- |
| [Product scope](docs/product-scope.md)                       | Roles, delivery methods, verified provider capabilities, rules |
| [Architecture](docs/architecture.md)                         | Design decisions, data model, lifecycle, worker                |
| [API reference](docs/api-reference.md)                       | Every endpoint and the permission it needs                     |
| [Security](docs/security.md)                                 | Controls, evidence and what is not covered                     |
| [Testing](docs/testing.md)                                   | What is tested and how it was checked                          |
| [Known limitations](docs/known-limitations.md)               | What it does not do                                            |
| [Code0 development log](docs/code0-development-log.md)       | The Code0 review, with what was right and wrong                |
| [Implementation checklist](docs/implementation-checklist.md) | Progress by phase                                              |

## AI-assisted development

**Code0 (VS Code extension).** I used Code0 for one documented activity: an authorization review of the API. I asked it to list every route without a `requirePermission` call and explain what protects each one, then asked a follow-up for individual routes, because several files mix protected and unprotected routes. It found the relevant files quickly and gave a useful first map, but I compared every claim with the source and found **seven mistakes**. For example, it said the public `/health` route needs a tenant, that a manager can cancel another person's request (it is requester only), and it missed several routes. The review changed no code and confirmed that the access rules match [`docs/api-reference.md`](docs/api-reference.md). The full record, with the right and wrong claims side by side, is in [`docs/code0-development-log.md`](docs/code0-development-log.md). I started using Code0 late, so only this one activity is documented, and I chose not to pad the list with work that did not happen.

**Other AI tools.** Most of the application, tests, documentation and deployment were built with a separate AI coding assistant, Kiro. I reviewed and tested that work, and I can explain the design.

## Known limits

No email delivery (invitation links are shared by hand), no password reset or email verification, in-app notifications only, one master encryption key with no rotation tool yet, GitHub unverified against the real API, and no load testing. The full list is in [`docs/known-limitations.md`](docs/known-limitations.md).
