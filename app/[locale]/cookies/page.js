import { pageMetadata } from "@/lib/metadata";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LegalDocument from "@/components/legal/LegalDocument";
import { useTranslations } from "next-intl";

export const generateMetadata = pageMetadata("cookies");

export default function CookiesPage() {
  const t = useTranslations("Cookies");
  const legal = useTranslations("Legal");
  const meta = useTranslations("Meta");

  return (
    <main className="min-h-screen bg-salsa-white font-montserrat">
      <Navbar />
      <LegalDocument
        title={t("title")}
        lede={t("lede")}
        updatedLabel={legal("updatedLabel")}
        updated={t("updated")}
        summaryTitle={legal("summaryTitle")}
        summary={t.raw("summary")}
        summaryNote={legal("summaryNote")}
        contentsLabel={legal("contentsLabel")}
        relatedLabel={legal("relatedLabel")}
        related={[
          { href: "/terms", label: meta("terms") },
          { href: "/privacy", label: meta("privacy") },
        ]}
        sections={t.raw("sections")}
      />
      <Footer />
    </main>
  );
}
