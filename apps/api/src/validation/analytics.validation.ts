import { z } from "zod";

export const fastApiWorkloadItemSchema = z.object({
  assignee: z.string().min(1),
  total: z.number().int().nonnegative(),
  open: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
});

export const fastApiAnalyticsSummarySchema = z.object({
  organizationId: z.string().min(1),
  totalTasks: z.number().int().nonnegative(),
  byStatus: z.object({
    todo: z.number().int().nonnegative(),
    in_progress: z.number().int().nonnegative(),
    in_review: z.number().int().nonnegative(),
    done: z.number().int().nonnegative(),
  }),
  byPriority: z.object({
    low: z.number().int().nonnegative(),
    medium: z.number().int().nonnegative(),
    high: z.number().int().nonnegative(),
    urgent: z.number().int().nonnegative(),
  }),
  overdueCount: z.number().int().nonnegative(),
  completionRate: z.number().min(0).max(100),
  avgCycleTimeHours: z.number().nonnegative().nullable(),
  healthStatus: z.enum(["healthy", "at_risk", "critical"]),
  workloadByAssignee: z.array(fastApiWorkloadItemSchema),
});

export type FastApiAnalyticsSummary = z.infer<typeof fastApiAnalyticsSummarySchema>;
