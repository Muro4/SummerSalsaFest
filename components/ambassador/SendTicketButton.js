"use client";
import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Button from "@/components/Button";
import { usePopup } from "@/components/PopupProvider";
import { auth } from "@/lib/firebase";
import { sendErrorKey } from "@/lib/ticket-email";

export default function SendTicketButton({ roster }) {
  const t = useTranslations("TicketModal");
  const { showPopup } = usePopup();
  const [sending, setSending] = useState(false);
  const locale = useLocale();
  const busy = useRef(false);
  const email = (roster.email || "").trim();

  const send = async event => {
    event.stopPropagation();
    if (!email || busy.current) return;
    busy.current = true;
    setSending(true);
    try {
      const token = await auth.currentUser.getIdToken();
      // The server builds the pass PDF from the ticket itself (lib/ticket-pdf.js).
      const response = await fetch("/api/send-ticket", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ email, ticket: { id: roster.id }, locale }),
      });
      if (!response.ok) {
        const { error } = await response.json().catch(() => ({}));
        showPopup({ type: "error", title: t("errSendTitle"), message: t(sendErrorKey(error)), confirmText: t("btnClose") });
        return;
      }
      showPopup({ type: "success", title: t("successSentTitle"), message: t("successSentMsg", { email }), confirmText: t("btnDone") });
    } catch {
      showPopup({ type: "error", title: t("errSendTitle"), message: t("errSendMsg"), confirmText: t("btnClose") });
    } finally {
      busy.current = false;
      setSending(false);
    }
  };

  return <>
    <span className="inline-flex" onClick={event => event.stopPropagation()}>
      <Button size="icon" variant="ghost" icon={Send} disabled={!email} isLoading={sending} onClick={send}
        className="h-8 px-3 text-xs tracking-widest text-slate-500 hover:text-slate-900 hover:bg-gray-100 rounded-xl transition-colors disabled:pointer-events-none">
        {t("btnSend")}
      </Button>
    </span>
  </>;
}
