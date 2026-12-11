import { auth } from "@/lib/firebase";

// Downloads a pass as the PDF the server builds (/api/tickets/pdf), the same file the
// "send" button emails. Throws with the API's error code on failure.
export async function downloadTicketPdf(ticketId, locale) {
  if (!auth.currentUser) throw new Error("unauthorized");
  const response = await fetch("/api/tickets/pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ id: ticketId, locale }),
  });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new Error(error || "serverError");
  }
  const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "")?.[1] || "SummerSalsaFest_pass.pdf";
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
