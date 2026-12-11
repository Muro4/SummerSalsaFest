# Security

## Reporting a vulnerability

Email **ssf.varna@gmail.com** with the subject `Security:` and:

- what you found and where (page or API route),
- the steps to reproduce it,
- what an attacker could do with it.

If the repository is on GitHub, you can also use **Security → Report a vulnerability** to send a private report.

We reply within 5 working days. We tell you when the problem is fixed, and credit you if you wish. Please:

- test only with your own accounts and your own data,
- don't read, change or delete other people's data, tickets or messages,
- don't run load or denial-of-service tests, spam the contact form, or send ticket emails to people who didn't ask for them,
- give us a reasonable time to fix the problem before you publish anything.

If you act in good faith and follow these rules, we will not take legal action against you.

## How the site is protected

| Area | Where |
|---|---|
| Database access from the browser | [firestore.rules](firestore.rules), tested by [`__tests__/firestore-rules.test.js`](__tests__/firestore-rules.test.js) (`npm run test:rules`) |
| Money, tickets, rooms, emails, roles | API routes in `app/api/`. They run on the server with the Firebase Admin SDK, check the sign-in token (including revoked sessions), and read the role from the database |
| Privileged changes (roles, applications, ticket status and deletion) | `/api/admin/changes` and `/api/admin/applications`; each change is written to `audit_log` |
| Bots and scripts | Firebase App Check: [lib/firebase.js](lib/firebase.js), [lib/app-check-server.js](lib/app-check-server.js) |
| Browser protections | Security headers and CSP: [lib/security-headers.mjs](lib/security-headers.mjs) |
| Monitoring and alerts | [lib/monitoring.js](lib/monitoring.js), the daily digest `/api/security/digest`, and System Diagnostics in the admin dashboard |
| Data retention | [lib/retention.js](lib/retention.js) and the TTL policies in [firestore.indexes.json](firestore.indexes.json) |
| Scheduled jobs | [vercel.json](vercel.json), authorized with `CRON_SECRET` |
| Configuration | Every environment variable is described in [env.example](env.example). Secrets live only in Vercel and `.env.local` (not committed) |

## Before each festival season

Do this review once a year, about two months before ticket sales open, and again after any large change. Note the date and the results in the log at the end of this file.

### 1. Code and dependencies
- [ ] CI is green on `main`: lint, unit tests, rules tests, `npm audit --omit=dev --audit-level=high`.
- [ ] Open Dependabot pull requests are merged or closed with a reason.
- [ ] `npm audit` shows no reachable high or critical issue. Next.js, `firebase` and `firebase-admin` are on current releases.
- [ ] Every new API route calls `authenticate()` (or is public on purpose and rate-limited), validates its input and returns errors through `apiError(error, req)`.
- [ ] Every new Firestore collection has a rule in `firestore.rules` and a line in the rules test. Backend-only collections are `allow read, write: if false`.

### 2. Firestore rules
- [ ] The rules in the Firebase console (Firestore → Rules) are the same as `firestore.rules` on `main`. If unsure, redeploy with `firebase deploy --only firestore`.
- [ ] Nobody edited rules in the console (check the rules history there).

### 3. People and roles
- [ ] Review the Users tab: every `superadmin`, `admin`, `scanner` and guest dancer (`ambassador`) is still someone who needs that role this season. Set everyone else back to `user`.
- [ ] Read last season's `audit_log` (Firebase console → Firestore) for role changes or ticket edits you don't recognize.
- [ ] Disable or delete accounts of former staff in Firebase Authentication.

### 4. Secrets and environments (Vercel)
- [ ] Rotate yearly, and at once if anyone who had them leaves:
  - `RESEND_API_KEY` (create the new key first, deploy, then delete the old one in the Resend dashboard)
  - the Firebase service account key (`FIREBASE_PRIVATE_KEY`)
  - the Google Wallet key
  - `CRON_SECRET`
  - `IP_HASH_SECRET`
