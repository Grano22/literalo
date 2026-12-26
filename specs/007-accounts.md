# 007 Accounts and email

Status — Implemented

## Request

Provide secure accounts, a default administrator, registration, passkeys, OAuth and SSO, plus reusable email templates and Mailpit for development.

## Acceptance criteria

- [x] A private first-run setup grants control of the default administrator without a shared password. Existing local projects stay with that administrator.
- [x] Verified members can sign in and out, reset passwords and use passkeys. Each account sees only its own records, including updates and queued writes.
- [x] Google OAuth and OpenID Connect SSO are available when configured. Credentials stay on the server.
- [x] Development email is delivered to loopback Mailpit. HTML and plain-text templates cover verification, welcome and password recovery.
- [x] Source and standalone builds pass isolated account and workspace checks.
- [x] Account-created and password-updated notifications are queued atomically with database changes. An embedded worker retries SMTP delivery after transient failures and restarts.
- [x] A dedicated Compose service runs Mailpit on loopback.

## Decisions

Retain a loopback service. Use localhost for WebAuthn. Keep development mail separate from production SMTP. Do not fetch a font or use remote email assets.

## Verification

Passed the source and standalone Chrome smoke tests and account integration suite. Verified private setup and replay rejection, legacy import, cross-account isolation, email sign-up and verification, password changes and reset, passkey enrollment/sign-in/removal via a virtual authenticator, and email retries after a simulated SMTP outage and restart. Google authorization redirect and PKCE parameters were checked offline. Live Google and OIDC authentication require external credentials and remain unverified.
