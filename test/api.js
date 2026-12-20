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
import { hashPassword } from "../server/passwords.js";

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

/** Jalankan satu query ke database uji (untuk menyiapkan data awal atau memeriksa efek tersimpan). */
async function sql(query, params = []) {
  const conn = await mysql.createConnection({
    host: TEST_DB.host,
    port: TEST_DB.port,
    user: TEST_DB.user,
    password: TEST_DB.password,
    database: TEST_DB.name,
  });
  try {
    const [rows] = await conn.query(query, params);
    return rows;
  } finally {
    await conn.end();
  }
}

/** Klien HTTP dengan cookie jar satu sesi. */
function client(server, cookie = "") {
  return {
    get cookie() {
      return cookie;
    },
    async request(method, urlPath, body) {
      const res = await fetch(`${server.url}${urlPath}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      const setCookie = res.headers.getSetCookie().find((c) => c.startsWith("portal_session="));
      if (setCookie) cookie = setCookie.split(";")[0];
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        // bukan JSON; json tetap null
      }
      return { status: res.status, body: json, setCookie, text };
    },
  };
}

// Akun dengan password awal dari admin (seperti hasil `pnpm set-passwords`): wajib ganti password.
const SEEDED_USERS = [
  { id: "usr-admin", username: "admin", password: "temp-pass-admin", name: "Administrator Uji", role: "admin", prodi: ["informatika", "bisnis-digital"], assignedClasses: ["*"] },
  { id: "usr-asprak-if", username: "asprak.if", password: "temp-pass-if", name: "Asprak IF Uji", role: "asprak", prodi: ["informatika"], assignedClasses: ["IF-50-REG-04"] },
  { id: "usr-asprak-bd", username: "asprak.bd", password: "temp-pass-bd", name: "Asprak BD Uji", role: "asprak", prodi: ["bisnis-digital"], assignedClasses: ["05-01"] },
];
const NEW_PASSWORD = "Password-Baru-12345";

async function insertUser(u, passwordColumn, mustChange) {
  await sql(
    "INSERT INTO users (id, username, password, name, role, prodi, assigned_classes, must_change_password) VALUES (?,?,?,?,?,?,?,?)",
    [u.id, u.username, passwordColumn, u.name, u.role, JSON.stringify(u.prodi), JSON.stringify(u.assignedClasses), mustChange]
  );
}

async function seedUsers() {
  await sql("DELETE FROM sessions");
  await sql("DELETE FROM users");
  for (const u of SEEDED_USERS) await insertUser(u, await hashPassword(u.password), 1);
}

/** Jalankan skrip admin `scripts/set_initial_passwords.js`; kembalikan { username: password }. */
function runSetPasswords(...usernames) {
  return new Promise((resolve, reject) => {
    execFile(
      process.execPath,
      ["scripts/set_initial_passwords.js", ...usernames],
      { cwd: ROOT, env: { ...process.env, ...testDbEnv } },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(`${err.message}\n${stderr}`));
        resolve(Object.fromEntries(stdout.trim().split("\n").filter(Boolean).map((l) => l.split("\t"))));
      }
    );
  });
}

/** Login dengan password awal, ganti password, kembalikan klien yang siap memakai route pengelola. */
async function loginReady(server, username) {
  const seeded = SEEDED_USERS.find((u) => u.username === username);
  const c = client(server);
  const login = await c.request("POST", "/api/auth/login", { username, password: seeded.password });
  assert.equal(login.status, 200);
  const change = await c.request("POST", "/api/auth/change-password", {
    currentPassword: seeded.password,
    newPassword: NEW_PASSWORD,
  });
  assert.equal(change.status, 200);
  return c;
}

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

test("password plaintext lama dikunci saat start: tidak bisa login, admin membagikan password awal per akun", async () => {
  await sql("DELETE FROM sessions");
  await sql("DELETE FROM users");
  for (const u of SEEDED_USERS) await insertUser(u, "password-bersama-lama", 0);
  const server = await startServer(testDbEnv);
  try {
    const [row] = await sql("SELECT password, must_change_password FROM users WHERE username='asprak.if'");
    assert.notEqual(row.password, "password-bersama-lama");
    assert.match(row.password, /^scrypt\$/);
    assert.equal(row.must_change_password, 1);

    const c = client(server);
    const old = await c.request("POST", "/api/auth/login", { username: "asprak.if", password: "password-bersama-lama" });
    assert.equal(old.status, 401, "password bersama lama tidak boleh bisa login");
    assert.match(server.log(), /pnpm set-passwords/);

    const temp = await runSetPasswords();
    assert.deepEqual(Object.keys(temp).sort(), ["admin", "asprak.bd", "asprak.if"]);
    assert.equal(new Set(Object.values(temp)).size, 3, "tiap akun mendapat password berbeda");
    const login = await c.request("POST", "/api/auth/login", { username: "asprak.if", password: temp["asprak.if"] });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.mustChangePassword, true);
    const change = await c.request("POST", "/api/auth/change-password", { currentPassword: temp["asprak.if"], newPassword: NEW_PASSWORD });
    assert.equal(change.status, 200);

    // Tanpa argumen hanya akun yang masih wajib ganti; akun yang sudah mengganti tidak tersentuh.
    const again = await runSetPasswords();
    assert.deepEqual(Object.keys(again).sort(), ["admin", "asprak.bd"]);
    const stillOk = await client(server).request("POST", "/api/auth/login", { username: "asprak.if", password: NEW_PASSWORD });
    assert.equal(stillOk.status, 200);

    // Reset eksplisit mencabut sesi dan password lama akun itu.
    const reset = await runSetPasswords("asprak.if");
    assert.equal((await c.request("GET", "/api/auth/me")).status, 401);
    assert.equal((await client(server).request("POST", "/api/auth/login", { username: "asprak.if", password: NEW_PASSWORD })).status, 401);
    assert.equal((await client(server).request("POST", "/api/auth/login", { username: "asprak.if", password: reset["asprak.if"] })).status, 200);
  } finally {
    await server.stop();
  }
});

test("login: cookie sesi HttpOnly, /me mengembalikan pengguna, tanpa password di respons", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    assert.equal((await c.request("GET", "/api/auth/me")).status, 401);

    const login = await c.request("POST", "/api/auth/login", { username: "ASPRAK.IF", password: "temp-pass-if" });
    assert.equal(login.status, 200);
    assert.equal(login.body.success, true);
    assert.equal(login.body.user.username, "asprak.if");
    assert.equal(login.body.user.role, "asprak");
    assert.deepEqual(login.body.user.assignedClasses, ["IF-50-REG-04"]);
    assert.equal(login.body.user.mustChangePassword, true);
    assert.ok(!login.text.includes("temp-pass-if") && !login.text.includes("scrypt$"));
    assert.match(login.setCookie, /HttpOnly/i);
    assert.match(login.setCookie, /SameSite=Lax/i);

    const me = await c.request("GET", "/api/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.user.username, "asprak.if");
  } finally {
    await server.stop();
  }
});

test("login salah: pesan dan status sama untuk password salah dan akun tak dikenal", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    const wrongPassword = await c.request("POST", "/api/auth/login", { username: "admin", password: "salah" });
    const unknownUser = await c.request("POST", "/api/auth/login", { username: "tidak.ada", password: "salah" });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownUser.status, 401);
    assert.equal(wrongPassword.body.message, unknownUser.body.message);
    assert.equal(wrongPassword.setCookie, undefined);
  } finally {
    await server.stop();
  }
});

test("ganti password: password lama tak berlaku lagi, password baru dibatasi kebijakan", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    await c.request("POST", "/api/auth/login", { username: "asprak.if", password: "temp-pass-if" });

    const wrongCurrent = await c.request("POST", "/api/auth/change-password", { currentPassword: "salah", newPassword: NEW_PASSWORD });
    assert.equal(wrongCurrent.status, 400);
    const tooShort = await c.request("POST", "/api/auth/change-password", { currentPassword: "temp-pass-if", newPassword: "pendek" });
    assert.equal(tooShort.status, 400);
    const same = await c.request("POST", "/api/auth/change-password", { currentPassword: "temp-pass-if", newPassword: "temp-pass-if" });
    assert.equal(same.status, 400);

    const ok = await c.request("POST", "/api/auth/change-password", { currentPassword: "temp-pass-if", newPassword: NEW_PASSWORD });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.user.mustChangePassword, false);

    const fresh = client(server);
    const oldLogin = await fresh.request("POST", "/api/auth/login", { username: "asprak.if", password: "temp-pass-if" });
    assert.equal(oldLogin.status, 401);
    const newLogin = await fresh.request("POST", "/api/auth/login", { username: "asprak.if", password: NEW_PASSWORD });
    assert.equal(newLogin.status, 200);
    assert.equal(newLogin.body.user.mustChangePassword, false);
  } finally {
    await server.stop();
  }
});

test("logout dan kedaluwarsa membuat sesi tidak berlaku", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = await loginReady(server, "asprak.if");
    const stolen = client(server, c.cookie);
    assert.equal((await c.request("GET", "/api/auth/me")).status, 200);
    assert.equal((await c.request("POST", "/api/auth/logout")).status, 200);
    assert.equal((await stolen.request("GET", "/api/auth/me")).status, 401, "cookie lama harus ditolak setelah logout");

    const d = await loginReady(server, "admin");
    await sql("UPDATE sessions SET expires_at = '2000-01-01 00:00:00'");
    assert.equal((await d.request("GET", "/api/auth/me")).status, 401);
  } finally {
    await server.stop();
  }
});

const MANAGER_ROUTES = [
  ["POST", "/api/quiz-bonus"],
  ["POST", "/api/assignments"],
  ["POST", "/api/assignments/generate-details"],
  ["PUT", "/api/assignments/week-01"],
  ["DELETE", "/api/assignments/week-01"],
  ["POST", "/api/students"],
  ["POST", "/api/students/bulk"],
  ["PUT", "/api/students/123456"],
  ["DELETE", "/api/students/123456"],
  ["PUT", "/api/submissions/sub-1/grade"],
  ["POST", "/api/submissions/sub-1/on-time"],
  ["GET", "/api/rekap/csv"],
];

test("route pengelola tugas pekanan menolak request tanpa sesi dengan 401", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    for (const [method, urlPath] of MANAGER_ROUTES) {
      const res = await c.request(method, urlPath, method === "GET" ? undefined : {});
      assert.equal(res.status, 401, `${method} ${urlPath} harus 401, dapat ${res.status}`);
      assert.equal(res.body?.success, false);
    }
    // Route yang dipakai mahasiswa tetap terbuka.
    assert.equal((await c.request("GET", "/api/assignments")).status, 200);
  } finally {
    await server.stop();
  }
});

test("akun dengan password awal ditolak di route pengelola sampai password diganti", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    await c.request("POST", "/api/auth/login", { username: "admin", password: "temp-pass-admin" });
    for (const [method, urlPath] of MANAGER_ROUTES) {
      const res = await c.request(method, urlPath, method === "GET" ? undefined : {});
      assert.equal(res.status, 403, `${method} ${urlPath}`);
      assert.equal(res.body.code, "PASSWORD_CHANGE_REQUIRED");
    }

    await c.request("POST", "/api/auth/change-password", {
      currentPassword: "temp-pass-admin",
      newPassword: NEW_PASSWORD,
    });
    const csv = await c.request("GET", "/api/rekap/csv");
    assert.equal(csv.status, 200);
    assert.match(csv.text, /^NIM,Nama Mahasiswa,Kelas/);
    const created = await c.request("POST", "/api/students", { nim: "9900000001", name: "Mahasiswa Uji", studentClass: "IF-50-REG-04" });
    assert.equal(created.status, 200);
    assert.equal(created.body.data.nim, "9900000001");
  } finally {
    await server.stop();
  }
});

test("login diblokir sementara setelah gagal berulang, per akun, tanpa memengaruhi akun lain", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    for (const username of ["admin", "tidak.ada"]) {
      for (let i = 0; i < 5; i += 1) {
        const res = await c.request("POST", "/api/auth/login", { username, password: "salah" });
        assert.equal(res.status, 401);
      }
    }
    // Akun asli diblokir walau kini memakai password benar; akun tak dikenal diblokir sama.
    const blocked = await c.request("POST", "/api/auth/login", { username: "admin", password: "temp-pass-admin" });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.setCookie, undefined);
    const blockedUnknown = await c.request("POST", "/api/auth/login", { username: "tidak.ada", password: "salah" });
    assert.equal(blockedUnknown.status, 429);
    assert.equal(blockedUnknown.body.message, blocked.body.message);

    const other = await c.request("POST", "/api/auth/login", { username: "asprak.if", password: "temp-pass-if" });
    assert.equal(other.status, 200);
  } finally {
    await server.stop();
  }
});

test("tebakan password paralel tetap dibatasi 5 per akun", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    const results = await Promise.all(
      Array.from({ length: 20 }, () => c.request("POST", "/api/auth/login", { username: "admin", password: "salah" }))
    );
    const statuses = results.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 401).length, 5, `statuses: ${statuses}`);
    assert.equal(statuses.filter((s) => s === 429).length, 15);
  } finally {
    await server.stop();
  }
});

test("login diblokir per IP setelah 30 percobaan gagal ke akun berbeda, juga untuk akun valid", async () => {
  await seedUsers();
  const server = await startServer(testDbEnv);
  try {
    const c = client(server);
    for (let i = 0; i < 30; i += 1) {
      const res = await c.request("POST", "/api/auth/login", { username: `tebakan-${i}`, password: "salah" });
      assert.equal(res.status, 401);
    }
    const valid = await c.request("POST", "/api/auth/login", { username: "asprak.if", password: "temp-pass-if" });
    assert.equal(valid.status, 429);
    assert.equal(valid.setCookie, undefined);
  } finally {
    await server.stop();
  }
});

test("TRUST_PROXY=true tidak membuat server gagal start", async () => {
  await seedUsers();
  const server = await startServer({ ...testDbEnv, TRUST_PROXY: "true" });
  try {
    assert.equal((await get(`${server.url}/api/health`)).status, 200);
  } finally {
    await server.stop();
  }
});

test("nama pemberi nilai dicatat dari sesi, bukan dari body request", async () => {
  await seedUsers();
  await sql("DELETE FROM quiz_bonus_entries");
  await sql("DELETE FROM quiz_bonus");
  await sql("DELETE FROM submissions");
  await sql("DELETE FROM students");
  await sql("DELETE FROM assignments");
  await sql("INSERT INTO assignments (id, week, title, prodi, target_classes, deadline) VALUES ('week-01', 1, 'Week 1', 'informatika', ?, '2099-01-01 00:00:00')", [JSON.stringify(["IF-50-REG-04"])]);
  await sql("INSERT INTO students (nim, name, class) VALUES ('9900000001', 'Mahasiswa Uji', 'IF-50-REG-04')");
  await sql("INSERT INTO submissions (id, assignment_id, student_nim, student_name, student_class, status) VALUES ('sub-uji', 'week-01', '9900000001', 'Mahasiswa Uji', 'IF-50-REG-04', 'PENDING_REVIEW')");
  const server = await startServer(testDbEnv);
  try {
    const c = await loginReady(server, "admin");

    const graded = await c.request("PUT", "/api/submissions/sub-uji/grade", { finalScore: 90, asprakName: "Nama Palsu" });
    assert.equal(graded.status, 200);
    assert.match(graded.body.data.gradedBy, /Administrator Uji/);
    assert.ok(!graded.body.data.gradedBy.includes("Nama Palsu"));

    const onTime = await c.request("POST", "/api/submissions/sub-uji/on-time", { asprakName: "Nama Palsu" });
    assert.equal(onTime.status, 200);
    assert.equal(onTime.body.data.lateOverrideBy, "Administrator Uji");

    const quiz = await c.request("POST", "/api/quiz-bonus", {
      assignmentId: "week-01",
      studentClass: "IF-50-REG-04",
      asprakName: "Nama Palsu",
      entries: [{ nim: "9900000001", behavior: "points", points: 5 }],
    });
    assert.equal(quiz.status, 200);
    assert.equal(quiz.body.data.createdBy, "Administrator Uji");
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
