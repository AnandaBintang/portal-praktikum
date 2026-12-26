/**
 * Runner eksekusi kode Go untuk auto-grade output asesmen onsite.
 * Mode:
 *  - local: Mac/dev, go build + jalankan binary langsung (bukan sandbox). Ditolak saat production.
 *  - bwrap: VPS Linux, eksekusi di bubblewrap sandbox (fail-closed) dengan batas proses, CPU, dan berkas.
 *  - disabled: tidak ada eksekusi kode.
 * Build dan run memakai antrean ber-concurrency (ONSITE_RUNNER_CONCURRENCY, bawaan 2); antrean penuh
 * dijawab "runner sibuk".
 * ponytail: RLIMIT_NPROC dihitung per UID host, jadi jalankan portal sebagai user khusus agar fork bomb
 * hanya menghabiskan jatah user itu.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { createRunLimiter, numberEnv, RunnerBusyError } from "./runnerLimits.js";

export class RunnerUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "RunnerUnavailableError";
    this.code = "RUNNER_UNAVAILABLE";
  }
}

const DEFAULT_RUN_TIMEOUT_MS = 5000;
const DEFAULT_BUILD_TIMEOUT_MS = 20000;
const DEFAULT_INTERACTIVE_TIMEOUT_MS = 90000;
const DEFAULT_INTERACTIVE_IDLE_TIMEOUT_MS = 30000;
const DEFAULT_MAX_INTERACTIVE_SESSIONS = 2;
const MAX_INTERACTIVE_PENDING_INPUT_BYTES = 65536;
const DEFAULT_MEMORY_LIMIT_MB = 256;
const DEFAULT_OUTPUT_LIMIT_BYTES = 65536;
const SANDBOX_WORKDIR = "/work";
const CACHE_SEED_VERSION = "v1";

function isExecutable(file) {
  try {
    return fs.statSync(file).isFile() && fs.accessSync(file, fs.constants.X_OK) === undefined;
  } catch {
    return false;
  }
}

function resolveExecutable(preferred, extraCandidates = []) {
  const name = String(preferred || "").trim();
  if (!name) return null;
  if (name.includes(path.sep)) return isExecutable(name) ? name : null;
  const dirs = [
    ...String(process.env.PATH || "").split(path.delimiter).filter(Boolean),
    ...extraCandidates,
  ];
  for (const dir of dirs) {
    const candidate = path.join(dir, name);
    if (isExecutable(candidate)) return candidate;
  }
  return null;
}

function resolveGoInfo() {
  const configured = process.env.ONSITE_GO_BIN || process.env.GO_BIN || "go";
  const bin = resolveExecutable(configured, [
    "/opt/homebrew/bin",
    "/usr/local/go/bin",
    "/usr/local/bin",
    "/usr/bin",
  ]);
  if (!bin) {
    throw new RunnerUnavailableError(`Binary Go tidak ditemukan (${configured}).`);
  }
  let realBin = bin;
  try {
    realBin = fs.realpathSync(bin);
  } catch {
    // gunakan path asli
  }
  const binDir = path.dirname(realBin);
  const goRoot = path.basename(binDir) === "bin" ? path.dirname(binDir) : null;
  return { bin, realBin, binDir, goRoot };
}

function resolveBwrapBin() {
  const configured = process.env.ONSITE_BWRAP_BIN || process.env.BWRAP_BIN || "bwrap";
  const bin = resolveExecutable(configured, ["/usr/bin", "/bin", "/usr/local/bin"]);
  if (!bin) {
    throw new RunnerUnavailableError(`bwrap tidak ditemukan (${configured}).`);
  }
  return bin;
}

const KNOWN_MODES = new Set(["local", "bwrap", "disabled"]);

function resolveRunnerMode(env = process.env, platform = process.platform) {
  const configured = String(env.ONSITE_RUNNER_MODE || "").trim().toLowerCase();
  if (configured) return configured;
  return platform === "darwin" ? "local" : "bwrap";
}

/** Pesan galat bila konfigurasi runner tidak boleh dipakai (production tanpa sandbox), atau null. */
export function runnerConfigProblem(env = process.env, platform = process.platform) {
  if (env.NODE_ENV !== "production") return null;
  const mode = resolveRunnerMode(env, platform);
  if (mode === "bwrap" || mode === "disabled") return null;
  return KNOWN_MODES.has(mode)
    ? `Mode runner "${mode}" menjalankan kode mahasiswa tanpa sandbox dan ditolak di production. Set ONSITE_RUNNER_MODE=bwrap (Linux) atau disabled.`
    : `ONSITE_RUNNER_MODE tidak dikenal: ${mode}. Set ke bwrap (Linux) atau disabled.`;
}

