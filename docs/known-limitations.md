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
