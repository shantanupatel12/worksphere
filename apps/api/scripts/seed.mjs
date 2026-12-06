import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import dotenv from "dotenv";
import pg from "pg";

const { Client } = pg;
const scryptAsync = promisify(crypto.scrypt);
const SALT_BYTES = 16;
const KEY_LENGTH = 64;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../../..");

// Load root .env if present (never logs or echoes credentials)
dotenv.config({ path: path.join(repoRoot, ".env") });

async function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_BYTES).toString("hex");
  const derived = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

function validateEnvironment() {
  if (process.env.NODE_ENV === "production") {
    console.error("ERROR: db:seed refuses to run when NODE_ENV=production.");
    process.exit(1);
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl || databaseUrl.includes("REPLACE_WITH_")) {
    console.error(
      "ERROR: DATABASE_URL is not configured. Copy .env.example to .env at the repo root and set your PostgreSQL connection string."
    );
    process.exit(1);
  }

  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword || demoPassword.length < 12) {
    console.error(
      "ERROR: SEED_DEMO_PASSWORD must be set in .env (or environment) and be at least 12 characters long."
    );
    process.exit(1);
  }

  return { databaseUrl, demoPassword };
}

async function upsertUser(client, { email, fullName, passwordHash, platformRole }) {
  const existing = await client.query(
    "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
    [email]
  );

  if (existing.rows[0]) {
    const updated = await client.query(
      `
      UPDATE users
      SET full_name = $2, password_hash = $3, platform_role = $4, is_active = TRUE
      WHERE id = $1
      RETURNING id
      `,
      [existing.rows[0].id, fullName, passwordHash, platformRole]
    );
    return updated.rows[0].id;
  }

  const inserted = await client.query(
    `
    INSERT INTO users (email, full_name, password_hash, platform_role, is_active)
    VALUES ($1, $2, $3, $4, TRUE)
    RETURNING id
    `,
    [email.toLowerCase(), fullName, passwordHash, platformRole]
  );
  return inserted.rows[0].id;
}

const DEMO_PROJECTS = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    name: "Platform Launch Q1",
    description: "Core multi-tenant launch milestones, API hardening, and UI readiness.",
    status: "active",
    creatorKey: "owner",
  },
  {
    id: "11111111-1111-4111-8111-111111111102",
    name: "Security & Audit Readiness",
    description: "RBAC verification, session token hygiene, and compliance review.",
    status: "active",
    creatorKey: "pm",
  },
  {
    id: "11111111-1111-4111-8111-111111111103",
    name: "Legacy Schema Migration",
    description: "Completed initial database migration and constraint verification.",
    status: "completed",
    creatorKey: "owner",
  },
];

const DEMO_TASKS = [
  {
    id: "22222222-2222-4222-8222-222222222201",
    projectId: "11111111-1111-4111-8111-111111111101",
    title: "Verify auth rate limiting headers",
    description: "Confirm 429 RATE_LIMITED responses include Retry-After headers.",
    status: "in_progress",
    priority: "high",
    assigneeKey: "member",
    creatorKey: "pm",
    dueOffsetDays: -2,
  },
  {
    id: "22222222-2222-4222-8222-222222222202",
    projectId: "11111111-1111-4111-8111-111111111102",
    title: "Inspect overdue audit trail exports",
    description: "Review tenant-scoped activity timeline entries for Q1 compliance.",
    status: "todo",
    priority: "urgent",
    assigneeKey: "member",
    creatorKey: "owner",
    dueOffsetDays: -1,
  },
  {
    id: "22222222-2222-4222-8222-222222222203",
    projectId: "11111111-1111-4111-8111-111111111101",
    title: "Prepare sprint review checklist",
    description: "Validate dashboard metrics and open task priorities before demo.",
    status: "in_review",
    priority: "medium",
    assigneeKey: "pm",
    creatorKey: "owner",
    dueOffsetDays: 4,
  },
  {
    id: "22222222-2222-4222-8222-222222222204",
    projectId: "11111111-1111-4111-8111-111111111102",
    title: "Review cross-tenant FK safeguards",
    description: "Verify member deletion unassignment preserves task activity history.",
    status: "todo",
    priority: "low",
    assigneeKey: null,
    creatorKey: "pm",
    dueOffsetDays: 10,
  },
  {
    id: "22222222-2222-4222-8222-222222222205",
    projectId: "11111111-1111-4111-8111-111111111103",
    title: "Apply transactional migrations 001-003",
    description: "All core workspace, refresh token, and notification tables created.",
    status: "done",
    priority: "high",
    assigneeKey: "owner",
    creatorKey: "owner",
    dueOffsetDays: -5,
  },
];

