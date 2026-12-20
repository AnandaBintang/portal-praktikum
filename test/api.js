/**
 * Test API: server dijalankan sebagai proses nyata dan diuji lewat HTTP.
 * Database uji (praktikum_test) selalu lokal dan sekali pakai; .env portal
 * (yang bisa menunjuk server produksi) tidak pernah dipakai di sini.
 */
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Database uji: lokal dan dibuat ulang tiap run. Pengaman: nama harus
// berakhiran _test dan host harus loopback sebelum DROP DATABASE.
const TEST_DB = {
  host: process.env.TEST_DB_HOST || "127.0.0.1",
  port: Number(process.env.TEST_DB_PORT) || 3306,
  user: process.env.TEST_DB_USER || "root",
  password: process.env.TEST_DB_PASSWORD || "",
  name: process.env.TEST_DB_NAME || "praktikum_test",
};
assert.ok(/_test$/.test(TEST_DB.name), "TEST_DB_NAME harus berakhiran _test");
assert.ok(["127.0.0.1", "localhost", "::1"].includes(TEST_DB.host), "DB uji harus lokal");

const testDbEnv = {
  DB_HOST: TEST_DB.host,
  DB_PORT: String(TEST_DB.port),
  DB_USER: TEST_DB.user,
  DB_PASSWORD: TEST_DB.password,
  DB_NAME: TEST_DB.name,
};

async function resetTestDb() {
  const conn = await mysql.createConnection({
    host: TEST_DB.host,
    port: TEST_DB.port,
    user: TEST_DB.user,
    password: TEST_DB.password,
    multipleStatements: true,
  });
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB.name}\``);
    await conn.query(
      `CREATE DATABASE \`${TEST_DB.name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.query(`USE \`${TEST_DB.name}\``);
    await conn.query(fs.readFileSync(path.join(ROOT, "db/schema.sql"), "utf8"));
  } finally {
    await conn.end();
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

/** Jalankan `node server.js`; resolve setelah server siap menerima request. */
async function startServer(env = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (c) => (log += c));
  child.stderr.on("data", (c) => (log += c));
  let exited = false;
  child.on("exit", () => (exited = true));

  const deadline = Date.now() + 10000;
  while (!/listening on port/.test(log)) {
    if (exited || Date.now() > deadline) throw new Error(`server gagal start:\n${log}`);
    await new Promise((r) => setTimeout(r, 50));
  }
  return {
    url: `http://127.0.0.1:${port}`,
    log: () => log,
    isAlive: () => !exited,
    stop: () =>
      new Promise((resolve) => {
        if (exited) return resolve();
        child.on("exit", resolve);
        child.kill("SIGKILL");
      }),
  };
}

const get = (url) => fetch(url, { signal: AbortSignal.timeout(5000) });

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test("MySQL tidak tersedia: route mengembalikan JSON 5xx dan proses tetap hidup", async () => {
  // Port 1 menolak koneksi, mensimulasikan MySQL mati.
  const server = await startServer({ DB_HOST: "127.0.0.1", DB_PORT: "1" });
  try {
    const res = await get(`${server.url}/api/students`);
    assert.equal(res.status, 500);
    assert.match(res.headers.get("content-type"), /application\/json/);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(typeof body.message, "string");

    // Proses masih melayani request lain setelah kegagalan tadi.
    const health = await get(`${server.url}/api/health`);
    assert.equal(health.status, 200);
    assert.ok(server.isAlive());
  } finally {
    await server.stop();
  }
});

test("setiap error 5xx membawa request id di respons dan di log server", async () => {
  const server = await startServer({ DB_HOST: "127.0.0.1", DB_PORT: "1" });
  try {
    const res = await get(`${server.url}/api/students`);
    const id = res.headers.get("x-request-id");
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.equal((await res.json()).requestId, id);
    assert.ok(server.log().includes(id), "log server harus memuat request id");
  } finally {
    await server.stop();
  }
});

test("upload dengan format salah dijawab JSON 400, bukan halaman HTML", async () => {
  const server = await startServer(testDbEnv);
  try {
    const form = new FormData();
    form.set("assignmentId", "week-01");
    form.set("studentNim", "123456");
    form.set("pdfFile", new Blob(["bukan pdf"], { type: "text/plain" }), "catatan.txt");
    const res = await fetch(`${server.url}/api/submissions`, { method: "POST", body: form });
    assert.equal(res.status, 400);
    assert.match(res.headers.get("content-type"), /application\/json/);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.match(body.message, /PDF atau ZIP/);
  } finally {
    await server.stop();
  }
});

test("5xx pada route onsite juga membawa request id di respons dan log", async () => {
  const server = await startServer({ DB_HOST: "127.0.0.1", DB_PORT: "1" });
  try {
    const res = await get(`${server.url}/api/onsite/code/ABC234`);
    assert.equal(res.status, 500);
    const id = res.headers.get("x-request-id");
    assert.equal((await res.json()).requestId, id);
    assert.ok(server.log().includes(id), "log server harus memuat request id");
  } finally {
    await server.stop();
  }
});

test("upload melebihi batas ukuran dijawab JSON 413", async () => {
  const server = await startServer(testDbEnv);
  try {
    const form = new FormData();
    form.set("assignmentId", "week-01");
    form.set("studentNim", "123456");
    // Batas laporan 25 MB; kirim 26 MB dengan format yang lolos filter.
    form.set(
      "pdfFile",
      new Blob([new Uint8Array(26 * 1024 * 1024)], { type: "application/pdf" }),
      "besar.pdf"
    );
    const res = await fetch(`${server.url}/api/submissions`, { method: "POST", body: form });
    assert.equal(res.status, 413);
    assert.match(res.headers.get("content-type"), /application\/json/);
    assert.equal((await res.json()).success, false);
  } finally {
    await server.stop();
  }
});

test("mengimpor server.js tidak membuka port dan mengekspor app", async () => {
  // Bila import membuka port, proses tidak pernah selesai dan timeout memutus.
  const out = await new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ["--input-type=module", "-e", "const m = await import('./server.js'); console.log(typeof m.app);"],
      { cwd: ROOT, env: { ...process.env, PORT: String(0), ...testDbEnv }, timeout: 8000 },
      (err, stdout) => (err ? reject(err) : resolve(stdout))
    );
  });
  assert.equal(out.trim(), "function");
});

test("harness: database uji kosong terbentuk dari schema.sql dan terhubung", async () => {
  const server = await startServer(testDbEnv);
  try {
    const health = await (await get(`${server.url}/api/health`)).json();
    assert.equal(health.mysql, "up");
    const students = await (await get(`${server.url}/api/students`)).json();
    assert.deepEqual(students, { success: true, data: [] });
  } finally {
    await server.stop();
  }
});

await resetTestDb();

let failed = 0;
for (const { name, fn } of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}\n${err.stack || err}`);
  }
}
if (failed > 0) process.exit(1);
console.log("All API tests passed successfully!");
