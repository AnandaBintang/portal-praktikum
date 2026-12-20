import { useEffect, useRef, useState, type FormEvent } from "react";
import { Play, Stop } from "@phosphor-icons/react";

type TerminalStatus = "idle" | "connecting" | "building" | "running" | "exited" | "error";

interface TerminalExit {
  phase?: "build" | "run";
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  idleTimedOut: boolean;
  memoryExceeded: boolean;
  outputLimitExceeded: boolean;
  stopped: boolean;
  durationMs?: number;
}

interface OnsiteTerminalProps {
  attemptId: string;
  attemptToken: string;
  questionId: string;
  code: string;
  disabled?: boolean;
}

const MAX_TERMINAL_OUTPUT = 65536;

function statusLabel(status: TerminalStatus): string {
  switch (status) {
    case "connecting":
      return "Menghubungkan...";
    case "building":
      return "Menyusun...";
    case "running":
      return "Berjalan";
    case "exited":
      return "Selesai";
    case "error":
      return "Error";
    default:
      return "Siap";
  }
}

function exitLabel(exit: TerminalExit): string {
  if (exit.stopped) return "Dihentikan";
  if (exit.idleTimedOut) return "Idle timeout";
  if (exit.timedOut) return "Timeout";
  if (exit.memoryExceeded) return "Memori terlampaui";
  if (exit.outputLimitExceeded) return "Output terlalu panjang";
  if (exit.exitCode === 0) return "Selesai";
  if (exit.phase === "build") return `Gagal build (exit ${exit.exitCode ?? "-"})`;
  return `Error (exit ${exit.exitCode ?? "-"})`;
}

function isSuccessfulExit(exit: TerminalExit): boolean {
  return (
    exit.exitCode === 0 &&
    !exit.timedOut &&
    !exit.idleTimedOut &&
    !exit.memoryExceeded &&
    !exit.outputLimitExceeded &&
    !exit.stopped
  );
}

