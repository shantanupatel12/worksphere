import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

const { Client } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../../..");
const migrationsDir = path.resolve(__dirname, "../db/migrations");

// Load root .env if present (never logs or echoes credentials)
dotenv.config({ path: path.join(repoRoot, ".env") });

const EXPECTED_TABLES = [
  "organizations",
  "users",
  "memberships",
  "projects",
  "tasks",
  "activity_logs",
  "notification_jobs",
  "refresh_tokens",
  "notifications",
  "task_comments",
];

function getDatabaseUrl() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url || url.includes("REPLACE_WITH_")) {
    console.error(
      "ERROR: DATABASE_URL is not configured. Copy .env.example to .env at the repo root and set your real Neon connection string."
    );
    process.exit(1);
  }
  return url;
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function applyMigrations(client) {
  await ensureMigrationsTable(client);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const appliedRes = await client.query("SELECT filename FROM schema_migrations");
  const applied = new Set(appliedRes.rows.map((r) => r.filename));

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`Skipping already applied migration: ${file}`);
      continue;
    }

    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    console.log(`Applying migration: ${file}...`);

    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
      await client.query("COMMIT");
      console.log(`Applied migration: ${file}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  }
}

async function verifyTables(client) {
  const res = await client.query(
    `
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
    ORDER BY table_name;
    `
  );

  const existing = new Set(res.rows.map((r) => r.table_name));
  const missing = EXPECTED_TABLES.filter((t) => !existing.has(t));

  console.log("Public tables found:", [...existing].join(", ") || "(none)");

  if (missing.length > 0) {
    console.error("Missing expected tables:", missing.join(", "));
    process.exitCode = 1;
    return;
  }

  console.log(`All ${EXPECTED_TABLES.length} expected tables verified successfully.`);
}

async function main() {
  const verifyOnly = process.argv.includes("--verify-only");
  const databaseUrl = getDatabaseUrl();

  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: true },
  });

  try {
    await client.connect();
    if (!verifyOnly) {
      await applyMigrations(client);
    }
    await verifyTables(client);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Database migration failed:", err.message);
  process.exit(1);
});
