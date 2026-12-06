import * as notificationRepo from "../repositories/notification.repository.js";
import type { NotificationJobRecord } from "../repositories/notification.repository.js";

export interface WorkerProcessResult {
  claimed: number;
  completed: number;
  failed: number;
  notificationsCreated: number;
}

function buildDefaultMessage(job: NotificationJobRecord): string {
  const title =
    typeof job.payload.taskTitle === "string" && job.payload.taskTitle.trim()
      ? job.payload.taskTitle.trim()
      : "a task";
  if (job.eventType === "task.assigned") {
    return `You were assigned to "${title}".`;
  }
  return `Notification event "${job.eventType}" processed.`;
}

export async function listMyNotifications(input: {
  organizationId: string;
  recipientUserId: string;
  limit: number;
  offset: number;
}) {
  return notificationRepo.listNotificationsForUserInOrg(input);
}

export const DEFAULT_STALE_PROCESSING_SECONDS = 300;

export async function processPendingNotificationJobs(options?: {
  limit?: number;
  organizationId?: string;
  retryDelaySeconds?: number;
  staleAfterSeconds?: number;
  deliverFn?: (job: NotificationJobRecord) => Promise<void>;
}): Promise<WorkerProcessResult> {
  const limit = options?.limit ?? 25;
  const retryDelaySeconds = options?.retryDelaySeconds ?? 0;
  const staleAfterSeconds = options?.staleAfterSeconds ?? DEFAULT_STALE_PROCESSING_SECONDS;

  await notificationRepo.reclaimStaleProcessingJobs({
    staleAfterSeconds,
    organizationId: options?.organizationId,
  });

  const jobs = await notificationRepo.claimDueNotificationJobs({
    limit,
    organizationId: options?.organizationId,
  });

  let completed = 0;
  let failed = 0;
  let notificationsCreated = 0;

  for (const job of jobs) {
    try {
      if (options?.deliverFn) {
        await options.deliverFn(job);
      }

      const outcome = await notificationRepo.completeNotificationJobWithDelivery({
        job,
        message: buildDefaultMessage(job),
      });

      completed += 1;
      if (outcome.notificationCreated) {
        notificationsCreated += 1;
      }
    } catch (err) {
      failed += 1;
      const msg = err instanceof Error ? err.message : "Notification delivery failed";
      await notificationRepo.markNotificationJobFailed({
        jobId: job.id,
        errorMessage: msg,
        retryDelaySeconds,
      });
    }
  }

  return {
    claimed: jobs.length,
    completed,
    failed,
    notificationsCreated,
  };
}
