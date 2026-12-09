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

- [x] Adapter interface (gateway providers; the GitHub adapter is Phase 5)
- [ ] GitHub adapter (verified with a dev account)
- [x] Gemini and OpenAI-compatible adapters (Gemini verified live; OpenAI, Groq and OpenRouter documented but not tested live)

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