/** Ringkasan runner untuk log awal: mode aktif dan kesiapan toolchain. Tidak pernah melempar. */
export async function runnerSelfCheck() {
  const mode = resolveRunnerMode();
  const label = { local: "local (TANPA sandbox, hanya untuk dev)", bwrap: "bwrap (sandbox)", disabled: "disabled (kode tidak dijalankan)" }[mode] || `${mode} (tidak dikenal)`;
  const lines = [`Runner Go: mode=${label}`];
  if (mode === "local" || mode === "bwrap") {
    try {
      resolveGoInfo();
      if (mode === "bwrap") await ensureBwrapUsable(resolveBwrapBin());
    } catch (err) {
      lines.push(`PERINGATAN runner: ${err.message}. Run kode akan gagal tertutup (503) sampai diperbaiki.`);
    }
  }
  return lines;
}

/** Bungkus perintah agar batas proses, CPU, dan ukuran berkas ditegakkan shell sebelum program berjalan. */
export function limitedCommand(command, args, { procs = 0, cpuSeconds, fileBytes }) {
  // ulimit -f memakai blok 512 byte (dash) atau 1024 byte (bash); dibulatkan ke 1024 sehingga batas
  // efektif paling longgar sama dengan yang diminta. Gagal memasang batas = gagal tertutup (exit 125).
  const script =
    '[ "$1" = 0 ] || ulimit -u "$1" || exit 125; ulimit -t "$2" && ulimit -f "$3" && ulimit -c 0 || exit 125; shift 3; exec "$@"';
  return {
    command: "/bin/sh",
    args: [
      "-c",
      script,
      "sh",
      String(procs),
      String(Math.ceil(cpuSeconds)),
      String(Math.ceil(fileBytes / 1024)),
      command,
      ...args,
    ],
  };
}

async function ensureBwrapUsable(bwrapBin) {
  await new Promise((resolve, reject) => {
    execFile(
      bwrapBin,
      ["--unshare-all", "--die-with-parent", "--ro-bind", "/", "/", "--", "/bin/true"],
      { timeout: 3000 },
      (err, _stdout, stderr) => {
        if (err) {
          reject(
            new RunnerUnavailableError(
              `bwrap tidak dapat dijalankan: ${String(stderr || err.message).trim().slice(0, 200)}`
            )
          );
          return;
        }
        resolve();
      }
    );
  });
}

function bwrapSystemArgs(goRoot) {
  const args = [
    "--unshare-all",
    "--die-with-parent",
    "--new-session",
    "--clearenv",
    "--proc",
    "/proc",
    "--dev",
    "/dev",
    "--tmpfs",
    "/tmp",
  ];
  const mounts = ["/usr", "/bin", "/lib", "/lib64"];
  for (const dir of mounts) {
    if (!fs.existsSync(dir)) continue;
    let real = dir;
    try {
      real = fs.realpathSync(dir);
    } catch {
      // fallback ke path semula
    }
    args.push("--ro-bind", real, dir);
  }
  if (fs.existsSync("/etc/ld.so.cache")) {
    args.push("--ro-bind", "/etc/ld.so.cache", "/etc/ld.so.cache");
  }
  if (
    goRoot &&
    !mounts.some((dir) => goRoot === dir || goRoot.startsWith(`${dir}/`))
  ) {
    args.push("--ro-bind", goRoot, goRoot);
  }
  return args;
}

