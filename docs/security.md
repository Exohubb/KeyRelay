# Security

How KeyRelay protects credentials and access, and where the limits are. Each statement here is covered by an automated test unless it says otherwise.

## Secrets at rest

- Stored credentials are encrypted with AES-256-GCM. Each value gets a random 12-byte IV and a 16-byte authentication tag.
- The organization, resource and version are bound into the tag as additional authenticated data. A ciphertext copied to another record fails to decrypt.
- The master key comes from the `ENCRYPTION_KEY` environment variable and is never stored in the database. Every stored value records a key id, so a new key can be introduced without losing old data.
- Only the last four characters of a secret are kept for display, and none for short secrets.
- Checked against a live run: after storing a real Gemini key, a scan of every MongoDB document and the server log found no trace of it.

## Retrieval

- **Vault resources:** only a person with an active grant can reveal the secret. Admins store and replace credentials but cannot view them, so the people who manage secrets do not use them. The audit entry is written before the secret is returned, so no reveal happens without a record. Reveals are limited to 10 per minute per person.
- **Admins and access:** admins cannot request, renew or hold access, create gateway keys or reveal secrets. The gateway also refuses a key whose owner is now an admin, and a person cannot be made an admin while they still hold access or have open requests.
- **Gateway resources:** the provider key is never returned by any endpoint, to anyone. It is decrypted only inside the gateway for one upstream call.
- Responses that carry secrets send `Cache-Control: no-store`.
- Revoking access stops further reveals. It cannot recall a secret already copied, and the interface says so.

## Virtual API keys

- Format `kr_live_` plus 32 random bytes. Only a SHA-256 hash is stored (the key has 256 bits of entropy, so a slow hash adds nothing).
- Shown once at creation. Listings show a hint such as `kr_live_AbCd…xYz9`.
- One active key per grant. Creating a new key revokes the old one.
- Keys are read only from the `Authorization: Bearer` header, never from query strings that end up in logs.

## Gateway safeguards

| Risk                                                | Protection                                                                                                                                    |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Using a revoked, expired or offboarded person's key | Grant, membership, resource and key status are checked on every request                                                                       |
| Server-side request forgery                         | Fixed provider base URLs in code, route allowlist, client query strings dropped, redirects not followed                                       |
| Leaking the company key                             | Provider credential errors are replaced with a generic message, buffered responses are scanned for the key, logs redact authorization headers |
| Abuse and cost                                      | Per-minute and per-day limits (Redis), optional model allowlist, 1 MB body limit, upstream timeout                                            |
| Limiter outage                                      | The gateway fails closed (503)                                                                                                                |
| Provider rejecting the company key                  | Detected (including Gemini's HTTP 400 form), reported clearly, resource flagged for the admin                                                 |

## Accounts and tenancy

- Passwords: argon2id. Sessions: random token in an `HttpOnly`, `SameSite=Lax` cookie, only a hash stored server-side. CSRF token required on every state-changing request.
- Every organization route verifies membership first. Non-members get 404, so organization ids cannot be probed.
- Roles map to named permissions in one table. Managers act only on the departments they manage. Nobody can approve their own request.
- Audit entries cannot be updated or deleted: every update and delete path is blocked at the schema level.

## Not covered

- No penetration test has been run.
- No email verification, password reset or multi-factor authentication.
- Streaming responses are not scanned for the company key (see known limitations).
- Dependencies are not scanned in CI yet.
