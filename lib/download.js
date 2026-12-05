"use client";

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function downloadBytes(bytes, fileName, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = Object.assign(document.createElement("a"), { href: url, download: fileName });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Prints a standalone HTML document from a hidden frame. The browser's print dialog can send
// it to paper or save it as a PDF, with the page's own fonts and page breaks.
export function printDocument(markup) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  const remove = () => frame.remove();
  frame.onload = () => {
    const view = frame.contentWindow;
    view.addEventListener("afterprint", () => setTimeout(remove, 0), { once: true });
    setTimeout(remove, 5 * 60 * 1000); // In case the browser never reports the dialog closing.
    view.focus();
    view.print();
  };
  frame.srcdoc = markup;
  document.body.appendChild(frame);
}