async function runSeed(client, demoPassword) {
  const passwordHash = await hashPassword(demoPassword);

  await client.query("BEGIN");
  try {
    await upsertUser(client, {
      email: "admin@worksphere.demo",
      fullName: "Demo Platform Admin",
      passwordHash,
      platformRole: "platform_admin",
    });

    const ownerId = await upsertUser(client, {
      email: "owner@worksphere.demo",
      fullName: "Demo Org Owner",
      passwordHash,
      platformRole: "user",
    });

    const pmId = await upsertUser(client, {
      email: "pm@worksphere.demo",
      fullName: "Demo Project Manager",
      passwordHash,
      platformRole: "user",
      });

    const memberId = await upsertUser(client, {
      email: "member@worksphere.demo",
      fullName: "Demo Team Member",
      passwordHash,
      platformRole: "user",
    });

    const auditorId = await upsertUser(client, {
      email: "auditor@worksphere.demo",
      fullName: "Demo Auditor",
      passwordHash,
      platformRole: "user",
    });

    const userIds = { owner: ownerId, pm: pmId, member: memberId, auditor: auditorId };

    const orgRes = await client.query(
      `
      INSERT INTO organizations (name, slug, status)
      VALUES ($1, $2, 'active')
      ON CONFLICT (slug) DO UPDATE
      SET name = EXCLUDED.name, status = 'active'
      RETURNING id
      `,
      ["Acme Demo Workspace", "acme-demo"]
    );
    const orgId = orgRes.rows[0].id;

    // Assign org roles for the 4 workspace users (platform_admin intentionally has NO org membership)
    const memberships = [
      { userId: ownerId, role: "owner" },
      { userId: pmId, role: "project_manager" },
      { userId: memberId, role: "member" },
      { userId: auditorId, role: "auditor" },
    ];

    for (const m of memberships) {
      await client.query(
        `
        INSERT INTO memberships (organization_id, user_id, role)
        VALUES ($1, $2, $3)
        ON CONFLICT (organization_id, user_id) DO UPDATE
        SET role = EXCLUDED.role
        `,
        [orgId, m.userId, m.role]
      );
    }

    for (const project of DEMO_PROJECTS) {
      await client.query(
        `
        INSERT INTO projects (id, organization_id, name, description, status, created_by)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO NOTHING
        `,
        [
          project.id,
          orgId,
          project.name,
          project.description,
          project.status,
          userIds[project.creatorKey],
        ]
      );
    }

    for (const task of DEMO_TASKS) {
      await client.query(
        `
        INSERT INTO tasks (
          id,
          organization_id,
          project_id,
          title,
          description,
          status,
          priority,
          assigned_to,
          created_by,
          due_date
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          $7,
          $8,
          $9,
          NOW() + ($10 * INTERVAL '1 day')
        )
        ON CONFLICT (id) DO NOTHING
        `,
        [
          task.id,
          orgId,
          task.projectId,
          task.title,
          task.description,
          task.status,
          task.priority,
          task.assigneeKey ? userIds[task.assigneeKey] : null,
          userIds[task.creatorKey],
          task.dueOffsetDays,
        ]
      );
    }

    await client.query(
      `
      INSERT INTO activity_logs (id, organization_id, actor_user_id, entity_type, entity_id, action, metadata)
      VALUES
        (
          '33333333-3333-4333-8333-333333333301',
          $1,
          $2,
          'project',
          '11111111-1111-4111-8111-111111111101',
          'project.created',
          '{"name":"Platform Launch Q1"}'::jsonb
        ),
        (
          '33333333-3333-4333-8333-333333333302',
          $1,
          $3,
          'task',
          '22222222-2222-4222-8222-222222222201',
          'task.created',
          '{"title":"Verify auth rate limiting headers"}'::jsonb
        )
      ON CONFLICT (id) DO NOTHING
      `,
      [orgId, ownerId, pmId]
    );

    const seedJobId = "44444444-4444-4444-8444-444444444401";
    const seedJobKey = "seed:task-assigned:22222222-2222-4222-8222-222222222201:v1";

    await client.query(
      `
      INSERT INTO notification_jobs (
        id,
        organization_id,
        recipient_user_id,
        task_id,
        event_type,
        idempotency_key,
        payload,
        status,
        attempts,
        processed_at
      )
      VALUES (
        $1,
        $2,
        $3,
        '22222222-2222-4222-8222-222222222201',
        'task.assigned',
        $4,
        '{"taskTitle":"Verify auth rate limiting headers"}'::jsonb,
        'completed',
        1,
        NOW()
      )
      ON CONFLICT (idempotency_key) DO NOTHING
      `,
      [seedJobId, orgId, memberId, seedJobKey]
    );

    const jobLookup = await client.query(
      "SELECT id FROM notification_jobs WHERE idempotency_key = $1 LIMIT 1",
      [seedJobKey]
    );

    if (jobLookup.rows[0]) {
      await client.query(
        `
        INSERT INTO notifications (
          id,
          organization_id,
          recipient_user_id,
          task_id,
          notification_job_id,
          event_type,
          idempotency_key,
          message
        )
        VALUES (
          '55555555-5555-4555-8555-555555555501',
          $1,
          $2,
          '22222222-2222-4222-8222-222222222201',
          $3,
          'task.assigned',
          $4,
          'You were assigned to "Verify auth rate limiting headers".'
        )
        ON CONFLICT (idempotency_key) DO NOTHING
        `,
        [orgId, memberId, jobLookup.rows[0].id, seedJobKey]
      );
    }

    await client.query("COMMIT");
    return orgId;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
}

async function main() {
  const { databaseUrl, demoPassword } = validateEnvironment();

  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes("localhost") ? false : { rejectUnauthorized: true },
  });

  try {
    await client.connect();
    const orgId = await runSeed(client, demoPassword);
    console.log(
      `Seeded Acme Demo Workspace (${orgId}) with 5 demo accounts, 3 projects, and 5 tasks.`
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Database seed failed:", err.message);
  process.exit(1);
});
