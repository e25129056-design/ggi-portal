# Deployment Checklist

Do not deploy this project for real student use until the checklist is reviewed and signed off.

## Build and configuration
- [ ] Supported Node.js version selected.
- [ ] `npm ci`, `npm test` and `npm run build` pass in CI.
- [ ] Production secrets configured in the host's secret manager.
- [ ] No `.env` or secrets included in deployment artifacts or Git history.
- [ ] Database user has only required permissions.
- [ ] Database network access is restricted.

## Security and privacy
- [ ] HTTPS and secure cookies verified behind the production proxy.
- [ ] Authentication, role permissions and CSRF protections tested.
- [ ] Password reset and MFA plan implemented and tested.
- [ ] Rate limits and error responses reviewed.
- [ ] Personal-data retention, access, correction and deletion processes approved.
- [ ] Backups and restoration tested.
- [ ] Independent security review completed.

## Academic integrity
- [ ] Programme approval and institutional authorisation status accurately represented.
- [ ] Grade scales and credit rules approved and versioned.
- [ ] Result approval and correction processes tested.
- [ ] Credential issuance restricted to authorised, approved records.
- [ ] Public verification exposes only minimum necessary information.
- [ ] Revocation and audit processes tested.

## Release
- [ ] Staging end-to-end tests pass.
- [ ] Monitoring and alerting configured.
- [ ] Incident response owner identified.
- [ ] Rollback procedure documented.
