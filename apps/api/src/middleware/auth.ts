import type { NextFunction, Request, Response } from "express";
import * as userRepo from "../repositories/user.repository.js";
import { verifyAccessJwt } from "../services/auth.service.js";
import { unauthorized } from "../utils/errors.js";

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.header("authorization");
    if (!header || !header.startsWith("Bearer ")) {
      throw unauthorized("MISSING_ACCESS_TOKEN", "Authorization Bearer token is required");
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      throw unauthorized("MISSING_ACCESS_TOKEN", "Authorization Bearer token is required");
    }

    const claims = verifyAccessJwt(token);
    const user = await userRepo.findUserById(claims.sub);
    if (!user || !user.isActive) {
      throw unauthorized("ACCOUNT_INACTIVE", "User account is unavailable");
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      platformRole: user.platformRole,
    };

    next();
  } catch (err) {
    next(err);
  }
}
