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
