import pg from "pg";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.DATABASE_URL) {
  console.warn("[db] DATABASE_URL is not set. Add a PostgreSQL database in Replit.");
}

// Replit's managed Postgres (Neon) requires SSL; local Postgres does not.
const needsSsl = /sslmode=require|neon\.tech|replit/i.test(process.env.DATABASE_URL || "");

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
});

export const query = (text, params) => pool.query(text, params);

export async function initDb() {
  const sql = await readFile(path.join(__dirname, "schema.sql"), "utf8");
  await pool.query(sql);
  console.log("[db] schema ready");
}
