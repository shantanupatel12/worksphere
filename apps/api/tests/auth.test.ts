import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { closePool, pool } from "../src/db/pool.js";
import { hashToken } from "../src/utils/crypto.js";

const app = createApp();
const createdUserIds: string[] = [];

function makeTestEmail(tag: string): string {
  return `vitest.${tag}.${crypto.randomUUID()}@example.test`;
}

describe("Auth API (/api/v1/auth)", () => {
  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUserIds]);
    }
    await closePool();
  });

  it("registers a new user and returns tokens without exposing passwordHash", async () => {
    const email = makeTestEmail("register");
    const res = await request(app).post("/api/v1/auth/register").send({
      email,
      fullName: "Test User",
      password: "StrongPassword123!",
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: email.toLowerCase(),
      fullName: "Test User",
      platformRole: "user",
      isActive: true,
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.password_hash).toBeUndefined();
    expect(typeof res.body.accessToken).toBe("string");
    expect(typeof res.body.refreshToken).toBe("string");
    expect(typeof res.body.expiresIn).toBe("number");

    createdUserIds.push(res.body.user.id);
  });

  it("rejects duplicate email registration (case-insensitive) with 409", async () => {
    const email = makeTestEmail("dup");
    const first = await request(app).post("/api/v1/auth/register").send({
      email,
      fullName: "First User",
      password: "StrongPassword123!",
    });
    expect(first.status).toBe(201);
    createdUserIds.push(first.body.user.id);

    const second = await request(app).post("/api/v1/auth/register").send({
      email: email.toUpperCase(),
      fullName: "Second User",
      password: "StrongPassword123!",
    });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("EMAIL_ALREADY_EXISTS");
    expect(second.body.error.requestId).toBeTruthy();
  });

  it("rejects invalid registration and login payloads with 400 VALIDATION_ERROR", async () => {
    const badRegister = await request(app).post("/api/v1/auth/register").send({
      email: "not-an-email",
      fullName: "   ",
      password: "short",
    });

    expect(badRegister.status).toBe(400);
    expect(badRegister.body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(badRegister.body.error.details)).toBe(true);

    const badLogin = await request(app).post("/api/v1/auth/login").send({
      email: "bad",
      password: "",
    });
    expect(badLogin.status).toBe(400);
    expect(badLogin.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects wrong password and unknown email on login with 401", async () => {
    const email = makeTestEmail("login-fail");
    const reg = await request(app).post("/api/v1/auth/register").send({
      email,
      fullName: "Login Test",
      password: "CorrectPassword123!",
    });
    expect(reg.status).toBe(201);
    createdUserIds.push(reg.body.user.id);

    const wrongPass = await request(app).post("/api/v1/auth/login").send({
      email,
      password: "WrongPassword123!",
    });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.error.code).toBe("INVALID_CREDENTIALS");

    const unknownEmail = await request(app).post("/api/v1/auth/login").send({
      email: makeTestEmail("missing"),
      password: "CorrectPassword123!",
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rotates refresh tokens and revokes entire family on token reuse", async () => {
    const email = makeTestEmail("rotate");
    const reg = await request(app).post("/api/v1/auth/register").send({
      email,
      fullName: "Rotate User",
      password: "StrongPassword123!",
    });
    expect(reg.status).toBe(201);
    createdUserIds.push(reg.body.user.id);

    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email,
      password: "StrongPassword123!",
    });
    expect(loginRes.status).toBe(200);
    const originalRefreshToken: string = loginRes.body.refreshToken;

    const refreshRes = await request(app).post("/api/v1/auth/refresh").send({
      refreshToken: originalRefreshToken,
    });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.refreshToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).not.toBe(originalRefreshToken);
    const rotatedRefreshToken: string = refreshRes.body.refreshToken;

    // Verify replacement tracking in database
    const oldHash = hashToken(originalRefreshToken);
    const newHash = hashToken(rotatedRefreshToken);
    const dbCheck = await pool.query<{
      token_hash: string;
      revoked_at: Date | null;
      replaced_by_token_id: string | null;
      id: string;
    }>(
      "SELECT id, token_hash, revoked_at, replaced_by_token_id FROM refresh_tokens WHERE token_hash = ANY($1::varchar[])",
      [[oldHash, newHash]]
    );
    const oldRow = dbCheck.rows.find((r) => r.token_hash === oldHash);
    const newRow = dbCheck.rows.find((r) => r.token_hash === newHash);
    expect(oldRow?.revoked_at).not.toBeNull();
    expect(oldRow?.replaced_by_token_id).toBe(newRow?.id);

    // Reusing the already-rotated original refresh token must trigger reuse detection
    const reuseRes = await request(app).post("/api/v1/auth/refresh").send({
      refreshToken: originalRefreshToken,
    });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe("REFRESH_TOKEN_REUSED");

    // Because the whole family was revoked, the newer rotated token must also fail
    const compromisedFollowup = await request(app).post("/api/v1/auth/refresh").send({
      refreshToken: rotatedRefreshToken,
    });
    expect(compromisedFollowup.status).toBe(401);
    expect(compromisedFollowup.body.error.code).toBe("REFRESH_TOKEN_REUSED");
  });

  it("revokes refresh token on logout and enforces authentication on /api/v1/auth/me", async () => {
    const email = makeTestEmail("logout-me");
    const reg = await request(app).post("/api/v1/auth/register").send({
      email,
      fullName: "Protected Route User",
      password: "StrongPassword123!",
    });
    expect(reg.status).toBe(201);
    createdUserIds.push(reg.body.user.id);

    // /me without token -> 401
    const unauthMe = await request(app).get("/api/v1/auth/me");
    expect(unauthMe.status).toBe(401);
    expect(unauthMe.body.error.code).toBe("MISSING_ACCESS_TOKEN");

    // /me with refresh token instead of access token -> 401
    const wrongTokenType = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${reg.body.refreshToken}`);
    expect(wrongTokenType.status).toBe(401);
    expect(wrongTokenType.body.error.code).toBe("INVALID_ACCESS_TOKEN");

    // /me with valid access token -> 200
    const validMe = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${reg.body.accessToken}`);
    expect(validMe.status).toBe(200);
    expect(validMe.body.user).toMatchObject({
      id: reg.body.user.id,
      email: email.toLowerCase(),
      fullName: "Protected Route User",
      platformRole: "user",
    });

    // Logout revokes refresh token in DB
    const logoutRes = await request(app).post("/api/v1/auth/logout").send({
      refreshToken: reg.body.refreshToken,
    });
    expect(logoutRes.status).toBe(200);

    // Refreshing with logged-out token -> 401
    const afterLogout = await request(app).post("/api/v1/auth/refresh").send({
      refreshToken: reg.body.refreshToken,
    });
    expect(afterLogout.status).toBe(401);
  });
});
