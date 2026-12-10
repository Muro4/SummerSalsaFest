// How long internal bookkeeping documents are kept. Each gets a `deleteAt` timestamp and a
// Firestore TTL policy on that field (firestore.indexes.json) deletes the document after that
// time, usually within a day. A document whose deleteAt is null or missing is kept.
const DAY = 24 * 60 * 60 * 1000;

export const RETENTION = {
  contactGuard: 2 * DAY,       // per-visitor contact-form rate limit (1-hour window)
  emailGuard: 2 * DAY,         // 30-second resend cooldown per pass
  emailQuota: 2 * DAY,         // daily send quota per account
  roomDraft: 7 * DAY,          // bed holds (10 minutes) and finished registrations
  purchaseGuard: 400 * DAY,    // per-festival purchase lock, one per account and year
  checkoutSession: 30 * DAY,   // unpaid or expired checkouts; paid ones are kept
  securityStats: 90 * DAY,     // daily security counters (lib/monitoring.js)
  securityDigest: 90 * DAY,    // record that a day's digest was handled, so it is emailed once
};

export const deleteAt = (kind, now = Date.now()) => new Date(now + RETENTION[kind]);
