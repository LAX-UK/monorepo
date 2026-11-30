import { z } from "zod";

const rawSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3002),
  REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
  API_URL: z.string().url().default("http://localhost:3001"),
  OIDC_ISSUER_URL: z.string().url().optional(),
  OIDC_INTERNAL_BASE_URL: z.string().url().optional(),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  SENTRY_DSN_WS: z.preprocess((val) => (val === "" ? undefined : val), z.string().url().optional()),
});

export const envSchema = rawSchema
  .superRefine((e, ctx) => {
    if (e.NODE_ENV !== "production") return;
    // The localhost default is a dev convenience; in production a missing issuer must stop
    // start-up rather than silently trust tokens from localhost (same rule as apps/auth).
    if (!e.OIDC_ISSUER_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "OIDC_ISSUER_URL is required in NODE_ENV=production",
        path: ["OIDC_ISSUER_URL"],
      });
    } else if (e.OIDC_ISSUER_URL.includes("localhost") || e.OIDC_ISSUER_URL.includes("127.0.0.1")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `OIDC_ISSUER_URL must not reference localhost in NODE_ENV=production: ${e.OIDC_ISSUER_URL}`,
        path: ["OIDC_ISSUER_URL"],
      });
    }
  })
  .transform((e) => ({ ...e, OIDC_ISSUER_URL: e.OIDC_ISSUER_URL ?? "http://localhost:3003" }));

export type WsEnv = z.output<typeof envSchema>;

export function loadWsEnv(): WsEnv {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(parsed.error.flatten());
    throw new Error("Invalid WS environment variables");
  }
  return parsed.data;
}
