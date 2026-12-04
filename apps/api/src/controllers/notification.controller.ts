import type { Request, Response } from "express";
import * as notificationWorker from "../services/notificationWorker.service.js";
import { paginationQuerySchema } from "../validation/organization.validation.js";
import { processJobsSchema } from "../validation/task.validation.js";

export async function listNotificationsHandler(req: Request, res: Response): Promise<void> {
  const { limit, offset } = paginationQuerySchema.parse(req.query);
  const notifications = await notificationWorker.listMyNotifications({
    organizationId: req.tenant!.organizationId,
    recipientUserId: req.user!.id,
    limit,
    offset,
  });
  res.status(200).json({
    notifications,
    pagination: { limit, offset },
  });
}

export async function processNotificationJobsHandler(
  req: Request,
  res: Response
): Promise<void> {
  const { limit } = processJobsSchema.parse(req.body ?? {});
  const result = await notificationWorker.processPendingNotificationJobs({
    limit,
    organizationId: req.tenant!.organizationId,
  });
  res.status(200).json({ result });
}