function workEnv(goInfo, rootDir, forSandbox) {
  const p = (rel) => (forSandbox ? path.posix.join(SANDBOX_WORKDIR, rel) : path.join(rootDir, rel));
  return {
    PATH: [goInfo.binDir, "/usr/bin", "/bin"].join(path.delimiter),
    HOME: p(".home"),
    TMPDIR: p(".tmp"),
    GOCACHE: p(".gocache"),
    GOPATH: p(".gopath"),
    GOTMPDIR: p(".gotmp"),
    GOMAXPROCS: "1",
    GOMEMLIMIT: "192MiB",
    GOFLAGS: "-p=1",
    CGO_ENABLED: "0",
    GO111MODULE: "off",
    GOTOOLCHAIN: "local",
    GOPROXY: "off",
    LANG: "C.UTF-8",
    ...(goInfo.goRoot ? { GOROOT: goInfo.goRoot } : {}),
  };
}

function prepareWorkDir(tmpDir) {
  for (const name of [".home", ".tmp", ".gocache", ".gopath", ".gotmp"]) {
    fs.mkdirSync(path.join(tmpDir, name), { recursive: true });
  }
}

function seedCacheDir() {
  return (
    process.env.ONSITE_GO_CACHE_SEED_DIR ||
    path.join(os.tmpdir(), `onsite-go-cache-seed-${CACHE_SEED_VERSION}`)
  );
}

function dirHasFiles(dir) {
  try {
    return fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}

async function ensureSeedCache(goInfo) {
  const seedDir = seedCacheDir();
  if (dirHasFiles(seedDir)) return seedDir;
  const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "onsite-go-seed-"));
  try {
    for (const name of [".home", ".tmp", ".gocache", ".gopath", ".gotmp"]) {
      fs.mkdirSync(path.join(buildDir, name), { recursive: true });
    }
    fs.writeFileSync(path.join(buildDir, "main.go"), "package main\nfunc main() {}\n", "utf8");
    const env = workEnv(goInfo, buildDir, false);
    const buildTimeout = numberEnv("ONSITE_RUNNER_BUILD_TIMEOUT_MS", DEFAULT_BUILD_TIMEOUT_MS);
    await new Promise((resolve, reject) => {
      execFile(
        goInfo.realBin,
        ["build", "-o", "program", "main.go"],
        { cwd: buildDir, env, timeout: buildTimeout, maxBuffer: 1024 * 1024 },
        (err) => (err ? reject(err) : resolve())
      );
    });
    const builtCache = path.join(buildDir, ".gocache");
    fs.rmSync(seedDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(seedDir), { recursive: true });
    fs.cpSync(builtCache, seedDir, { recursive: true });
    return seedDir;
  } catch (err) {
    console.warn("[onsite] gagal menyiapkan seed cache Go:", err.message);
    return null;
  } finally {
    fs.rmSync(buildDir, { recursive: true, force: true });
  }
}

function processTreeRssKb(rootPid) {
  if (!rootPid || !fs.existsSync("/proc")) return 0;
  let entries;
  try {
    entries = fs.readdirSync("/proc");
  } catch {
    return 0;
  }
  const parents = new Map();
  const rss = new Map();
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const pid = Number(entry);
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
      const close = stat.lastIndexOf(")");
      if (close === -1) continue;
      const fields = stat.slice(close + 2).split(" ");
      parents.set(pid, Number(fields[1]));
      const status = fs.readFileSync(`/proc/${pid}/status`, "utf8");
      const m = status.match(/^VmRSS:\s+(\d+)\s+kB/m);
      if (m) rss.set(pid, Number(m[1]));
    } catch {
      // proses sudah selesai
    }
  }
  const children = new Map();
  for (const [pid, ppid] of parents) {
    if (!children.has(ppid)) children.set(ppid, []);
    children.get(ppid).push(pid);
  }
  let total = 0;
  const stack = [rootPid];
  const seen = new Set();
  while (stack.length > 0) {
    const pid = stack.pop();
    if (seen.has(pid)) continue;
    seen.add(pid);
    total += rss.get(pid) || 0;
    for (const childPid of children.get(pid) || []) stack.push(childPid);
  }
  return total;
}

