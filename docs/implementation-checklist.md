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

- [ ] Resources and policies
- [ ] Access requests, approvals, needs-info
- [ ] Grants with expiry checks
- [ ] Renewal requests

## Phase 4: Vault and gateway

- [ ] Encryption helpers and tests
- [ ] Vault with versions and audited reveal
- [ ] Virtual keys
- [ ] Gateway with rate limiting and usage records

## Phase 5: Integrations

- [ ] Adapter interface
- [ ] GitHub adapter (verified with a dev account)
- [ ] Gemini and OpenAI-compatible adapters (verified with dev keys)

## Phase 6: Lifecycle

- [ ] Worker: expiry, revocation, retries
- [ ] Offboarding
- [ ] Audit log search
- [ ] Notifications

## Phase 7: Product surface

- [ ] Organization dashboard
- [ ] Employee dashboard
- [ ] Search, filters, empty/loading/error states

## Phase 8: Quality

- [ ] Integration tests for core workflows
- [ ] Playwright critical path
- [ ] Security review
- [ ] Responsive and accessibility pass

## Phase 9: Submission

- [ ] README, docs, known limitations
- [ ] Code0 development log (user-performed activities)
- [ ] Screenshots or demo
- [ ] Deployment
