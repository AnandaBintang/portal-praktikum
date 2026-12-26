/** Manajemen akun staf (khusus admin). Password awal hanya ditampilkan sekali pada respons. */
import { randomBytes } from "node:crypto";
import express from "express";
import { asyncHandler as wrap } from "./http.js";
import { parseEmail } from "./notifications.js";
import { MANAGER_ROLES, requireManager } from "./sessions.js";
import { PRODI_IDS, prodiForClass } from "./settings.js";
import { createUser, listUsers, setTemporaryPassword, updateUser } from "./userStore.js";

const USERNAME_FORMAT = /^[a-z0-9._-]{3,64}$/;

const router = express.Router();
router.use(wrap(requireManager), (req, res, next) =>
  req.user.role === "admin" ? next() : res.status(403).json({ success: false, message: "Hanya Admin yang dapat mengelola akun staf." })
);

const fail = (res, status, message) => res.status(status).json({ success: false, message });
const temporaryPassword = () => randomBytes(12).toString("base64url");

/** Data akun yang sudah dirapikan, atau { problem }. */
function accountFrom(body) {
  const name = String(body?.name ?? "").trim();
  const role = String(body?.role ?? "");
  const prodi = Array.isArray(body?.prodi) ? [...new Set(body.prodi)] : [];
  const assignedClasses = Array.isArray(body?.assignedClasses) ? [...new Set(body.assignedClasses)] : [];
  if (!name || name.length > 255) return { problem: "Nama wajib diisi (maksimal 255 karakter)." };
  if (!MANAGER_ROLES.has(role)) return { problem: "Peran harus admin, dosen, atau asprak." };
  if (prodi.length === 0 || !prodi.every((p) => PRODI_IDS.includes(p))) return { problem: "Pilih prodi yang valid." };
  if (assignedClasses.length === 0 || !assignedClasses.every((c) => c === "*" || prodiForClass(c))) {
    return { problem: "Pilih kelas yang valid." };
  }
  const email = parseEmail(body?.email);
  if (email === undefined) return { problem: "Alamat email tidak valid." };
  return { name, role, prodi, assignedClasses, email };
}

router.get("/", wrap(async (_req, res) => res.json({ success: true, data: await listUsers() })));

router.post(
  "/",
  wrap(async (req, res) => {
    const username = String(req.body?.username ?? "").trim().toLowerCase();
    if (!USERNAME_FORMAT.test(username)) return fail(res, 400, "Username 3-64 karakter: huruf kecil, angka, titik, - atau _.");
    const account = accountFrom(req.body);
    if (account.problem) return fail(res, 400, account.problem);
    const password = temporaryPassword();
    const user = await createUser({ username, password, ...account });
    if (!user) return fail(res, 409, "Username sudah dipakai.");
    res.json({ success: true, data: { user, password } });
  })
);

router.put(
  "/:id",
  wrap(async (req, res) => {
    const account = accountFrom(req.body);
    if (account.problem) return fail(res, 400, account.problem);
    const active = req.body.active !== false;
    // Menjamin selalu ada setidaknya satu admin aktif: admin tidak bisa mencabut aksesnya sendiri.
    if (req.params.id === req.user.id && (!active || account.role !== "admin")) {
      return fail(res, 409, "Anda tidak dapat menonaktifkan atau menurunkan peran akun sendiri.");
    }
    const user = await updateUser(req.params.id, { ...account, active });
    if (!user) return fail(res, 404, "Akun tidak ditemukan.");
    res.json({ success: true, data: user });
  })
);

router.post(
  "/:id/reset-password",
  wrap(async (req, res) => {
    const user = (await listUsers()).find((u) => u.id === req.params.id);
    if (!user) return fail(res, 404, "Akun tidak ditemukan.");
    const password = temporaryPassword();
    await setTemporaryPassword(user.id, password);
    res.json({ success: true, data: { user, password } });
  })
);

export default router;
