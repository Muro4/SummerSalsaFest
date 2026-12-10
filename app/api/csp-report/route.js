// Receives Content-Security-Policy violation reports from browsers (see lib/security-headers.mjs)
// and writes one short line per violation to the function logs. Public by design: browsers send
// these without credentials. Nothing is stored, bodies are capped, and only a few fields are logged.
const MAX_BODY = 16 * 1024;
const MAX_REPORTS = 10;

// Paths only: query strings can carry tokens or personal data.
const path = value => {
  if (typeof value !== "string") return "";
  try { const url = new URL(value); return `${url.origin}${url.pathname}`.slice(0, 200); }
  catch { return value.slice(0, 60); }
};

export async function POST(req) {
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return new Response(null, { status: 413 });
    const body = JSON.parse(text);
    // Old format: {"csp-report": {...}}; Reporting API: [{type, body: {...}}].
    const reports = Array.isArray(body) ? body.map(entry => entry?.body) : [body?.["csp-report"]];
    for (const report of reports.filter(Boolean).slice(0, MAX_REPORTS)) {
      const directive = report.effectiveDirective || report["effective-directive"] || report["violated-directive"] || "";
      const blocked = report.blockedURL || report["blocked-uri"] || "";
      const page = report.documentURL || report["document-uri"] || "";
      console.warn(`CSP violation: ${String(directive).slice(0, 40)} blocked ${path(blocked)} on ${path(page)}`);
    }
  } catch {
    // Malformed reports are ignored.
  }
  return new Response(null, { status: 204 });
}
