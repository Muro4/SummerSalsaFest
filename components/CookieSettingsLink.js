"use client";

// Footer link that reopens the cookie banner so a visitor can change their choice.
export default function CookieSettingsLink({ label, className }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("openCookieSettings"))}>
      {label}
    </button>
  );
}
