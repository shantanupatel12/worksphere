import { pool } from "../db/pool.js";

export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  passwordHash: string;
  platformRole: "user" | "platform_admin";
  isActive: boolean;
  createdAt: Date;
}

export type PublicUser = Omit<UserRecord, "passwordHash">;

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  platform_role: "user" | "platform_admin";
  is_active: boolean;
  created_at: Date;
}

function mapRow(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    passwordHash: row.password_hash,
    platformRole: row.platform_role,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  const res = await pool.query<UserRow>(
    `
    SELECT id, email, full_name, password_hash, platform_role, is_active, created_at
    FROM users
    WHERE LOWER(email) = LOWER($1)
    LIMIT 1
    `,
    [email.trim()]
  );

  const row = res.rows[0];
  return row ? mapRow(row) : null;
}

export async function findUserById(id: string): Promise<PublicUser | null> {
  const res = await pool.query<Omit<UserRow, "password_hash">>(
    `
    SELECT id, email, full_name, platform_role, is_active, created_at
    FROM users
    WHERE id = $1
    LIMIT 1
    `,
    [id]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    platformRole: row.platform_role,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function createUser(input: {
  email: string;
  fullName: string;
  passwordHash: string;
}): Promise<PublicUser> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const res = await pool.query<Omit<UserRow, "password_hash">>(
    `
    INSERT INTO users (email, full_name, password_hash)
    VALUES ($1, $2, $3)
    RETURNING id, email, full_name, platform_role, is_active, created_at
    `,
    [normalizedEmail, input.fullName.trim(), input.passwordHash]
  );

  const row = res.rows[0]!;
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    platformRole: row.platform_role,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}