function runChild({
  command,
  args,
  cwd,
  env,
  stdin = "",
  timeoutMs,
  idleTimeoutMs = 0,
  watchdogMemoryKb = 0,
  keepStdinOpen = false,
  onChunk = null,
  onControl = null,
}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env,
        stdio: ["pipe", "pipe", "pipe"],
        detached: true,
      });
    } catch (err) {
      reject(err);
      return;
    }
    const outputLimit = numberEnv(
      "ONSITE_RUNNER_OUTPUT_LIMIT_BYTES",
      DEFAULT_OUTPUT_LIMIT_BYTES
    );
    let stdout = "";
    let stderr = "";
    let outputBytes = 0;
    let timedOut = false;
    let idleTimedOut = false;
    let outputLimitExceeded = false;
    let memoryExceeded = false;
    let settled = false;
    let timer = null;
    let idleTimer = null;
    let watchdog = null;

    const killTree = (signal = "SIGKILL") => {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, signal);
      } catch {
        try {
          child.kill(signal);
        } catch {
          // abaikan
        }
      }
    };
    const resetIdleTimer = () => {
      if (idleTimeoutMs <= 0 || settled) return;
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        idleTimedOut = true;
        killTree();
      }, idleTimeoutMs);
    };
    const control = {
      write(data) {
        if (settled || !child.stdin || child.stdin.destroyed || !child.stdin.writable) {
          return false;
        }
        resetIdleTimer();
        try {
          child.stdin.write(String(data));
          return true;
        } catch {
          return false;
        }
      },
      kill(signal = "SIGKILL") {
        killTree(signal);
      },
    };
    const append = (chunk, isStderr) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const remaining = outputLimit - outputBytes;
      if (remaining <= 0) {
        outputLimitExceeded = true;
        killTree();
        return;
      }
      const part = buf.length > remaining ? buf.subarray(0, remaining) : buf;
      outputBytes += part.length;
      const text = part.toString("utf8");
      if (isStderr) stderr += text;
      else stdout += text;
      if (onChunk && part.length > 0) {
        try {
          onChunk(isStderr ? "stderr" : "stdout", text);
        } catch {
          // abaikan error observer
        }
      }
      if (buf.length > remaining) outputLimitExceeded = true;
      if (outputLimitExceeded && child.pid) killTree();
    };
    const cleanup = () => {
      clearTimeout(timer);
      clearTimeout(idleTimer);
      clearInterval(watchdog);
    };

    child.stdout.on("data", (chunk) => append(chunk, false));
    child.stderr.on("data", (chunk) => append(chunk, true));
    if (child.stdin) {
      child.stdin.on("error", () => {});
      if (keepStdinOpen) {
        if (stdin) control.write(stdin);
      } else {
        child.stdin.end(stdin);
      }
    }
    timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);
    resetIdleTimer();
    if (watchdogMemoryKb > 0 && process.platform === "linux") {
      watchdog = setInterval(() => {
        if (processTreeRssKb(child.pid) > watchdogMemoryKb) {
          memoryExceeded = true;
          killTree();
        }
      }, 50);
    }
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        exitCode: code,
        signal,
        timedOut,
        idleTimedOut,
        outputLimitExceeded,
        memoryExceeded,
        stdout,
        stderr,
      });
    });
    if (onControl) {
      try {
        onControl(control);
      } catch {
        // abaikan error observer
      }
    }
  });
}

function bwrapEnvArgs(env) {
  const args = [];
  for (const [key, value] of Object.entries(env)) {
    args.push("--setenv", key, String(value));
  }
  return args;
}

function hasBwrapSetupError(stderr) {
  return /^\s*bwrap:/m.test(String(stderr || ""));
}

async function runPhase({
  mode,
  command,
  args,
  cwd,
  env,
  stdin = "",
  timeoutMs,
  idleTimeoutMs = 0,
  keepStdinOpen = false,
  onChunk = null,
  onControl = null,
  bwrapBin = null,
  tmpDir = null,
  goRoot = null,
  sandboxWorkBind = null,
  sandboxEnv = null,
  watchdogMemoryKb = 0,
  limits = null,
}) {
  let finalCommand = command;
  let finalArgs = args;
  let finalEnv = env;
  if (mode === "bwrap") {
    const inner = limits ? limitedCommand(command, args, limits) : { command, args };
    finalArgs = [
      ...bwrapSystemArgs(goRoot),
      ...sandboxWorkBind,
      "--chdir",
      SANDBOX_WORKDIR,
      ...bwrapEnvArgs(sandboxEnv),
      "--",
      inner.command,
      ...inner.args,
    ];
    finalCommand = bwrapBin;
    finalEnv = { PATH: "/usr/bin:/bin" };
  }
  let result;
  try {
    result = await runChild({
      command: finalCommand,
      args: finalArgs,
      cwd,
      env: finalEnv,
      stdin,
      timeoutMs,
      idleTimeoutMs,
      keepStdinOpen,
      onChunk,
      onControl,
      watchdogMemoryKb,
    });
  } catch (err) {
    if (err?.code === "ENOENT") {
      throw new RunnerUnavailableError(`Runner tidak tersedia: ${err.message}`);
    }
    throw err;
  }
  if (mode === "bwrap" && result.exitCode !== 0 && hasBwrapSetupError(result.stderr)) {
    throw new RunnerUnavailableError(
      `bwrap gagal: ${result.stderr.trim().slice(0, 300)}`
    );
  }
  return result;
}

