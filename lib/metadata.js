import { getTranslations } from "next-intl/server";

// generateMetadata for a page: its translated title, shown as "<title> | Summer Salsa Fest Varna".
export const pageMetadata = key => async ({ params }) => {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Meta" });
  return { title: t(key) };
};
