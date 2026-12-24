import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { DialogHost } from "./components/dialogs";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";
import { applySettings } from "./types/prodi";

const root = ReactDOM.createRoot(document.getElementById("root")!);

// Nama prodi dan kelas harus sudah ada sebelum komponen apa pun dirender.
fetch("/api/settings")
  .then((res) => res.json())
  .then((body) => {
    applySettings(body.data);
    root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <DialogHost />
  </React.StrictMode>
    );
  })
  .catch(() => {
    root.render(<p role="alert" className="p-8 text-center text-sm">Portal tidak dapat menghubungi server. Muat ulang halaman.</p>);
  });