async function prepareWorkspace({ code }) {
  const mode = resolveRunnerMode();
  if (mode === "disabled") {
    throw new RunnerUnavailableError("Runner dinonaktifkan (ONSITE_RUNNER_MODE=disabled).");
  }
  if (mode !== "local" && mode !== "bwrap") {
    throw new RunnerUnavailableError(`ONSITE_RUNNER_MODE tidak dikenal: ${mode}`);
  }
  const goInfo = resolveGoInfo();
  let bwrapBin = null;
  if (mode === "bwrap") {
    bwrapBin = resolveBwrapBin();
    await ensureBwrapUsable(bwrapBin);
  }

  const buildTimeoutMs = numberEnv(
    "ONSITE_RUNNER_BUILD_TIMEOUT_MS",
    DEFAULT_BUILD_TIMEOUT_MS
  );
  const runTimeoutMs = numberEnv("ONSITE_RUNNER_TIMEOUT_MS", DEFAULT_RUN_TIMEOUT_MS);
  const interactiveTimeoutMs = numberEnv(
    "ONSITE_RUNNER_INTERACTIVE_TIMEOUT_MS",
    DEFAULT_INTERACTIVE_TIMEOUT_MS
  );
  const interactiveIdleTimeoutMs = numberEnv(
    "ONSITE_RUNNER_IDLE_TIMEOUT_MS",
    DEFAULT_INTERACTIVE_IDLE_TIMEOUT_MS
  );
  const memoryLimitMb = numberEnv(
    "ONSITE_RUNNER_MEMORY_LIMIT_MB",
    DEFAULT_MEMORY_LIMIT_MB
  );
  const seedDir = await ensureSeedCache(goInfo);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "onsite-go-run-"));
  try {
    prepareWorkDir(tmpDir);
    if (seedDir) {
      try {
        fs.cpSync(seedDir, path.join(tmpDir, ".gocache"), { recursive: true });
      } catch (err) {
        console.warn("[onsite] gagal menyalin seed cache Go:", err.message);
      }
    }
    fs.writeFileSync(path.join(tmpDir, "main.go"), String(code || ""), "utf8");
    return {
      mode,
      goInfo,
      bwrapBin,
      buildTimeoutMs,
      runTimeoutMs,
      interactiveTimeoutMs,
      interactiveIdleTimeoutMs,
      memoryLimitMb,
      tmpDir,
      localEnv: workEnv(goInfo, tmpDir, false),
      sandboxBuildEnv: workEnv(goInfo, tmpDir, true),
      buildBind: ["--bind", tmpDir, SANDBOX_WORKDIR],
    };
  } catch (err) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw err;
  }
}

function cleanupWorkspace(workspace) {
  if (workspace?.tmpDir) {
    fs.rmSync(workspace.tmpDir, { recursive: true, force: true });
  }
}

function buildWorkspace(workspace, options = {}) {
  return runPhase({
    mode: workspace.mode,
    command: workspace.goInfo.realBin,
    args: ["build", "-o", "program", "main.go"],
    cwd: workspace.tmpDir,
    env: workspace.localEnv,
    timeoutMs: workspace.buildTimeoutMs,
    bwrapBin: workspace.bwrapBin,
    tmpDir: workspace.tmpDir,
    goRoot: workspace.goInfo.goRoot,
    sandboxWorkBind: workspace.buildBind,
    sandboxEnv: workspace.sandboxBuildEnv,
    watchdogMemoryKb: workspace.memoryLimitMb * 1024,
    limits: {
      procs: numberEnv("ONSITE_RUNNER_BUILD_MAX_PROCS", 1024),
      cpuSeconds: numberEnv("ONSITE_RUNNER_BUILD_CPU_SECONDS", 60),
      fileBytes: numberEnv("ONSITE_RUNNER_BUILD_MAX_FILE_MB", 128) * 1024 * 1024,
    },
    onChunk: options.onChunk || null,
    onControl: options.onControl || null,
  });
}

