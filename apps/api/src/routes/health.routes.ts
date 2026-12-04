import { Router } from "express";
import { getHealth, getReady } from "../controllers/health.controller.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const healthRouter = Router();

healthRouter.get("/health", getHealth);
healthRouter.get("/ready", asyncHandler(getReady));
