// Shared pass presentation and ambassador commission rules.
// Checked most specific first: "Free Full Pass" must not match "full".
const PASS_COLORS = [
  ["free", "bg-yellow-400", "text-yellow-900"],
  ["performers", "bg-violet-600", "text-white"],
  ["party", "bg-sky-500", "text-white"],
  ["day", "bg-teal-300", "text-teal-950"],
  ["full", "bg-salsa-pink", "text-white"],
];

const colorsFor = type => {
  const name = (type || "").toLowerCase();
  return PASS_COLORS.find(([key]) => name.includes(key)) || [null, "bg-pink-50", "text-slate-900"];
};

export const getPassBgColor = type => colorsFor(type)[1];
export const getPassTextColor = type => colorsFor(type)[2];
export const getPassStyle = type => `${getPassBgColor(type)} ${getPassTextColor(type)} border-transparent`;

// What an ambassador earns per pass they register.
export const COMMISSIONS = { "Full Pass": 10, "Performers Pass": 5 };
export const commissionFor = type => COMMISSIONS[type] || 0;

export const euro = value => `${value < 0 ? "-" : ""}€${Math.abs(value).toFixed(2)}`;
