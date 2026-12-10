import { pageMetadata } from "@/lib/metadata";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LegalDocument from "@/components/legal/LegalDocument";
import { useTranslations } from "next-intl";

export const generateMetadata = pageMetadata("privacy");

export default function PrivacyPage() {
  const t = useTranslations("Privacy");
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
          { href: "/cookies", label: meta("cookies") },
        ]}
        sections={t.raw("sections")}
      />
      <Footer />
    </main>
  );
}
