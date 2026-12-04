import type { Request, Response } from "express";
import * as authService from "../services/auth.service.js";
import { unauthorized } from "../utils/errors.js";
import {
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
} from "../validation/auth.validation.js";

export async function registerHandler(req: Request, res: Response): Promise<void> {
  const input = registerSchema.parse(req.body);
  const result = await authService.register(input);
  res.status(201).json(result);
}

export async function loginHandler(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const result = await authService.login(input);
  res.status(200).json(result);
}

export async function refreshHandler(req: Request, res: Response): Promise<void> {
  const input = refreshSchema.parse(req.body);
  const result = await authService.refresh(input);
  res.status(200).json(result);
}

export async function logoutHandler(req: Request, res: Response): Promise<void> {
  const input = logoutSchema.parse(req.body);
  const result = await authService.logout(input);
  res.status(200).json(result);
}

export async function meHandler(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw unauthorized("UNAUTHORIZED", "Authentication required");
  }
  const user = await authService.getMe(req.user.id);
  res.status(200).json({ user });
}
