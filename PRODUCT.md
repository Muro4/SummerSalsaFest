# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Several audiences, weighted equally: festival attendees buying tickets, admins and gate staff running the event dashboard and QR check-in scanner, and ambassadors promoting the event with tracking links and guest lists.

## Product Purpose
A ticketing and management platform for Summer Salsa Fest. It sells passes (Full, Party, Day) through Stripe checkout, scans guests in at the door, and gives administrators live analytics and data management. Success means smooth ticket sales and reliable check-in on event day.

## Positioning
Open: not yet confirmed.

## Operating Context
- Attendees buy on desktop or phone before the event.
- Gate staff use a mobile-optimized QR scanner at the door, where speed matters.
- Admins use a desktop dashboard with live Firebase data tables.

## Capabilities and Constraints
- Ticket checkout via Stripe, with pricing tiers based on the current date.
- QR gate scanner with manual ID fallback; prevents double scans in real time.
- Admin dashboard: analytics, live data tables with undo/redo staging, inbox manager, dev tools.
- Ambassador system with tracking links and guest lists.
- Full English and Bulgarian support (next-intl).
- Stack: Next.js (App Router), Firebase (Firestore, Auth), Stripe, Tailwind CSS, Lucide icons.

## Brand Commitments
Open: no name, logo, or color rules have been confirmed yet. Existing assets are in `assets/` and `public/`.

## Evidence on Hand
- Existing assets in `assets/` and `public/`.
- Bilingual copy in `messages/`.
- Do not invent testimonials, attendance figures, or past-event claims.

## Product Principles
- Trust first: attendees are paying, so the site must look and feel safe and professional.
- Clear for both languages: English and Bulgarian versions must both read naturally.
- Fast where it counts: check-in and checkout must work quickly on phones.

## Accessibility & Inclusion
Open: no specific requirement has been confirmed yet.
