import DOMPurify from "dompurify";

// Teks soal rich: hanya format dasar, tanpa atribut apa pun.
const OPTIONS = {
  ALLOWED_TAGS: ["b", "strong", "i", "em", "u", "p", "div", "br", "h1", "h2", "h3", "ul", "ol", "li", "pre", "code", "blockquote", "span"],
  ALLOWED_ATTR: [],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

/** purify hanya diganti oleh test (DOMPurify di atas jsdom). */
export function sanitizeRichHtml(html: string, purify: Pick<typeof DOMPurify, "sanitize"> = DOMPurify): string {
  return String(purify.sanitize(String(html || ""), OPTIONS)).trim();
}