export default function OnsiteTerminal({
  attemptId,
  attemptToken,
  questionId,
  code,
  disabled = false,
}: OnsiteTerminalProps) {
  const [status, setStatus] = useState<TerminalStatus>("idle");
  const [output, setOutput] = useState("");
  const [error, setError] = useState("");
  const [exit, setExit] = useState<TerminalExit | null>(null);
  const [input, setInput] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const statusRef = useRef<TerminalStatus>("idle");
  const outputRef = useRef<HTMLPreElement | null>(null);

  const updateStatus = (next: TerminalStatus) => {
    statusRef.current = next;
    setStatus(next);
  };

  const detachSocket = (sendStop: boolean) => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (!ws) return;
    if (sendStop && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "stop" }));
      } catch {
        // koneksi mungkin sudah tertutup
      }
    }
    try {
      ws.close();
    } catch {
      // abaikan
    }
  };

  useEffect(() => {
    return () => {
      detachSocket(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!disabled) return;
    detachSocket(true);
    if (
      statusRef.current === "connecting" ||
      statusRef.current === "building" ||
      statusRef.current === "running"
    ) {
      updateStatus("idle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [output]);

  const isActive = status === "connecting" || status === "building" || status === "running";
  const canInput = status === "building" || status === "running";

  const handleStart = () => {
    if (disabled || isActive) return;
    if (!code.trim()) {
      setError("Kode masih kosong.");
      updateStatus("error");
      return;
    }
    detachSocket(true);
    setOutput("");
    setError("");
    setExit(null);
    setInput("");
    updateStatus("connecting");

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${protocol}//${window.location.host}/api/onsite/terminal`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      ws.send(JSON.stringify({ type: "start", attemptId, attemptToken, questionId, code }));
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const type = payload.type;
      if (type === "state") {
        if (payload.state === "building") updateStatus("building");
        else if (payload.state === "running") updateStatus("running");
        return;
      }
      if (type === "output") {
        if (typeof payload.data === "string" && payload.data) {
          setOutput((prev) => (prev + payload.data).slice(-MAX_TERMINAL_OUTPUT));
        }
        return;
      }
      if (type === "exit") {
        const nextExit: TerminalExit = {
          phase: payload.phase === "build" ? "build" : "run",
          exitCode: typeof payload.exitCode === "number" ? payload.exitCode : null,
          signal: typeof payload.signal === "string" ? payload.signal : null,
          timedOut: Boolean(payload.timedOut),
          idleTimedOut: Boolean(payload.idleTimedOut),
          memoryExceeded: Boolean(payload.memoryExceeded),
          outputLimitExceeded: Boolean(payload.outputLimitExceeded),
          stopped: Boolean(payload.stopped),
          durationMs: typeof payload.durationMs === "number" ? payload.durationMs : undefined,
        };
        setExit(nextExit);
        setError("");
        updateStatus("exited");
        wsRef.current = null;
        try {
          ws.close();
        } catch {
          // abaikan
        }
        return;
      }
      if (type === "error") {
        setError(typeof payload.message === "string" ? payload.message : "Terjadi kesalahan terminal.");
        updateStatus("error");
        wsRef.current = null;
        try {
          ws.close();
        } catch {
          // abaikan
        }
      }
    };

    ws.onerror = () => {
      if (wsRef.current !== ws) return;
      setError("Koneksi terminal gagal.");
      updateStatus("error");
      wsRef.current = null;
      try {
        ws.close();
      } catch {
        // abaikan
      }
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      if (
        statusRef.current === "connecting" ||
        statusRef.current === "building" ||
        statusRef.current === "running"
      ) {
        setError("Koneksi terminal terputus.");
        updateStatus("error");
      }
    };
  };

  const handleStop = () => {
    const ws = wsRef.current;
    if (!ws) return;
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "stop" }));
      } catch {
        // abaikan
      }
      return;
    }
    if (ws.readyState === WebSocket.CONNECTING) {
      wsRef.current = null;
      try {
        ws.close();
      } catch {
        // abaikan
      }
      updateStatus("idle");
    }
  };

  const handleInputSubmit = (e: FormEvent) => {
    e.preventDefault();
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError("Terminal belum siap.");
      return;
    }
    try {
      ws.send(JSON.stringify({ type: "stdin", data: input }));
      if (input) {
        setOutput((prev) => (prev + input + "\n").slice(-MAX_TERMINAL_OUTPUT));
      }
      setInput("");
    } catch {
      setError("Gagal mengirim input.");
    }
  };

  const badgeClass = exit
    ? isSuccessfulExit(exit)
      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
      : "bg-rose-50 border-rose-200 text-rose-700"
    : status === "error"
      ? "bg-rose-50 border-rose-200 text-rose-700"
      : status === "running"
        ? "bg-sky-50 border-sky-200 text-sky-700"
        : "bg-slate-50 border-slate-200 text-slate-600";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono font-bold text-slate-500">TERMINAL GO</span>
          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold ${badgeClass}`}>
            {exit ? exitLabel(exit) : statusLabel(status)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isActive ? (
            <button
              type="button"
              onClick={handleStop}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
            >
              <Stop size={12} weight="fill" />
              Hentikan
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStart}
              disabled={disabled}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1"
            >
              <Play size={12} weight="fill" />
              {exit || error || status === "exited" ? "Jalankan Lagi" : "Mulai Terminal"}
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
        <pre
          ref={outputRef}
          className="h-52 overflow-auto p-3 text-[11px] leading-relaxed font-mono text-slate-100 whitespace-pre-wrap break-words"
        >
          {output || (isActive ? "Menunggu output..." : "Belum ada output. Klik Mulai Terminal untuk menjalankan kode.")}
        </pre>
      </div>

      <form onSubmit={handleInputSubmit} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={!canInput}
          placeholder={canInput ? "Ketik input lalu Enter..." : "Input aktif saat program berjalan"}
          className="flex-1 min-w-0 bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono outline-none focus:border-[#8a0b26] disabled:bg-slate-100 disabled:text-slate-400"
        />
        <button
          type="submit"
          disabled={!canInput}
          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer"
        >
          Kirim
        </button>
      </form>

      {error && <p className="text-[11px] text-rose-700">{error}</p>}
      {exit && (
        <p className="text-[10px] font-mono text-slate-500">
          {exit.phase === "build" ? "Build" : "Program"} · exit {exit.exitCode ?? "-"}
          {exit.signal ? ` · sinyal ${exit.signal}` : ""}
          {typeof exit.durationMs === "number" ? ` · ${exit.durationMs} ms` : ""}
        </p>
      )}
    </div>
  );
}
