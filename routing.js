import { createNavigation } from "next-intl/navigation";
import { routing } from "./i18n-config";

export { routing };

// Locale-aware versions of Next.js navigation helpers.
export const { Link, redirect, usePathname, useRouter } = createNavigation(routing);
