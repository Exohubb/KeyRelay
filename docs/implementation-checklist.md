# Implementation checklist

Status: `[ ]` pending, `[~]` in progress, `[x]` done and verified, `[!]` blocked.

## Phase 1: Foundation

- [x] Repository, remote and branch verified
- [x] Product scope and architecture documents
- [x] Server scaffold (TypeScript, Express, env validation, logger, error handling)
- [x] Web scaffold (Vite, React, Tailwind, design tokens; router arrives with the first pages)
- [x] ESLint, Prettier, `.env.example`
- [x] CI workflow (lint, typecheck, test, build)

## Phase 2: Identity and tenancy

- [x] Sign-up, sign-in, sessions, CSRF
- [x] Organizations and memberships
- [x] Invitations
- [x] Departments and managers
- [x] RBAC middleware and tenant isolation tests

## Phase 3: Catalog and requests

- [x] Resources and policies
- [x] Access requests, approvals, needs-info
- [x] Grants with expiry checks
- [x] Renewal requests

## Phase 4: Vault and gateway

- [x] Encryption helpers and tests
- [x] Vault with versions and audited reveal
- [x] Virtual keys
- [x] Gateway with rate limiting and usage records

## Phase 5: Integrations

- [x] Provider descriptions with capabilities (gateway providers)
- [x] GitHub adapter (**tested against a faithful fake only, not the real GitHub API**)
- [x] Gemini and OpenAI-compatible adapters (Gemini verified live; OpenAI, Groq and OpenRouter documented but not tested live)

## Phase 6: Lifecycle

- [x] Worker: expiry, warnings, GitHub provisioning, revocation and retries with backoff
- [x] Offboarding
- [x] Audit log search
- [x] Notifications (in-app, polling; no email or real-time push)

## Phase 7: Product surface

- [x] Workspace analytics for admins and managers, built from real data
- [x] Personal overview with "needs attention" items
- [x] Search, filters, pagination and empty, loading and error states

## Phase 8: Quality

- [x] Integration tests for core workflows
- [x] Playwright journeys (access and gateway, GitHub and offboarding)
- [x] Security review: adversarial tests, dependency audit, secret scan of git history
- [x] Accessibility scan (axe, both themes, main pages) and responsive checks (390px)

## Phase 9: Submission

- [x] README, API reference, architecture, security, testing and limitations documents
- [ ] Code0 development log: **plan written, activities not yet performed or recorded** (cannot be done by the coding agent)
- [x] Screenshots (14, from seeded demo data)
- [x] Docker images and a full-stack compose profile (built and smoke tested locally)
- [x] Public deployment: one EC2 instance, Docker Compose behind Caddy with automatic HTTPS (see the README). No automated backups, and the address is not a fixed Elastic IP

## Landing page

- [x] Public home page at `/` explaining delivery methods, roles, lifecycle, organization and security (React and CSS only, loaded on demand)
- [x] Signed-in redirect moved to `/home`; unknown addresses go to `/`
- [x] Permission table on the page tested against the server's permission table
- [x] Reduced-motion support, axe scan (both themes, 1440px and 390px), keyboard-operable tabs and role picker
