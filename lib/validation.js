// lib/validation.js
export function isOptionalEmail(value) {
  return value == null || (typeof value === "string" && (!value.trim() || (value.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))));
}

// A present, well-formed address. Ambassador registrations require one per attendee.
export function isEmail(value) {
  return typeof value === "string" && !!value.trim() && isOptionalEmail(value);
}

// Name rules shared by ambassador drafts, ticket creation and name changes.
export function isAttendeeName(name) {
  return typeof name === "string" && name.trim().length >= 2 && name.length <= 150 && /^[\p{L}\s\-']+$/u.test(name);
}

export function isValidTicketName(name) {
  if (!name || name.trim() === '') return false;

  const isValidChars = /^[a-zA-ZÀ-ɏ\s\-']+$/.test(name);
  const isWithinWordLimit = name.trim().split(/\s+/).length <= 5;

  return isValidChars && isWithinWordLimit;
}