function runWorkspace(
  workspace,
  {
    stdin = "",
    keepStdinOpen = false,
    timeoutMs = workspace.runTimeoutMs,
    idleTimeoutMs = 0,
    onChunk = null,
    onControl = null,
  } = {}
) {
  if (workspace.mode === "bwrap") {
    return runPhase({
      mode: "bwrap",
      command: `${SANDBOX_WORKDIR}/program`,
      args: [],
      cwd: workspace.tmpDir,
      env: {},
      stdin,
      timeoutMs,
      idleTimeoutMs,
      keepStdinOpen,
      onChunk,
      onControl,
      bwrapBin: workspace.bwrapBin,
      tmpDir: workspace.tmpDir,
      goRoot: workspace.goInfo.goRoot,
      sandboxWorkBind: ["--ro-bind", workspace.tmpDir, SANDBOX_WORKDIR],
      sandboxEnv: { HOME: "/tmp", TMPDIR: "/tmp", LANG: "C.UTF-8" },
      watchdogMemoryKb: workspace.memoryLimitMb * 1024,
      limits: {
        procs: numberEnv("ONSITE_RUNNER_MAX_PROCS", 256),
        cpuSeconds: timeoutMs / 1000 + 2,
        fileBytes: numberEnv("ONSITE_RUNNER_MAX_FILE_MB", 16) * 1024 * 1024,
      },
    });
  }
  return runPhase({
    mode: "local",
    command: path.join(workspace.tmpDir, "program"),
    args: [],
    cwd: workspace.tmpDir,
    env: {
      HOME: workspace.localEnv.HOME,
      TMPDIR: workspace.localEnv.TMPDIR,
      LANG: "C.UTF-8",
    },
    stdin,
    timeoutMs,
    idleTimeoutMs,
    keepStdinOpen,
    onChunk,
    onControl,
    watchdogMemoryKb: workspace.memoryLimitMb * 1024,
  });
}

function isBuildFailure(result) {
  return Boolean(
    result.timedOut ||
      result.idleTimedOut ||
      result.memoryExceeded ||
      result.outputLimitExceeded ||
      result.exitCode !== 0
  );
}

function exitFields(result) {
  return {
    exitCode: result.exitCode ?? null,
    signal: result.signal ?? null,
    timedOut: Boolean(result.timedOut),
    idleTimedOut: Boolean(result.idleTimedOut),
    memoryExceeded: Boolean(result.memoryExceeded),
    outputLimitExceeded: Boolean(result.outputLimitExceeded),
  };
}

const runnerQueueOptions = () => ({
  concurrency: numberEnv("ONSITE_RUNNER_CONCURRENCY", 2),
  maxQueue: numberEnv("ONSITE_RUNNER_MAX_QUEUE", 20),
});
const buildLimiter = createRunLimiter(runnerQueueOptions());
const runLimiter = createRunLimiter(runnerQueueOptions());

const serializeBuild = (task) => buildLimiter.run(task);

async function executeGoProgram({ code, stdin = "" }) {
  const workspace = await prepareWorkspace({ code });
  try {
    const buildResult = await serializeBuild(() => buildWorkspace(workspace));
    if (isBuildFailure(buildResult)) return buildResult;
    return await runWorkspace(workspace, {
      stdin,
      timeoutMs: workspace.runTimeoutMs,
    });
  } finally {
    cleanupWorkspace(workspace);
  }
}

export async function buildGoProgram({ code }) {
  const workspace = await prepareWorkspace({ code });
  try {
    return await serializeBuild(() => buildWorkspace(workspace));
  } finally {
    cleanupWorkspace(workspace);
  }
}

export function runGoProgram(options) {
  return runLimiter.run(() => executeGoProgram(options));
}

