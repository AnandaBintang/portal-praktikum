import React from "react";

/** Galat render tidak boleh menyisakan layar putih. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="m-6 rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center space-y-3">
        <p className="font-display font-bold text-slate-900">Tampilan ini gagal dimuat.</p>
        <p className="text-sm text-slate-600">Data Anda yang sudah tersimpan di server aman. Muat ulang halaman untuk melanjutkan.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-xl bg-[#8a0b26] text-white text-xs font-bold cursor-pointer"
        >
          Muat ulang
        </button>
      </div>
    );
  }
}
