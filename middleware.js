import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n-config";

export default createMiddleware(routing);

export const config = {
  // Localised pages only: skip /api, Next internals and any path with a file extension.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