let activeInteractiveSessions = 0;

export function startInteractiveGoProgram({ code, onEvent }) {
  const maxSessions = numberEnv(
    "ONSITE_RUNNER_MAX_SESSIONS",
    DEFAULT_MAX_INTERACTIVE_SESSIONS
  );
  const emit = (event) => {
    try {
      onEvent?.(event);
    } catch {
      // abaikan error observer
    }
  };

  if (activeInteractiveSessions >= maxSessions) {
    queueMicrotask(() =>
      emit({
        type: "error",
        message: new RunnerBusyError("Runner sedang sibuk: terlalu banyak sesi terminal aktif. Coba lagi sebentar.").message,
      })
    );
    return {
      write: () => false,
      stop: () => {},
      isRunning: () => false,
    };
  }

  activeInteractiveSessions += 1;
  const startedAt = Date.now();
  let finished = false;
  let cancelled = false;
  let state = "starting";
  let control = null;
  let workspace = null;
  const pendingInput = [];
  let pendingInputBytes = 0;

  const finish = (event) => {
    if (finished) return;
    finished = true;
    activeInteractiveSessions = Math.max(0, activeInteractiveSessions - 1);
    control = null;
    emit(event);
  };

  const write = (data) => {
    if (finished) return false;
    const text = String(data ?? "");
    if (!text) return true;
    if (state === "running" && control) {
      return control.write(text);
    }
    const bytes = Buffer.byteLength(text);
    if (pendingInputBytes + bytes > MAX_INTERACTIVE_PENDING_INPUT_BYTES) return false;
    pendingInput.push(text);
    pendingInputBytes += bytes;
    return true;
  };

  const stop = () => {
    if (finished) return;
    cancelled = true;
    if (control) control.kill();
  };

  const run = async () => {
    try {
      emit({ type: "state", state: "building" });
      workspace = await prepareWorkspace({ code });
      if (cancelled) {
        finish({
          type: "exit",
          phase: "build",
          ...exitFields({ exitCode: null, signal: null }),
          stopped: true,
          durationMs: Date.now() - startedAt,
        });
        return;
      }

      const buildResult = await serializeBuild(async () => {
        if (cancelled) return null;
        return buildWorkspace(workspace, {
          onChunk: (stream, data) => emit({ type: "output", stream, data }),
          onControl: (nextControl) => {
            control = nextControl;
            if (cancelled) nextControl.kill();
          },
        });
      });

      if (!buildResult || cancelled) {
        finish({
          type: "exit",
          phase: "build",
          ...exitFields({ exitCode: null, signal: null }),
          stopped: true,
          durationMs: Date.now() - startedAt,
        });
        return;
      }
      if (isBuildFailure(buildResult)) {
        finish({
          type: "exit",
          phase: "build",
          ...exitFields(buildResult),
          stopped: false,
          durationMs: Date.now() - startedAt,
        });
        return;
      }

      state = "running";
      emit({ type: "state", state: "running" });
      const runResult = await runWorkspace(workspace, {
        keepStdinOpen: true,
        timeoutMs: workspace.interactiveTimeoutMs,
        idleTimeoutMs: workspace.interactiveIdleTimeoutMs,
        onChunk: (stream, data) => emit({ type: "output", stream, data }),
        onControl: (nextControl) => {
          control = nextControl;
          if (cancelled) {
            nextControl.kill();
            return;
          }
          for (const chunk of pendingInput.splice(0)) nextControl.write(chunk);
          pendingInputBytes = 0;
        },
      });
      finish({
        type: "exit",
        phase: "run",
        ...exitFields(runResult),
        stopped: Boolean(cancelled),
        durationMs: Date.now() - startedAt,
      });
    } catch (err) {
      if (!finished) {
        if (err instanceof RunnerBusyError || err instanceof RunnerUnavailableError) {
          finish({ type: "error", message: err.message });
        } else {
          console.warn("[onsite] interactive runner error:", err);
          finish({ type: "error", message: "Runner Go gagal dijalankan." });
        }
      }
    } finally {
      cleanupWorkspace(workspace);
    }
  };

  void run();
  return {
    write,
    stop,
    isRunning: () => !finished && state === "running",
  };
}
