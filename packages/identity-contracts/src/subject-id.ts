import { z } from "zod";

/** Identity subject ids are opaque Better Auth ids: short, URL-safe. */
export const identitySubjectIdSchema = z
  .string()
  .min(1)
  .max(191)
  .regex(/^[A-Za-z0-9_-]+$/);
