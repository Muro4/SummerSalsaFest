import { Link } from "@/routing";

// Renderers for t.rich messages that contain <terms>…</terms> and <privacy>…</privacy>.
// They open in a new tab, so a form in progress (cart, sign-up, contact) is not lost.
const LINK = "font-semibold text-slate-900 underline underline-offset-2 hover:text-salsa-pink-deep";

export const legalLinks = {
  terms: chunks => <Link href="/terms" target="_blank" className={LINK}>{chunks}</Link>,
  privacy: chunks => <Link href="/privacy" target="_blank" className={LINK}>{chunks}</Link>,
};