- [ ] Production, Preview and Development use separate credentials, or Preview deployments are protected (Deployment Protection).
- [ ] Unused variables are removed. The variables match `env.example`.
- [ ] Payment provider keys are the live ones in Production only, and the webhook secret matches the provider's dashboard.

### 5. Firebase console
- [ ] Authentication:
  - email enumeration protection on
  - password policy on
  - authorized domains limited to the site's own domains
  - unused sign-in providers disabled
- [ ] Storage and Realtime Database: unused, and their rules deny everything (or the instances are deleted).
- [ ] App Check: the web app is registered, and Firestore and Authentication are **Enforced** once the metrics show that real visitors pass. `APP_CHECK_ENFORCE=true` is set in Vercel.
- [ ] Old App Check debug tokens are deleted.
- [ ] TTL policies are active (Firestore → TTL) for every collection listed in `firestore.indexes.json`.

### 6. Headers and the CSP
- [ ] Run [securityheaders.com](https://securityheaders.com) or the Mozilla Observatory against the production domain. Expect HSTS, CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy and COOP.
- [ ] If the CSP is still report-only (`CSP_ENFORCE = false`), check the `CSP violation` counts in System Diagnostics. When only harmless violations remain, switch to enforcing.

### 7. Monitoring
- [ ] System Diagnostics shows **Security Alerts: pass** (the cron secret and email are configured).
- [ ] Vercel → Settings → Cron Jobs lists the ticket sweep, the room sweep and the security digest, and their last runs succeeded.
- [ ] The `ALERT_THRESHOLDS` in `lib/monitoring.js` still fit the expected traffic (sales days are busier).
- [ ] Resend dashboard: the sending domain is still **Verified**, the bounce and complaint rates are low, and the plan's monthly quota covers the expected ticket volume.
- [ ] The DMARC reports sent to the `rua` address of `_dmarc.<domain>` show only our own mail passing. Once they stay clean for a few weeks, tighten the policy from `p=none` to `p=quarantine`.

### 8. Payments
- [ ] When a payment provider is added or changed, check that:
  - prices are computed on the server,
  - the webhook signature is verified,
  - the paid amount and currency are checked against the order,
  - a repeated webhook cannot issue tickets twice,
  - failed payments keep only IDs and amounts, no card or personal data.

### 9. Data
- [ ] Decide what happens to last season's tickets, contact messages and applications (keep for accounting, or delete), following the privacy policy.
- [ ] This file's contact address still works, and `Expires` in [public/.well-known/security.txt](public/.well-known/security.txt) is moved one year ahead (it is past its date otherwise).

## If something goes wrong

1. **Stop the damage.**
   - Turn ticket sales off: admin dashboard → Dev tab → Sales.
   - Disable the affected accounts in Firebase Authentication. The API refuses a disabled or revoked account at once; direct database access ends when its current sign-in token expires (at most 1 hour).
2. **Rotate** any secret that may have leaked (see section 4), then redeploy.
3. **Find out what happened** from:
   - `audit_log` (privileged changes),
   - the Security rows in System Diagnostics and the digest emails,
   - the Vercel logs (search `security_event`; they are kept only briefly, so save what you need).
4. **Fix the problem**, add a test that would have caught it, and deploy.
5. If personal data was exposed, the GDPR may require you to notify the data protection authority within 72 hours, and to tell the affected people.

## Known open items

- The CSP and App Check are in monitoring mode until they are switched to enforcing (see sections 5 and 6).
- Scanners can read ticket documents directly to look up codes at the door. Moving the lookup to an API route would narrow this.

## Review log

| Date | Who | Result |
|---|---|---|
| 2026-12-11 | Security audit and fixes (phases 1–4) | Baseline set up: rules in the repo, least-privilege access, API limits, headers, CI, retention, audit log, App Check (monitoring), alerts |
