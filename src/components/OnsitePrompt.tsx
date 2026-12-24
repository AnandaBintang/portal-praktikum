import { useEffect, useRef } from "react";
import type { OnsitePromptFormat } from "../types/onsite";
import { sanitizeRichHtml } from "../utils/sanitizeHtml";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderMarkdownInline(value: string): string {
  return value
    .split(/(`[^`\n]+`)/g)
    .map((part) => {
      if (part.length >= 2 && part.startsWith("`") && part.endsWith("`")) {
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
      }
      return escapeHtml(part)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>")
        .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
    })
    .join("");
}

// ponytail: subset markdown (heading 1-3, bold, italic, kode, list, kutipan);
// ganti marked/markdown-it kalau butuh tabel, tautan, atau gambar.
export function renderMarkdownToHtml(markdown: string): string {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  let paragraph: string[] = [];
  let i = 0;

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    html.push(`<p>${paragraph.map((line) => renderMarkdownInline(line)).join("<br>")}</p>`);
    paragraph = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      flushParagraph();
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      i += 1;
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      html.push(`<h${level}>${renderMarkdownInline(heading[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(
          `<li>${renderMarkdownInline(lines[i].replace(/^\s*[-*]\s+/, "").trim())}</li>`
        );
        i += 1;
      }
      html.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      flushParagraph();
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(
          `<li>${renderMarkdownInline(lines[i].replace(/^\s*\d+[.)]\s+/, "").trim())}</li>`
        );
        i += 1;
      }
      html.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    if (trimmed.startsWith(">")) {
      flushParagraph();
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quote.push(renderMarkdownInline(lines[i].trim().replace(/^>\s?/, "")));
        i += 1;
      }
      html.push(`<blockquote>${quote.join("<br>")}</blockquote>`);
      continue;
    }

    paragraph.push(trimmed);
    i += 1;
  }

  flushParagraph();
  return html.join("");
}

export function OnsitePrompt({
  prompt,
  format,
  className = "",
}: {
  prompt: string;
  format?: OnsitePromptFormat;
  className?: string;
}) {
  const html = format === "rich" ? sanitizeRichHtml(prompt) : renderMarkdownToHtml(prompt);
  if (!html) return null;
  return (
    <div
      className={`onsite-prompt ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

// ponytail: contentEditable + execCommand; upgrade ke editor library kalau butuh
// undo/redo kompleks, tabel, atau embed media.
export function RichPromptEditor({
  value,
  onChange,
  placeholder = "Tulis teks soal di sini...",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = editorRef.current;
    if (!el || document.activeElement === el) return;
    const clean = sanitizeRichHtml(value || "");
    if (el.innerHTML !== clean) el.innerHTML = clean;
  }, [value]);

  const applyCommand = (command: string, arg?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, arg);
    onChange(el.innerHTML);
  };

  const toolbarButtons: Array<{
    label: string;
    title: string;
    command: string;
    arg?: string;
    className?: string;
  }> = [
    { label: "B", title: "Tebal", command: "bold", className: "font-extrabold" },
    { label: "I", title: "Miring", command: "italic", className: "italic" },
    { label: "U", title: "Garis bawah", command: "underline", className: "underline" },
    { label: "H3", title: "Judul kecil", command: "formatBlock", arg: "<h3>" },
    { label: "¶", title: "Paragraf", command: "formatBlock", arg: "<p>" },
    { label: "• List", title: "Daftar bullet", command: "insertUnorderedList" },
    { label: "1. List", title: "Daftar bernomor", command: "insertOrderedList" },
    { label: "</>", title: "Blok kode", command: "formatBlock", arg: "<pre>" },
  ];

  return (
    <div className="bg-white border border-slate-300 rounded-xl overflow-hidden focus-within:border-[#8a0b26]">
      <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 border-b border-slate-200 bg-slate-50">
        {toolbarButtons.map((button) => (
          <button
            key={button.title}
            type="button"
            title={button.title}
            aria-label={button.title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyCommand(button.command, button.arg)}
            className={`px-2 py-1 rounded-md border border-slate-200 bg-white text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer ${button.className || ""}`}
          >
            {button.label}
          </button>
        ))}
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Teks soal rich editor"
        data-placeholder={placeholder}
        onFocus={() => {
          document.execCommand("defaultParagraphSeparator", false, "p");
        }}
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text/plain");
          e.preventDefault();
          const safe = text
            .split(/\r?\n/)
            .map((line) => escapeHtml(line))
            .join("<br>");
          document.execCommand("insertHTML", false, safe);
          onChange(e.currentTarget.innerHTML);
        }}
        className="rich-prompt-editor onsite-prompt min-h-[96px] max-h-[240px] overflow-y-auto px-3 py-2.5 text-xs text-slate-900 leading-relaxed outline-none"
      />
    </div>
  );
}
