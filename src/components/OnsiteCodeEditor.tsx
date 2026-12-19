import { useEffect, useRef } from "react";
import { basicSetup } from "codemirror";
import {
  Annotation,
  Compartment,
  EditorState,
  Transaction,
  type Extension,
} from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { oneDark } from "@codemirror/theme-one-dark";

export interface EditorInsertionDetail {
  lineStart: number;
  lineEnd: number;
  snippet: string;
}

interface OnsiteCodeEditorProps {
  value: string;
  language: string;
  onChange: (value: string) => void;
  onPaste: (chars: number, detail: EditorInsertionDetail) => void;
  onInsert: (addedChars: number, detail: EditorInsertionDetail) => void;
}

const externalSync = Annotation.define<boolean>();

// Language packages are runtime-selected by the question; dynamic import keeps them out of the initial /onsite payload.
async function loadLanguage(language: string): Promise<Extension> {
  switch (language) {
    case "go":
      return (await import("@codemirror/lang-go")).go();
    case "javascript":
      return (await import("@codemirror/lang-javascript")).javascript();
    case "typescript":
      return (await import("@codemirror/lang-javascript")).javascript({ typescript: true });
    case "python":
      return (await import("@codemirror/lang-python")).python();
    case "sql":
      return (await import("@codemirror/lang-sql")).sql();
    case "java":
      return (await import("@codemirror/lang-java")).java();
    case "cpp":
      return (await import("@codemirror/lang-cpp")).cpp();
    case "html":
      return (await import("@codemirror/lang-html")).html();
    case "css":
      return (await import("@codemirror/lang-css")).css();
    default:
      return [];
  }
}

export default function OnsiteCodeEditor({
  value,
  language,
  onChange,
  onPaste,
  onInsert,
}: OnsiteCodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const valueRef = useRef(value);
  const handlersRef = useRef({ onChange, onPaste, onInsert });

  valueRef.current = value;
  handlersRef.current = { onChange, onPaste, onInsert };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const languageCompartment = new Compartment();
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: valueRef.current,
        extensions: [
          basicSetup,
          oneDark,
          indentUnit.of("    "),
          EditorState.tabSize.of(4),
          keymap.of([indentWithTab]),
          EditorView.theme({
            "&": { height: "100%" },
            ".cm-scroller": {
              overflow: "auto",
              fontFamily: "JetBrains Mono, monospace",
            },
            ".cm-content": { padding: "12px 0" },
          }),
          languageCompartment.of([]),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            let changed = false;
            let pasteChars = 0;
            let pasteDetail: EditorInsertionDetail | null = null;
            let insertChars = 0;
            let insertDetail: EditorInsertionDetail | null = null;

            for (const tr of update.transactions) {
              if (tr.annotation(externalSync)) continue;
              changed = true;
              const isPaste = tr.isUserEvent("input.paste");
              tr.changes.iterChanges((_fromA, _toA, fromB, toB, inserted) => {
                const text = inserted.toString().replace(/\r\n?/g, "\n");
                const lineStart = update.state.doc.lineAt(fromB).number;
                const lineEnd = update.state.doc.lineAt(toB).number;
                const detail: EditorInsertionDetail = {
                  lineStart,
                  lineEnd,
                  snippet: text.slice(0, 300),
                };
                if (isPaste) {
                  pasteChars += text.length;
                  if (!pasteDetail) pasteDetail = detail;
                } else {
                  insertChars += text.length;
                  if (!insertDetail) insertDetail = detail;
                }
              });
            }

            if (!changed) return;
            handlersRef.current.onChange(update.state.doc.toString());
            if (pasteDetail && pasteChars > 0) {
              handlersRef.current.onPaste(pasteChars, pasteDetail);
            }
            if (insertDetail && insertChars > 0) {
              handlersRef.current.onInsert(insertChars, insertDetail);
            }
          }),
        ],
      }),
    });
    viewRef.current = view;

    let cancelled = false;
    void loadLanguage(language).then((extension) => {
      if (cancelled || viewRef.current !== view) return;
      view.dispatch({ effects: languageCompartment.reconfigure(extension) });
    });

    return () => {
      cancelled = true;
      viewRef.current = null;
      view.destroy();
    };
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value === current) return;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      annotations: [externalSync.of(true), Transaction.addToHistory.of(false)],
    });
  }, [value]);

  return <div ref={hostRef} className="h-full overflow-hidden" />;
}
