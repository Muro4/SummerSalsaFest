// The passes the festival sells. Only the Full Pass is sold on the website;
// ambassadors register all three.
export const PASS_TYPES = ["Full Pass", "Performers Pass", "Free Full Pass"];
export const PUBLIC_PASSES = ["Full Pass"];

// Passes one website account may hold per festival: paid ones plus those waiting in the cart.
// Guest dancers (ambassadors) and superadmins register groups and are not limited.
export const PURCHASE_LIMIT = 5;
export const LIMITED_STATUSES = ["pending", "active", "used"];

// Shared pass presentation and ambassador commission rules.
// Checked most specific first: "Free Full Pass" must not match "full".
const PASSES = [
  // match,        solid,             text on solid,    soft tint,                          translation key
  ["free",         "bg-yellow-400",   "text-yellow-900", "bg-yellow-400/20 text-yellow-700", "passFree"],
  ["performers",   "bg-violet-600",   "text-white",      "bg-violet-600/10 text-violet-600", "passPerformers"],
  ["full",         "bg-salsa-pink-deep", "text-white",   "bg-salsa-pink/10 text-salsa-pink-deep", "passFull"],
];
const FALLBACK = [null, "bg-pink-50", "text-slate-900", "bg-pink-50 text-slate-500", null];

const passFor = type => {
  const name = (type || "").toLowerCase();
  return PASSES.find(([key]) => name.includes(key)) || FALLBACK;
};

export const getPassBgColor = type => passFor(type)[1];
export const getPassTextColor = type => passFor(type)[2];
export const getPassStyle = type => `${getPassBgColor(type)} ${getPassTextColor(type)} border-transparent`;
export const getPassTint = type => passFor(type)[3];

// Translated pass name; `t` is a next-intl translator whose namespace has pass* keys.
export const passLabel = (type, t) => {
  const key = passFor(type)[4];
  return key && t.has(key) ? t(key) : type;
};

// Dropdown options (CustomDropdown pill format) for the passes above; without t the labels stay English.
export const passOptions = t => PASS_TYPES.map(value => ({ label: t ? passLabel(value, t) : value, value, isPill: true, colorClass: getPassStyle(value) }));

// What an ambassador earns per pass they register.
export const COMMISSIONS = { "Full Pass": 10, "Performers Pass": 5 };
export const commissionFor = type => COMMISSIONS[type] || 0;

export const euro = value => `${value < 0 ? "-" : ""}€${Math.abs(value).toFixed(2)}`;

// Purchase date and time as printed on a ticket.
export const ticketDate = iso => {
  const date = iso ? new Date(iso) : null;
  if (!date || isNaN(date)) return { date: "Valid", time: "Pass" };
  return { date: date.toLocaleDateString("en-GB"), time: date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) };
};

// Long names step down a size so they fit on the ticket.
export const ticketNameSize = name => {
  const length = name?.length || 0;
  if (length > 25) return "text-lg md:text-2xl";
  if (length > 15) return "text-xl md:text-3xl";
  return "text-2xl md:text-4xl";
};
