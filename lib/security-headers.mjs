// HTTP security headers for every page and API response (used by next.config.mjs).
//
// The Content-Security-Policy starts in REPORT-ONLY mode: browsers do not block anything yet,
// they only send violations to /api/csp-report (visible in the Vercel function logs). Once the
// logs stay clean through normal use (sign-in, checkout, ticket PDF, scanner, wallet, maps),
// set CSP_ENFORCE = true so the same policy is enforced.
export const CSP_ENFORCE = false;

const GOOGLE_ANALYTICS = ["https://www.googletagmanager.com", "https://*.google-analytics.com", "https://*.analytics.google.com"];
const FIREBASE_APIS = ["https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com", "https://firestore.googleapis.com", "https://content-firebaseappcheck.googleapis.com"];
// App Check's reCAPTCHA Enterprise script and its challenge frame.
const RECAPTCHA = ["https://www.google.com/recaptcha/", "https://www.gstatic.com/recaptcha/"];

export function contentSecurityPolicy({ authDomain, dev = false } = {}) {
  // signInWithPopup loads a helper iframe and the popup from the project's auth domain.
  const auth = authDomain ? `https://${authDomain}` : "https://*.firebaseapp.com";
  const directives = {
    "default-src": ["'self'"],
    // Next.js streams page data through inline scripts, so 'unsafe-inline' is needed without
    // per-request nonces. The policy still limits where scripts, data and frames can come from.
    "script-src": ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), "https://www.googletagmanager.com", "https://apis.google.com", ...RECAPTCHA],
    "style-src": ["'self'", "'unsafe-inline'"],
    // data:/blob: — ticket PDF capture, QR codes and artist photos stored as data URLs.
    "img-src": ["'self'", "data:", "blob:", "https://www.gstatic.com", "https://cdn.jsdelivr.net", ...GOOGLE_ANALYTICS],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...FIREBASE_APIS, "https://apis.google.com", "https://cdn.jsdelivr.net", "https://www.google.com/recaptcha/", ...GOOGLE_ANALYTICS, ...(dev ? ["ws:", "wss:"] : [])],
    "frame-src": ["'self'", auth, "https://accounts.google.com", "https://www.google.com", "https://recaptcha.google.com"],
    "media-src": ["'self'", "blob:"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
    "report-uri": ["/api/csp-report"],
  };
  return Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

export function securityHeaders({ authDomain, dev = false, enforce = CSP_ENFORCE } = {}) {
  return [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // camera=(self): the ticket scanner needs the camera.
    { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    // Two years of HTTPS-only. includeSubDomains/preload are left out until every subdomain is on HTTPS.
    ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000" }]),
    // Keeps other sites' windows from scripting ours, while still allowing the Google sign-in popup.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    { key: enforce ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only", value: contentSecurityPolicy({ authDomain, dev }) },
  ];
}
