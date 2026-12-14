# Security Policy

## Development status

GGI Portal is an early-stage project. It has not been independently penetration-tested, privacy-audited, or approved for handling real student records or issuing regulated qualifications.

## Reporting a vulnerability

Do not publish exploitable details, credentials, personal data, or proof-of-concept attacks in public issues. Contact maintainers privately using GitHub's private vulnerability reporting feature (if enabled) or another agreed private channel. Include affected version/commit, impact, reproduction steps and suggested mitigation.

## Before production use

- Replace example secrets and rotate any exposed credentials.
- Enforce HTTPS and secure production cookie settings.
- Restrict database access and configure backups plus restore tests.
- Review authentication, session invalidation, CSRF, rate limits and role permissions.
- Add and test account recovery, MFA for privileged roles and administrator lifecycle controls.
- Validate file upload/storage controls before enabling uploads.
- Minimise personal data and define lawful purpose, retention, access and deletion policies.
- Keep audit logs protected from unauthorised modification.
- Conduct independent security testing and resolve findings before processing real student data.
- Verify applicable education, data protection and consumer-protection requirements in relevant jurisdictions.

## Secret handling

Never commit `.env`, API keys, passwords, private keys, database exports, production logs or student records. If a secret is committed, revoke/rotate it immediately; deleting it in a later commit does not make it safe.
