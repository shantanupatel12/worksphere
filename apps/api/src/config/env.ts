import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../../../..");

dotenv.config({ path: path.join(repoRoot, ".env") });

const isPlaceholder = (value: string) =>
  /replace[-_]with/i.test(value);

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().min(1).default("http://localhost:3000"),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine((v) => /^postgres(ql)?:\/\//.test(v), "DATABASE_URL must be a PostgreSQL URL")
    .refine((v) => !isPlaceholder(v), "DATABASE_URL still contains a placeholder"),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 characters")
    .refine((v) => !isPlaceholder(v), "JWT_ACCESS_SECRET still contains a placeholder"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, "JWT_REFRESH_SECRET must be at least 32 characters")
    .refine((v) => !isPlaceholder(v), "JWT_REFRESH_SECRET still contains a placeholder"),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  ANALYTICS_SERVICE_URL: z.string().trim().optional().default(""),
  ANALYTICS_SERVICE_KEY: z.string().trim().optional().default(""),
  ANALYTICS_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(10000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  throw new Error(`Invalid environment configuration: ${issues.join("; ")}`);
}

if (parsed.data.JWT_ACCESS_SECRET === parsed.data.JWT_REFRESH_SECRET) {
  throw new Error("Invalid environment configuration: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ");
}

export const env = parsed.data;
