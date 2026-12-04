import { pool } from "../db/pool.js";

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedByTokenId: string | null;
  createdAt: Date;
}

interface RefreshTokenRow {
  id: string;
  user_id: string;
  family_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by_token_id: string | null;
  created_at: Date;
}

function mapRow(row: RefreshTokenRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    replacedByTokenId: row.replaced_by_token_id,
    createdAt: row.created_at,
  };
}

export async function createRefreshToken(input: {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
}): Promise<RefreshTokenRecord> {
  const res = await pool.query<RefreshTokenRow>(
    `
    INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
    VALUES ($1, $2, $3, $4)
    RETURNING id, user_id, family_id, token_hash, expires_at, revoked_at, replaced_by_token_id, created_at
    `,
    [input.userId, input.familyId, input.tokenHash, input.expiresAt]
  );

  return mapRow(res.rows[0]!);
}

export async function findRefreshTokenByHash(
  tokenHash: string
): Promise<RefreshTokenRecord | null> {
  const res = await pool.query<RefreshTokenRow>(
    `
    SELECT id, user_id, family_id, token_hash, expires_at, revoked_at, replaced_by_token_id, created_at
    FROM refresh_tokens
    WHERE token_hash = $1
    LIMIT 1
    `,
    [tokenHash]
  );

  const row = res.rows[0];
  return row ? mapRow(row) : null;
}

export async function revokeTokenFamily(familyId: string): Promise<void> {
  await pool.query(
    `
    UPDATE refresh_tokens
    SET revoked_at = COALESCE(revoked_at, NOW())
    WHERE family_id = $1 AND revoked_at IS NULL
    `,
    [familyId]
  );
}

export async function revokeRefreshTokenByHash(tokenHash: string): Promise<boolean> {
  const res = await pool.query(
    `
    UPDATE refresh_tokens
    SET revoked_at = NOW()
    WHERE token_hash = $1 AND revoked_at IS NULL
    `,
    [tokenHash]
  );

  return (res.rowCount ?? 0) > 0;
}

export async function rotateRefreshToken(input: {
  oldTokenId: string;
  userId: string;
  familyId: string;
  newTokenHash: string;
  newExpiresAt: Date;
}): Promise<{ rotated: true; newTokenId: string } | { rotated: false }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const inserted = await client.query<{ id: string }>(
      `
      INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
      VALUES ($1, $2, $3, $4)
      RETURNING id
      `,
      [input.userId, input.familyId, input.newTokenHash, input.newExpiresAt]
    );

    const newTokenId = inserted.rows[0]!.id;

    const updated = await client.query(
      `
      UPDATE refresh_tokens
      SET revoked_at = NOW(), replaced_by_token_id = $1
      WHERE id = $2 AND revoked_at IS NULL
      `,
      [newTokenId, input.oldTokenId]
    );

    if ((updated.rowCount ?? 0) === 0) {
      await client.query("ROLLBACK");
      await revokeTokenFamily(input.familyId);
      return { rotated: false };
    }

    await client.query("COMMIT");
    return { rotated: true, newTokenId };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
