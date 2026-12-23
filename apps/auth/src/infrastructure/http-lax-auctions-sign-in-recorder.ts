import { LAX_AUCTIONS_SIGN_IN_PATH } from "@auction/identity-contracts";
import type { WhiteLabelSignInRecorder } from "../services/white-label-sign-in/white-label-sign-in.ports.js";
import { type IdentityMachineHttpOptions, identityMachinePost } from "./identity-machine-http.js";

/** Longest the call to Bid may run; the sign-in never waits for it. */
export const LAX_AUCTIONS_SIGN_IN_RECORD_TIMEOUT_MS = 2_000;

export type RecorderLog = { warn(fields: Record<string, unknown>, message: string): void };

/**
 * Reports an issued sign-in to Bid over the `/internal/identity` boundary. The request runs on its
 * own timeout and does not depend on the browser's request staying open. Every failure is logged
 * with a cause code only (no subject, token or address) and swallowed.
 */
export class HttpLaxAuctionsSignInRecorder implements WhiteLabelSignInRecorder {
  constructor(
    private readonly options: Omit<IdentityMachineHttpOptions, "timeoutMs">,
    private readonly log: RecorderLog,
  ) {}

  record(subjectId: string): void {
    void this.send(subjectId).catch(() => {
      this.warn({ cause: "unexpected" });
    });
  }

  private async send(subjectId: string): Promise<void> {
    const result = await identityMachinePost(
      { ...this.options, timeoutMs: LAX_AUCTIONS_SIGN_IN_RECORD_TIMEOUT_MS },
      LAX_AUCTIONS_SIGN_IN_PATH,
      { subjectId },
    );
    if (result.kind !== "response") return this.warn({ cause: result.kind });
    if (result.status < 200 || result.status >= 300) {
      this.warn({ cause: "rejected", status: result.status });
    }
  }

  private warn(fields: Record<string, unknown>): void {
    try {
      this.log.warn(fields, "lax_auctions_sign_in_record_failed");
    } catch {
      // Logging must never break a sign-in.
    }
  }
}
