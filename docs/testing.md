# Testing

## What runs and where

| Layer                    | Tool                                      | Count      | Command                |
| ------------------------ | ----------------------------------------- | ---------- | ---------------------- |
| API and database         | Vitest, Supertest, real MongoDB and Redis | 221        | `npm test -w server`   |
| Web components and forms | Vitest, React Testing Library             | 28         | `npm test -w web`      |
| End to end, real browser | Playwright                                | 2 journeys | `npm run test:e2e`     |
| Static checks            | ESLint, Prettier, TypeScript              |            | `npm run check`        |
| Dependencies             | `npm audit`                               |            | `npm audit --omit=dev` |

CI (GitHub Actions) runs all of these on every push, with MongoDB and Redis as services and a real headless Chromium for the end-to-end job.

The numbers above were taken from the last full run. Re-run the commands for current figures.

## Running locally

```bash
docker compose up -d                 # MongoDB and Redis (podman compose works too)
npm install
npm test                             # server and web unit and integration tests
npx playwright install chromium      # once
npm run test:e2e                     # starts its own API and web servers
```

Each test worker uses its own database, so files run in parallel without interfering. The tests need no provider keys.

## How outside services are tested

- **GitHub:** `server/tests/helpers/fakeGithub.ts` is a stateful fake of the endpoints we call. It models invitations that must be accepted, collaborators, and injected failures (503, 404, 422, unreachable, and "says removed but is still listed"). The worker tests drive real sequences against it.
- **Gemini and other gateway providers:** `server/tests/helpers/gatewayFixture.ts` provides a mock upstream that records every call, so tests check the exact URL, headers and body KeyRelay sent.
- **Real services:** these mocks follow documented behavior, but a mock can be wrong. See "Verified against real services" below for what was checked live.

## What the tests cover

Authentication and sessions, CSRF, tenant isolation, role and resource-level authorization, invitations (including concurrent accepts), departments, resource policies, request and approval rules (including self-approval and concurrent decisions), grant expiry at check time, renewals, revocation idempotency, credential encryption and controlled retrieval, virtual key authorization, gateway limits and restrictions, provider failures, streaming, GitHub provisioning and confirmed revocation with retries, the background worker, offboarding, notifications, audit search, analytics scope, and adversarial inputs (operator injection, mass assignment, forged cookies and CSRF tokens, error leaks, oversized input).

## Checking that tests can fail

Passing tests only matter if they fail when the code is wrong. For the security-critical rules, each protection was removed one at a time (mutation checks) and the suite had to fail. More than 40 such changes were tried across the project (self-approval, manager scope, atomic claims, expiry at check time, revoke scope, key rotation, response redaction, AAD binding, fail-closed limiter, GitHub confirmation, offboarding lockout and others).

Several survived at first and showed real gaps, which were closed with new tests: an upstream URL built from the client's path, GitHub revocation not re-checking GitHub, a pending invitation being re-sent, and self-offboarding hidden behind the last-admin rule. A few survive by design because another check covers the same rule (for example a redundant grant check beside two key and expiry checks), which was confirmed by removing all of them together and watching the end-to-end journey fail.

## Verified against real services

| Service                  | What was checked live                                                                                                        | Result                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Gemini (Google AI)       | Credential check, chat completion, streaming, model list through the gateway with the real Redis limiter, instant revocation | Worked. Found that an invalid key returns HTTP 400, not 401, which the gateway now handles. |
| Redis                    | Rate limiter tests, limit engaged at the configured count                                                                    | Worked. Found and fixed a first-request race.                                               |
| GitHub                   | Not tested against the real API                                                                                              | Tested against the fake only. The adapter follows GitHub's documented endpoints.            |
| OpenAI, Groq, OpenRouter | Not tested against real APIs                                                                                                 | Share the Gemini adapter code path and are documented as OpenAI-compatible.                 |

## Accessibility and responsive checks

The axe-core checker (WCAG 2 A and AA rules) was run in a real browser on the main pages in light and dark themes. It found one real problem, low contrast of secondary text, which was fixed by computing contrast ratios so the secondary text color now meets 4.5:1 on every background it is used on. The scan found no other violations on the pages it covered, but it did not cover every screen and state (for example open dialogs). Horizontal overflow was checked at 390px on the main pages. These browser checks were run by script during development and are not part of CI.

## Not covered

- No load or performance testing.
- No penetration test.
- The browser accessibility scan is not automated in CI.
- Only Chromium was used for end-to-end tests.
