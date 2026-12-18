/**
 * Runner eksekusi kode Go untuk auto-grade output asesmen onsite.
 * Mode:
 *  - local: Mac/dev, go build + jalankan binary langsung (bukan sandbox).
 *  - bwrap: VPS Linux, eksekusi di bubblewrap sandbox (fail-closed).
 * Semua eksekusi diserialisasi (concurrency 1).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";

export class RunnerUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "RunnerUnavailableError";
    this.code = "RUNNER_UNAVAILABLE";
  }
}

const DEFAULT_RUN_TIMEOUT_MS = 5000;
const DEFAULT_BUILD_TIMEOUT_MS = 20000;
const DEFAULT_MEMORY_LIMIT_MB = 256;
const DEFAULT_OUTPUT_LIMIT_BYTES = 65536;
const SANDBOX_WORKDIR = "/work";
const CACHE_SEED_VERSION = "v1";

function numberEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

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

function resolveRunnerMode() {
  const configured = String(process.env.ONSITE_RUNNER_MODE || "").trim().toLowerCase();
  if (configured) return configured;
  return process.platform === "darwin" ? "local" : "bwrap";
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
  watchdogMemoryKb = 0,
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
    let outputLimitExceeded = false;
    let memoryExceeded = false;
    let settled = false;
    let timer = null;
    let watchdog = null;

    const killTree = () => {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          // abaikan
        }
      }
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
      if (isStderr) stderr += part.toString("utf8");
      else stdout += part.toString("utf8");
      if (buf.length > remaining) outputLimitExceeded = true;
      if (outputLimitExceeded && child.pid) killTree();
    };
    const cleanup = () => {
      clearTimeout(timer);
      clearInterval(watchdog);
    };

    child.stdout.on("data", (chunk) => append(chunk, false));
    child.stderr.on("data", (chunk) => append(chunk, true));
    if (child.stdin) {
      child.stdin.on("error", () => {});
      child.stdin.end(stdin);
    }
    timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);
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
        outputLimitExceeded,
        memoryExceeded,
        stdout,
        stderr,
      });
    });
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
  bwrapBin = null,
  tmpDir = null,
  goRoot = null,
  sandboxWorkBind = null,
  sandboxEnv = null,
  watchdogMemoryKb = 0,
}) {
  let finalCommand = command;
  let finalArgs = args;
  let finalEnv = env;
  if (mode === "bwrap") {
    finalArgs = [
      ...bwrapSystemArgs(goRoot),
      ...sandboxWorkBind,
      "--chdir",
      SANDBOX_WORKDIR,
      ...bwrapEnvArgs(sandboxEnv),
      "--",
      command,
      ...args,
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

async function executeGoProgram({ code, stdin = "" }) {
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

    const localEnv = workEnv(goInfo, tmpDir, false);
    const sandboxBuildEnv = workEnv(goInfo, tmpDir, true);
    const buildBind = ["--bind", tmpDir, SANDBOX_WORKDIR];
    const buildResult = await runPhase({
      mode,
      command: goInfo.realBin,
      args: ["build", "-o", "program", "main.go"],
      cwd: tmpDir,
      env: localEnv,
      timeoutMs: buildTimeoutMs,
      bwrapBin,
      tmpDir,
      goRoot: goInfo.goRoot,
      sandboxWorkBind: buildBind,
      sandboxEnv: sandboxBuildEnv,
      watchdogMemoryKb: memoryLimitMb * 1024,
    });
    if (
      buildResult.timedOut ||
      buildResult.memoryExceeded ||
      buildResult.outputLimitExceeded ||
      buildResult.exitCode !== 0
    ) {
      return buildResult;
    }

    const programPath = path.join(tmpDir, "program");
    if (mode === "bwrap") {
      const runEnv = { HOME: "/tmp", TMPDIR: "/tmp", LANG: "C.UTF-8" };
      const runResult = await runPhase({
        mode,
        command: `${SANDBOX_WORKDIR}/program`,
        args: [],
        cwd: tmpDir,
        env: {},
        stdin,
        timeoutMs: runTimeoutMs,
        bwrapBin,
        tmpDir,
        goRoot: goInfo.goRoot,
        sandboxWorkBind: ["--ro-bind", tmpDir, SANDBOX_WORKDIR],
        sandboxEnv: runEnv,
        watchdogMemoryKb: memoryLimitMb * 1024,
      });
      return runResult;
    }
    const runResult = await runPhase({
      mode,
      command: programPath,
      args: [],
      cwd: tmpDir,
      env: { HOME: localEnv.HOME, TMPDIR: localEnv.TMPDIR, LANG: "C.UTF-8" },
      stdin,
      timeoutMs: runTimeoutMs,
      watchdogMemoryKb: memoryLimitMb * 1024,
    });
    return runResult;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

let runQueue = Promise.resolve();

export function runGoProgram(options) {
  const task = () => executeGoProgram(options);
  const result = runQueue.then(task, task);
  runQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}
