/** Dialog konfirmasi/isian dan toast dalam aplikasi (pengganti alert/confirm/prompt bawaan). */
import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

interface DialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface InputOptions {
  label: string;
  defaultValue?: string;
  type?: "text" | "number";
  min?: number;
  max?: number;
  required?: boolean;
}

interface DialogRequest extends DialogOptions {
  input?: InputOptions;
  resolve: (value: string | null) => void;
}

interface Toast {
  id: number;
  message: string;
}

let state: { dialog: DialogRequest | null; toasts: Toast[] } = { dialog: null, toasts: [] };
const listeners = new Set<() => void>();
const setState = (patch: Partial<typeof state>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const open = (request: Omit<DialogRequest, "resolve">) =>
  new Promise<string | null>((resolve) => {
    state.dialog?.resolve(null); // hanya satu dialog; yang lama dianggap dibatalkan
    setState({ dialog: { ...request, resolve } });
  });

export const confirmDialog = async (options: DialogOptions) => (await open(options)) !== null;

/** null bila dibatalkan. */
export const promptDialog = (options: DialogOptions & { input: InputOptions }) => open(options);

let toastId = 0;
export function notify(message: string) {
  const id = ++toastId;
  setState({ toasts: [...state.toasts, { id, message }] });
  setTimeout(() => setState({ toasts: state.toasts.filter((t) => t.id !== id) }), 6000);
}

const Dialog: React.FC<{ request: DialogRequest }> = ({ request }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close(); // selagi masih di dokumen, agar fokus kembali ke pemicu
  }, []);
  const settle = (value: string | null) => {
    setState({ dialog: null });
    request.resolve(value);
  };
  const { input } = request;
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        settle(null);
      }}
      onClose={(e) => {
        if (!e.currentTarget.open) settle(null);
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 p-0 shadow-2xl backdrop:bg-slate-900/50"
    >
      <form
        className="p-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          settle(input ? String(new FormData(e.currentTarget).get("value") ?? "") : "");
        }}
      >
        <h2 id="dialog-title" className="font-display font-bold text-base text-slate-900">{request.title}</h2>
        <p className="text-sm text-slate-600 whitespace-pre-line">{request.message}</p>
        {input && (
          <label className="block text-xs font-semibold text-slate-700">
            {input.label}
            <input
              name="value"
              autoFocus
              type={input.type ?? "text"}
              defaultValue={input.defaultValue}
              min={input.min}
              max={input.max}
              required={input.required}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            autoFocus={!input}
            onClick={() => settle(null)}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${request.danger ? "bg-rose-700 hover:bg-rose-800" : "bg-[#8a0b26] hover:bg-[#70091f]"}`}
          >
            {request.confirmLabel ?? "Lanjutkan"}
          </button>
        </div>
      </form>
    </dialog>
  );
};

export const DialogHost: React.FC = () => {
  const { dialog, toasts } = useSyncExternalStore(subscribe, () => state);
  const toastRef = useRef<HTMLDivElement>(null);
  // Popover masuk ke top layer lagi tiap ada toast, sehingga tampil di atas modal.
  useEffect(() => {
    const el = toastRef.current;
    if (!el) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts]);
  return (
    <>
      {dialog && <Dialog key={`${dialog.title}|${dialog.message}`} request={dialog} />}
      <div
        ref={toastRef}
        popover="manual"
        className="fixed inset-auto bottom-4 right-4 m-0 border-0 bg-transparent p-0 overflow-visible [&:popover-open]:flex flex-col gap-2 max-w-sm"
      >
        {toasts.map((t) => (
          <div key={t.id} role="alert" className="rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold px-4 py-3 shadow-lg">
            {t.message}
          </div>
        ))}
      </div>
    </>
  );
};
