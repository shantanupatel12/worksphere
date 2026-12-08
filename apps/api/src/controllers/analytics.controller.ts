import type { Request, Response } from "express";
import { getOrganizationAnalyticsSummary } from "../services/analytics.service.js";

export async function getAnalyticsSummaryHandler(
  req: Request,
  res: Response
): Promise<void> {
  const summary = await getOrganizationAnalyticsSummary({
    organizationId: req.tenant!.organizationId,
    organizationName: req.tenant!.organizationName,
  });

  res.status(200).json({ summary });
}
