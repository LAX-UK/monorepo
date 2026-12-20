import { type Database, createDb } from "@auction/db";

/**
 * A database handle that runs as one of the application roles, so a test exercises the column
 * grants the API and the worker really have. When the role's own URL is given (the CI jobs that
 * log in as the role) it is used as it is; otherwise the owner URL is used with the session's
 * `role` set at connection start, which the owner may do.
 */
export function dbAsRole(
  ownerUrl: string,
  role: "api_app" | "worker_app",
  roleUrl: string | undefined,
): Database {
  if (roleUrl) return createDb(roleUrl);
  const url = new URL(ownerUrl);
  url.searchParams.set("options", `-c role=${role}`);
  return createDb(url.toString());
}
