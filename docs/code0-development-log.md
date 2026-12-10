# Code0 development log

Frigga Cloud asks for 3 to 5 real development activities done with the Code0 VS Code extension, with what it did, what was accepted or changed, and what was independently checked.

## Status: not yet filled in

**This log has no completed entries.** The project was built with a different AI coding agent, which cannot operate the Code0 extension. Writing entries here would mean inventing Code0 usage, so none are written.

What exists below is a plan: five activities chosen because each one touches real code in this repository and has a concrete way to check the result. To complete this document, do each activity in VS Code with Code0, then fill in the "Record" sections with what actually happened. Leave out any activity you do not do. Three to five real entries are enough.

How each entry should be filled in:

- **Code0's contribution:** what you asked it, what it suggested. Paste prompts and short excerpts of its answer if you can.
- **Accepted, changed, rejected:** be specific, and include rejected suggestions. A log where everything was accepted is less convincing than one that shows judgment.
- **What I verified myself:** only things you personally ran or read.
- **Outcome:** what changed in the repository (a commit hash is ideal), or "no change, because ...".

Understanding is part of the assessment, so the "Questions to answer in your own words" under each activity are there to check that you can explain the code. Answer them without Code0 or any AI.

---

## Activity 1: Review the grant lifecycle for race conditions

**Objective:** have Code0 review how access requests are approved and grants are created, and look for concurrency bugs.

**Files:** `server/src/modules/requests/approvals.service.ts`, `server/src/modules/grants/grants.service.ts`, `server/src/modules/grants/accessGrant.model.ts`

**Why this one:** approval is a place where two reviewers acting at the same moment could create duplicate access. The code uses a conditional update to claim a request and a partial unique index to guarantee one live grant per person and resource.

**Suggested prompt:** "Review `approveWithClaim` for race conditions. What happens if two reviewers approve at once, or if grant creation fails after the request was claimed?"

**Ways to verify independently:**

- Read `server/tests/accessRequests.test.ts`, the test "lets only one of several simultaneous approvals succeed and creates one grant".
- Temporarily remove the status condition in `approveWithClaim` and run `npm test -w server -- accessRequests`. The test should fail. Restore the line afterwards.

**Questions to answer in your own words:**

1. Why is the request claimed _before_ the grant is created, and what undoes the claim if grant creation fails?
2. What stops a retried approval from creating a second grant?

### Record (fill in)

- Code0's contribution:
- Accepted, changed, rejected:
- What I verified myself:
- Outcome:

---

## Activity 2: Generate tests for the encryption helpers

**Objective:** use Code0 to propose test cases for AES-256-GCM encryption, then compare them with the existing tests.

**Files:** `server/src/shared/crypto/encryption.ts`, `server/tests/encryption.test.ts`

**Why this one:** encryption is easy to get subtly wrong (reused IVs, unauthenticated data, no context binding). It is a good place to see whether generated tests catch real mistakes.

**Suggested prompt:** "Write Vitest tests for `createEncryptor`. Cover round trips, tampering, wrong key, and whether a value can be moved to another record."

**Ways to verify independently:**

- Compare Code0's cases with `server/tests/encryption.test.ts`. Note any case it found that the existing tests miss, and any it got wrong.
- Mutation check: in `encryption.ts`, delete the line `decipher.setAAD(Buffer.from(aad));` and run the tests. Several should fail. Restore it.

**Questions to answer in your own words:**

1. What does the additional authenticated data (AAD) protect against?
2. Why is a fresh random IV needed for every encryption?

### Record (fill in)

- Code0's contribution:
- Accepted, changed, rejected:
- What I verified myself:
- Outcome:

---

## Activity 3: Debug a real failure

**Objective:** give Code0 a real failing test and see whether it finds the cause.

**Suggested setup:** introduce a small bug on purpose, for example in `server/src/modules/grants/grantLifecycle.ts` change `return grant.mechanism === 'direct' ? 'revocation_pending' : 'expired';` to `return 'expired';`. Then run `npm test -w server -- directAccess` and give Code0 the failing output.

**Why this one:** this bug is a real rule of the product (a GitHub grant must not be reported as expired until GitHub confirms the person is removed), so the fix requires understanding why.

**Ways to verify independently:** the failing tests should pass after the fix, and you should be able to say why the original code was right.

**Questions to answer in your own words:**

1. Why can a GitHub grant not be called "expired" as soon as its time passes?
2. What does the worker do after the deadline?

### Record (fill in)

- Code0's contribution:
- Accepted, changed, rejected:
- What I verified myself:
- Outcome:

---

## Activity 4: Refactor the gateway request handler

**Objective:** ask Code0 to suggest how to make `handleGatewayRequest` easier to read, then decide which suggestions are worth taking.

**Files:** `server/src/modules/gateway/gateway.service.ts`

**Why this one:** it is the longest function in the project and mixes authorization, limits, forwarding and error mapping. The order of checks matters for security, so a refactor is a good test of judgment.

**Ways to verify independently:**

- Run `npm test -w server -- gateway` before and after. All 35 gateway tests must still pass.
- Check that the order is still: key and access, route allowlist, rate limits, model restriction, then the upstream call.

**Questions to answer in your own words:**

1. Why are rate limits checked before the model restriction?
2. Why does the gateway replace the provider's own error text when the company credential is rejected?

### Record (fill in)

- Code0's contribution:
- Accepted, changed, rejected:
- What I verified myself:
- Outcome:

---

## Activity 5: Review the API for authorization gaps

**Objective:** have Code0 audit the route files for missing permission checks.

**Files:** `server/src/modules/**/*.routes.ts`, `docs/api-reference.md`

**Why this one:** an authorization review is a natural task for an AI assistant, and `docs/api-reference.md` lists the permission every route is meant to have, so claims can be checked.

**Suggested prompt:** "List every route that has no `requirePermission` call and explain how access is controlled for each."

**Ways to verify independently:**

- For each route Code0 flags, find the check in the service layer (for example reviewer scope in `requests.service.ts`) or the test that proves it.
- Compare with `server/tests/tenancy.test.ts` and `server/tests/security.test.ts`.

**Questions to answer in your own words:**

1. Which routes have no named permission, and what protects each one instead?
2. Why does a non-member get a 404 and not a 403?

### Record (fill in)

- Code0's contribution:
- Accepted, changed, rejected:
- What I verified myself:
- Outcome:

---

## Summary for the README (fill in after doing the activities)

Replace this paragraph with two or three sentences on how Code0 helped, where it was wrong or unhelpful, and what you learned about reviewing AI-generated code.
