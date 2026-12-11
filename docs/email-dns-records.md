# DNS records for sending email from `email.summersalsafestvarna.com`

Add these four records in the DNS control panel for `summersalsafestvarna.com` (name servers `dust.ssi.bg` and `steam.ssi.bg`). They only affect the `email` subdomain: the website, the existing mailboxes (MX) and the existing SPF record on `summersalsafestvarna.com` are not changed.

Names below are relative to `summersalsafestvarna.com`. If the panel wants the full name, add `.summersalsafestvarna.com` to each. Keep the TXT values exactly as shown, on one line, without extra quotes unless the panel adds them itself.

| # | Type  | Name                    | Value                                          | Priority |
|---|-------|-------------------------|------------------------------------------------|----------|
| 1 | TXT   | `resend._domainkey.email` | `p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCvNXIdIh7Zd/d5j100i1UY1aaGsToumSJFq0vYVOH0FPYHiDRv9VgaSo1b1OnM1IhRlY3lrBWVA66kWoZgtbCI5XHKBVDo07ew7P9WdrT1VihL2xyWNwrznoFRTS+GxMVk8n/uX+N3kYNAyK9PIPaJvcfHESOdzW4CzDNNb8NuGQIDAQAB` | |
| 2 | MX    | `send.email`            | `feedback-smtp.eu-west-1.amazonses.com`        | 10       |
| 3 | TXT   | `send.email`            | `v=spf1 include:amazonses.com ~all`            |          |
| 4 | CNAME | `rsend.email`           | `send.forge.rmta.net`                          |          |

Notes
- Do not add anything at `email` itself or at the main domain, and do not remove the existing `mail` record (it belongs to the old site's webmail).
- TTL: leave on Auto or use 3600.
- Optional, separate decision: a DMARC record `_dmarc` (TXT) with value `v=DMARC1; p=none; rua=mailto:<an inbox that should receive reports>`. There is none today. With `p=none` it only collects reports and does not change delivery.
- After adding the records, changes can take from a few minutes to a few hours to be visible. Resend then shows the domain as **Verified**.
