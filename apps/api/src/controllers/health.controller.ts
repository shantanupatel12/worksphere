import type { Request, Response } from "express";
import { checkDbReadiness } from "../db/pool.js";

export function getHealth(req: Request, res: Response): void {
  res.status(200).json({
    status: "ok",
    service: "worksphere-api",
    timestamp: new Date().toISOString(),
    requestId: req.requestId,
  });
}

export async function getReady(req: Request, res: Response): Promise<void> {
  try {
    await checkDbReadiness();
    res.status(200).json({
      status: "ready",
      database: "connected",
      timestamp: new Date().toISOString(),
      requestId: req.requestId,
    });
  } catch {
    res.status(503).json({
      status: "not_ready",
      database: "disconnected",
      timestamp: new Date().toISOString(),
      requestId: req.requestId,
    });
  }
}
