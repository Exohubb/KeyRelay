# Known limitations

This list is kept current as features are built. It describes what the software does not do today.

## Identity and access

- **No email delivery.** Invitations produce a one-time link that the admin copies and sends. Invitation links are not re-displayable; revoke and re-invite to get a new one.
- **No password reset or email verification.** Accounts are trusted by email address at sign-up. An invitation only works for an account whose email matches the invited address, but that address is not verified.
- **Last-admin protection has a small race window.** Demoting the last two admins at the same instant could leave no admin. The check runs before the update and is not transactional (MongoDB transactions need a replica set).
- **Organization creation is not transactional.** If creating the first membership fails, the organization is deleted by compensating code instead of a database transaction.
- **Sessions are absolute.** A session lasts `SESSION_TTL_HOURS` from sign-in and is not extended by activity.
- **Rate limits are per process.** Limits use an in-memory store, so they reset on restart and are not shared across instances. Redis-backed limits are planned with the gateway.

## Interface

- **Member lists are capped for pickers.** The department manager picker loads up to 100 members.
- **Manager visibility is workspace-wide.** Managers can read the full member list. Narrowing it to their own departments is planned with access requests.

## Access requests and grants

- **No self-approval.** Nobody can approve their own request, including admins, so a workspace needs a second admin to approve an admin's request. Resources that do not require approval grant access immediately.
- **Managers act on departments, not individuals.** A manager reviews requests from members of the departments they manage. A person with no department has no manager and can only be reviewed by an admin.
- **Renewal only for active access.** Expired or revoked access needs a new request, not a renewal.
- **Only vault and gateway resources can be created.** Direct provider access (GitHub) is rejected by the API until its adapter exists. Granted access is an entitlement recorded in KeyRelay. Credential retrieval and virtual keys arrive with the vault and gateway.
- **Expired grants are cleaned up lazily.** Expiry is enforced on every access check from `expiresAt`. A grant's stored status changes to `expired` when the same person's slot is next needed, until the background worker is added.
- **Revocation of vault access does not invalidate a copied credential.** The revoke dialog says so. Rotate the credential at the provider when needed.
- **No notifications yet.** Reviewers see a count in the sidebar and requesters see status on the Overview and My access pages. Push or email notifications are planned.

## Vault and gateway

- **Only Gemini was tested against the real provider.** OpenAI, Groq and OpenRouter use the same OpenAI-compatible adapter and are documented as compatible, but no keys were available to test them live.
- **Vault revocation cannot recall a copied secret.** KeyRelay stops further reveals, but anything already copied stays valid until it is rotated at the provider. The interface says so where it matters.
- **One master encryption key.** The key lives in the `ENCRYPTION_KEY` environment variable. The storage format records a key id so rotation is possible, but there is no tool that re-encrypts existing credentials yet. Losing the key makes stored credentials unreadable.
- **Old credential versions are kept encrypted** and cannot be restored or revealed through the app. There is no purge function yet.
- **Streaming responses are not scanned for the company key.** Buffered responses are redacted before being sent. Providers do not echo keys in normal output, and provider error responses for credential failures are never forwarded.
- **Token counts for streams depend on the provider.** Gemini sends usage in the stream. OpenAI only does so when the client asks for it, so some streamed calls show no token count.
- **No cost estimates.** Usage shows requests and tokens, not money.
- **Usage records are kept forever.** There is no retention period or cleanup yet.
- **Gateway routes are limited** to chat completions, embeddings (OpenAI and OpenRouter) and listing models. Images, audio, files and assistants are not forwarded.
- **Upstream timeout is 2 minutes.** Real Gemini calls took 25 to 47 seconds during testing, and one separate call timed out at 90 seconds.
