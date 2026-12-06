import { Router } from "express";
import {
  loginHandler,
  logoutHandler,
  meHandler,
  refreshHandler,
  registerHandler,
} from "../controllers/auth.controller.js";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { createRateLimiter, loginRateLimitKey } from "../middleware/rateLimit.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export interface AuthRateLimitOptions {
  windowMs?: number;
  registerMax?: number;
  loginMax?: number;
  refreshMax?: number;
}

export function createAuthRouter(options?: AuthRateLimitOptions): Router {
  const router = Router();
  const isTestEnv = env.NODE_ENV === "test";
  const windowMs = options?.windowMs ?? 15 * 60 * 1000;

  const registerLimiter = createRateLimiter({
    keyPrefix: "auth-register",
    windowMs,
    max: options?.registerMax ?? (isTestEnv ? 10_000 : 15),
    message: "Too many registration attempts. Please try again later.",
  });

  const loginLimiter = createRateLimiter({
    keyPrefix: "auth-login",
    windowMs,
    max: options?.loginMax ?? (isTestEnv ? 10_000 : 20),
    message: "Too many login attempts. Please try again later.",
    keyGenerator: loginRateLimitKey,
  });

  const refreshLimiter = createRateLimiter({
    keyPrefix: "auth-refresh",
    windowMs,
    max: options?.refreshMax ?? (isTestEnv ? 10_000 : 60),
    message: "Too many token refresh attempts. Please try again later.",
  });

  router.post("/register", registerLimiter, asyncHandler(registerHandler));
  router.post("/login", loginLimiter, asyncHandler(loginHandler));
  router.post("/refresh", refreshLimiter, asyncHandler(refreshHandler));
  router.post("/logout", asyncHandler(logoutHandler));
  router.get("/me", requireAuth, asyncHandler(meHandler));

  return router;
}

export const authRouter = createAuthRouter();
