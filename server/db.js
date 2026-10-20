/**
 * Koneksi MySQL (mysql2/promise pool). Kredensial dari .env:
 * DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME.
 */
import mysql from "mysql2/promise";

let pool = null;

export function getPool() {
  if (pool) return pool;
  pool = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "praktikum_user",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "praktikum",
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
  });
  return pool;
}

export async function dbPing() {
  const p = getPool();
  const [rows] = await p.query("SELECT 1 AS ok");
  return rows?.[0]?.ok === 1;
}
