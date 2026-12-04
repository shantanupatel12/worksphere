import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import * as refreshTokenRepo from "../repositories/refreshToken.repository.js";
import * as userRepo from "../repositories/user.repository.js";
import { hashPassword, hashToken, verifyPassword } from "../utils/crypto.js";
import { conflict, unauthorized } from "../utils/errors.js";
import type {
  LoginInput,
  LogoutInput,
  RefreshInput,
  RegisterInput,
} from "../validation/auth.validation.js";

interface AccessTokenClaims {
  sub: string;
  email: string;
  platformRole: "user" | "platform_admin";
  typ: "access";
}

interface RefreshTokenClaims {
  sub: string;
  fid: string;
  jti: string;
  typ: "refresh";
}

function signAccessToken(user: userRepo.PublicUser): string {
  const payload: AccessTokenClaims = {
    sub: user.id,
    email: user.email,
    platformRole: user.platformRole,
    typ: "access",
  };

  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
  });
}

function signRefreshToken(userId: string, familyId: string): { token: string; expiresAt: Date } {
  const ttlSeconds = env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

  const payload: RefreshTokenClaims = {
    sub: userId,
    fid: familyId,
    jti: crypto.randomUUID(),
    typ: "refresh",
  };

  const token = jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: ttlSeconds,
  });

  return { token, expiresAt };
}

function verifyRefreshJwt(rawToken: string): RefreshTokenClaims {
  try {
    const decoded = jwt.verify(rawToken, env.JWT_REFRESH_SECRET) as Partial<RefreshTokenClaims>;
    if (!decoded.sub || !decoded.fid || decoded.typ !== "refresh") {
      throw unauthorized("INVALID_REFRESH_TOKEN", "Invalid refresh token");
    }
    return decoded as RefreshTokenClaims;
  } catch (err) {
    if (err instanceof Error && err.name === "TokenExpiredError") {
      throw unauthorized("REFRESH_TOKEN_EXPIRED", "Refresh token has expired");
    }
    throw unauthorized("INVALID_REFRESH_TOKEN", "Invalid refresh token");
  }
}

export function verifyAccessJwt(rawToken: string): AccessTokenClaims {
  try {
    const decoded = jwt.verify(rawToken, env.JWT_ACCESS_SECRET) as Partial<AccessTokenClaims>;
    if (!decoded.sub || !decoded.email || decoded.typ !== "access") {
      throw unauthorized("INVALID_ACCESS_TOKEN", "Invalid access token");
    }
    return decoded as AccessTokenClaims;
  } catch (err) {
    if (err instanceof Error && err.name === "TokenExpiredError") {
      throw unauthorized("ACCESS_TOKEN_EXPIRED", "Access token has expired");
    }
    throw unauthorized("INVALID_ACCESS_TOKEN", "Invalid access token");
  }
}

async function issueSessionTokens(user: userRepo.PublicUser) {
  const familyId = crypto.randomUUID();
  const { token: refreshToken, expiresAt } = signRefreshToken(user.id, familyId);

  await refreshTokenRepo.createRefreshToken({
    userId: user.id,
    familyId,
    tokenHash: hashToken(refreshToken),
    expiresAt,
  });

  return {
    accessToken: signAccessToken(user),
    refreshToken,
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
  };
}

export async function register(input: RegisterInput) {
  const existing = await userRepo.findUserByEmail(input.email);
  if (existing) {
    throw conflict("EMAIL_ALREADY_EXISTS", "An account with this email already exists");
  }

  const passwordHash = await hashPassword(input.password);

  let user: userRepo.PublicUser;
  try {
    user = await userRepo.createUser({
      email: input.email,
      fullName: input.fullName,
      passwordHash,
    });
  } catch (err) {
    const pgCode = (err as { code?: string }).code;
    if (pgCode === "23505") {
      throw conflict("EMAIL_ALREADY_EXISTS", "An account with this email already exists");
    }
    throw err;
  }

  const tokens = await issueSessionTokens(user);
  return { user, ...tokens };
}

export async function login(input: LoginInput) {
  const user = await userRepo.findUserByEmail(input.email);
  if (!user || !user.isActive) {
    throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password");
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw unauthorized("INVALID_CREDENTIALS", "Invalid email or password");
  }

  const publicUser: userRepo.PublicUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    platformRole: user.platformRole,
    isActive: user.isActive,
    createdAt: user.createdAt,
  };

  const tokens = await issueSessionTokens(publicUser);
  return { user: publicUser, ...tokens };
}

export async function refresh(input: RefreshInput) {
  verifyRefreshJwt(input.refreshToken);

  const tokenHash = hashToken(input.refreshToken);
  const stored = await refreshTokenRepo.findRefreshTokenByHash(tokenHash);

  if (!stored) {
    throw unauthorized("INVALID_REFRESH_TOKEN", "Invalid refresh token");
  }

  // Reuse detection: presenting an already-revoked token revokes the entire token family
  if (stored.revokedAt !== null) {
    await refreshTokenRepo.revokeTokenFamily(stored.familyId);
    throw unauthorized("REFRESH_TOKEN_REUSED", "Refresh token reuse detected");
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    throw unauthorized("REFRESH_TOKEN_EXPIRED", "Refresh token has expired");
  }

  const user = await userRepo.findUserById(stored.userId);
  if (!user || !user.isActive) {
    await refreshTokenRepo.revokeTokenFamily(stored.familyId);
    throw unauthorized("ACCOUNT_INACTIVE", "User account is unavailable");
  }

  const { token: newRefreshToken, expiresAt: newExpiresAt } = signRefreshToken(
    user.id,
    stored.familyId
  );

  const rotation = await refreshTokenRepo.rotateRefreshToken({
    oldTokenId: stored.id,
    userId: user.id,
    familyId: stored.familyId,
    newTokenHash: hashToken(newRefreshToken),
    newExpiresAt,
  });

  if (!rotation.rotated) {
    throw unauthorized("REFRESH_TOKEN_REUSED", "Refresh token reuse detected");
  }

  return {
    accessToken: signAccessToken(user),
    refreshToken: newRefreshToken,
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
  };
}

export async function logout(input: LogoutInput): Promise<{ message: string }> {
  verifyRefreshJwt(input.refreshToken);
  const tokenHash = hashToken(input.refreshToken);
  await refreshTokenRepo.revokeRefreshTokenByHash(tokenHash);
  return { message: "Logged out successfully" };
}

export async function getMe(userId: string): Promise<userRepo.PublicUser> {
  const user = await userRepo.findUserById(userId);
  if (!user || !user.isActive) {
    throw unauthorized("ACCOUNT_INACTIVE", "User account is unavailable");
  }
  return user;
}
