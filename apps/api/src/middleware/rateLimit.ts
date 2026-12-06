import type { NextFunction, Request, Response } from "express";
import { tooManyRequests } from "../utils/errors.js";

export interface RateLimiterOptions {
  keyPrefix: string;
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/** Extracts the client IP respecting Express `trust proxy` configuration. */
export function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

/** Builds a key combining client IP and normalized (trimmed, lowercased) email for login limits. */
export function loginRateLimitKey(req: Request): string {
  const ip = getClientIp(req);
  const rawEmail =
    req.body && typeof req.body === "object" && "email" in req.body
      ? (req.body as { email?: unknown }).email
      : undefined;
  const normalizedEmail =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  return `${ip}:${normalizedEmail}`;
}

/** In-memory fixed-window rate limiter middleware. */
export function createRateLimiter(options: RateLimiterOptions) {
  const store = new Map<string, RateLimitBucket>();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();

    if (store.size > 1000) {
      for (const [k, entry] of store.entries()) {
        if (entry.resetAt <= now) {
          store.delete(k);
        }
      }
    }

    const identity = options.keyGenerator ? options.keyGenerator(req) : getClientIp(req);
    const bucketKey = `${options.keyPrefix}:${identity}`;
    const existing = store.get(bucketKey);

    let bucket: RateLimitBucket;
    if (!existing || existing.resetAt <= now) {
      bucket = { count: 1, resetAt: now + options.windowMs };
      store.set(bucketKey, bucket);
    } else {
      bucket = existing;
      bucket.count += 1;
    }

    const remaining = Math.max(0, options.max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader("RateLimit-Limit", String(options.max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (bucket.count > options.max) {
      res.setHeader("Retry-After", String(resetSeconds));
      next(
        tooManyRequests(
          "RATE_LIMITED",
          options.message ?? "Too many requests. Please try again later."
        )
      );
      return;
    }

    next();
  };
}
