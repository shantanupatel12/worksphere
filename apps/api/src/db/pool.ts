import pg from "pg";
import { env } from "../config/env.js";

const { Pool } = pg;

const isLocalhost =
  env.DATABASE_URL.includes("localhost") || env.DATABASE_URL.includes("127.0.0.1");

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: isLocalhost ? false : { rejectUnauthorized: true },
  max: 10,
  idleTimeoutMillis: isLocalhost ? 30_000 : 10_000,
  connectionTimeoutMillis: 10_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
});

// Handle unexpected errors on idle pooled clients (e.g. Neon/PgBouncer closing an idle TLS socket)
// without swallowing errors on active checked-out request queries.
pool.on("error", (err: Error & { code?: string; syscall?: string }) => {
  console.error("[pg.Pool] Unexpected idle client error:", {
    code: err.code ?? "UNKNOWN",
    syscall: err.syscall ?? "unknown",
    message: err.message,
  });
});

export async function checkDbReadiness(): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("SELECT 1");
    return true;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
