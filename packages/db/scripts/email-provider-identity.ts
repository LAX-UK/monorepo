import { appendFileSync } from "node:fs";
import {
  collectIdentity,
  renderIdentityReport,
} from "../src/scripts/email-provider-identity-format.js";

/**
 * Read-only: asks Postmark which server the app's own POSTMARK_SERVER_TOKEN belongs to. Calls
 * GET /server and GET /message-streams only. Refuses to run unless APP_ENV=test. Never prints the
 * token, only a short fingerprint of it.
 */
async function main(): Promise<void> {
  if (process.env.APP_ENV !== "test") throw new Error("Refusing to run: APP_ENV must be test");
  const token = process.env.POSTMARK_SERVER_TOKEN;
  if (!token) throw new Error("POSTMARK_SERVER_TOKEN is not set for the app");
  const data = await collectIdentity(token, {
    transactional: process.env.POSTMARK_TRANSACTIONAL_STREAM || "outbound",
    broadcast: process.env.POSTMARK_BROADCAST_STREAM || "broadcast",
  });
  const report = renderIdentityReport(data);
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "email provider identity failed");
  process.exit(1);
});
