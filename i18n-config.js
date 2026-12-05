import { defineRouting } from "next-intl/routing";

// Supported languages, shared by the middleware, request config and navigation helpers.
export const routing = defineRouting({
  locales: ["en", "bg"],
  defaultLocale: "en",
});
