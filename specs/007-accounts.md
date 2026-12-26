# 007 Accounts and email

Status — In progress

## Request

Provide secure accounts, a default administrator, registration, passkeys, OAuth and SSO, plus reusable email templates and Mailpit for development.

## Acceptance criteria

- [ ] A private first-run setup grants control of the default administrator without a shared password. Existing local projects stay with that administrator.
- [ ] Verified members can sign in and out, reset passwords and use passkeys. Each account sees only its own records, including updates and queued writes.
- [ ] Google OAuth and OpenID Connect SSO are available when configured. Credentials stay on the server.
- [ ] Development email is delivered to loopback Mailpit. HTML and plain-text templates cover verification, welcome and password recovery.
- [ ] Source and standalone builds pass isolated account and workspace checks.

- [ ] Account-created and password-updated notifications are queued atomically with database changes. An embedded worker retries SMTP delivery after transient failures and restarts.
- [x] A dedicated Compose service runs Mailpit on loopback.

## Decisions

Retain a loopback service. Use localhost for WebAuthn. Keep development mail separate from production SMTP. Do not fetch a font or use remote email assets.
