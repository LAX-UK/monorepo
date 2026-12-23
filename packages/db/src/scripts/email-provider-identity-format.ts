/**
 * Pure logic for the read-only "does the app send through the Postmark server behind the GitHub
 * secret" report. The repository is public, so nothing here renders the token (only a short SHA-256
 * fingerprint), an address, a subject or a message body. Message ids come from the app's own
 * database; each is looked up on the server the GitHub secret belongs to, GET only.
 */

import { createHash } from "node:crypto";
import { LONDON_TIME_ZONE, formatTimeWithZone } from "@auction/datetime";

export const POSTMARK_API = "https://api.postmarkapp.com";
export const FINGERPRINT_LENGTH = 8;
export const MAX_MESSAGES = 10;
export const LOOKBACK_HOURS = 72;
export const FETCH_TIMEOUT_MS = 15_000;

/**
 * First FINGERPRINT_LENGTH hex characters of the SHA-256 of the token: enough to compare two tokens.
 * Same algorithm as tokenFingerprint in scripts/ci/postmark-delivery-report.mjs; both are pinned by
 * the known-answer vector ("known-answer-token" -> 62e8b199) in each test file.
 */
export function tokenFingerprint(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, FINGERPRINT_LENGTH);
}

export interface SentMessage {
  messageId: string;
  createdAt: Date;
}

export const CONSOLE_ID_PREFIX = "console-";
export const CONSOLE_LABEL = "console provider (not sent to Postmark)";

export type LookupOutcome =
  | { found: false; console?: true }
  | { found: true; latestEvent: "Delivered" | "Bounced" | "Transient" | "none yet" };

export interface IdentityReportData {
  fingerprint: string;
  /** Set when GET /server refused the token (401, or 422 with ErrorCode 10); nothing else is then known. */
  refusedStatus?: number;
  /** Plain text for any other failure (network, 5xx, timeout). Never carries the token. */
  problem?: string;
  serverName?: string;
  deliveryType?: string;
  messages: { createdAt: Date; outcome: LookupOutcome }[];
}

const flat = (text: unknown, limit = 80): string => {
  const out = String(text ?? "")
    .replace(/[|`\r\n]+/gu, " ")
    .trim();
  return out.length > limit ? `${out.slice(0, limit - 1)}…` : out;
};

export class PostmarkRefusedError extends Error {
  constructor(readonly status: number) {
    super(`Postmark refused the token (${status})`);
  }
}

class NotFoundError extends Error {}

const ERROR_CODE_BAD_TOKEN = 10;
const ERROR_CODE_UNKNOWN_MESSAGE = 701;

async function errorCodeOf(response: Response): Promise<number | undefined> {
  try {
    const body = (await response.json()) as { ErrorCode?: unknown };
    return typeof body.ErrorCode === "number" ? body.ErrorCode : undefined;
  } catch {
    return undefined;
  }
}

/**
 * GET only: no method, no body. For "server" calls a 401, or a 422 with ErrorCode 10, means the
 * token was refused. For "message" calls Postmark answers 422 with ErrorCode 701 for an id it does
 * not know (404 is an endpoint or entity that does not exist); both mean "not on this server".
 */
async function getJson(
  fetchImpl: typeof fetch,
  token: string,
  path: string,
  kind: "server" | "message",
): Promise<Record<string, unknown>> {
  const response = await fetchImpl(`${POSTMARK_API}${path}`, {
    headers: { Accept: "application/json", "X-Postmark-Server-Token": token },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (kind === "server") {
    if (response.status === 401) throw new PostmarkRefusedError(401);
    if (response.status === 422 && (await errorCodeOf(response)) === ERROR_CODE_BAD_TOKEN) {
      throw new PostmarkRefusedError(422);
    }
  } else {
    if (response.status === 404) throw new NotFoundError();
    if (response.status === 422 && (await errorCodeOf(response)) === ERROR_CODE_UNKNOWN_MESSAGE) {
      throw new NotFoundError();
    }
  }
  if (!response.ok) throw new Error(`Postmark answered ${response.status}`);
  return (await response.json()) as Record<string, unknown>;
}

export function latestEventType(
  details: Record<string, unknown>,
): "Delivered" | "Bounced" | "Transient" | "none yet" {
  const events =
    (details.MessageEvents as { Type?: unknown; ReceivedAt?: unknown }[] | undefined) ?? [];
  const known = events
    .filter((e) => e.Type === "Delivered" || e.Type === "Bounced" || e.Type === "Transient")
    .sort((a, b) => String(a.ReceivedAt ?? "").localeCompare(String(b.ReceivedAt ?? "")));
  const last = known[known.length - 1];
  return last ? (last.Type as "Delivered" | "Bounced" | "Transient") : "none yet";
}

/** Calls GET /server, then GET /messages/outbound/{id}/details per id. Read-only. */
export async function collectIdentity(
  token: string,
  messages: SentMessage[],
  fetchImpl: typeof fetch = fetch,
): Promise<IdentityReportData> {
  const base: IdentityReportData = { fingerprint: tokenFingerprint(token), messages: [] };
  try {
    const server = await getJson(fetchImpl, token, "/server", "server");
    const withServer: IdentityReportData = {
      ...base,
      serverName: String(server.Name ?? "(unnamed)"),
      deliveryType: String(server.DeliveryType ?? "(unknown)"),
    };
    const results: IdentityReportData["messages"] = [];
    try {
      for (const message of messages) {
        let outcome: LookupOutcome;
        if (isConsoleMessageId(message.messageId)) {
          // Written by ConsoleEmailSender: never sent to Postmark, so not looked up.
          outcome = { found: false, console: true };
        } else {
          try {
            const details = await getJson(
              fetchImpl,
              token,
              `/messages/outbound/${encodeURIComponent(message.messageId)}/details`,
              "message",
            );
            outcome = { found: true, latestEvent: latestEventType(details) };
          } catch (error) {
            if (!(error instanceof NotFoundError)) throw error;
            outcome = { found: false };
          }
        }
        results.push({ createdAt: message.createdAt, outcome });
      }
    } catch (error) {
      // The server is known; keep its name and report only that the lookups failed.
      return { ...withServer, messages: results, problem: problemText(error) };
    }
    return { ...withServer, messages: results };
  } catch (error) {
    if (error instanceof PostmarkRefusedError) return { ...base, refusedStatus: error.status };
    return { ...base, problem: problemText(error) };
  }
}

/** Message only: a fetch error can carry request details. */
function problemText(error: unknown): string {
  return flat(error instanceof Error ? error.message : "request failed", 120);
}

export function isConsoleMessageId(messageId: string): boolean {
  return messageId.startsWith(CONSOLE_ID_PREFIX);
}

/** True when the run should exit non-zero: token refused, or Postmark could not be read. */
export function isFailure(data: IdentityReportData): boolean {
  return data.refusedStatus !== undefined || data.problem !== undefined;
}

export function conclusion(data: IdentityReportData): string {
  if (data.messages.length === 0)
    return `No sent emails with a provider message id in the last ${LOOKBACK_HOURS} hours, so nothing to compare.`;
  const consoleCount = data.messages.filter((m) => !m.outcome.found && m.outcome.console).length;
  const total = data.messages.length - consoleCount;
  if (total === 0) return "The app is not sending through Postmark.";
  const found = data.messages.filter((m) => m.outcome.found).length;
  const note =
    consoleCount > 0
      ? ` ${consoleCount} more ${consoleCount === 1 ? "row was" : "rows were"} from the console provider and not sent to Postmark.`
      : "";
  if (found === total) return `The app sends through this server.${note}`;
  if (found === 0)
    return `The app sends through a different Postmark server than the GitHub secret.${note}`;
  return `Mixed: ${found} of ${total} message ids are on this server and ${total - found} are not.${note}`;
}

export function renderIdentityReport(data: IdentityReportData): string {
  const lines = ["# Email provider identity", ""];
  if (data.refusedStatus !== undefined) {
    lines.push(
      `**Token refused (HTTP ${data.refusedStatus}).** The GitHub secret is invalid, revoked or not a server token.`,
      "",
    );
  } else if (data.problem) {
    lines.push(`**Could not read the Postmark server:** ${data.problem}`, "");
  }
  lines.push(
    "| Item | Value |",
    "| --- | --- |",
    `| Token fingerprint (SHA-256, first ${FINGERPRINT_LENGTH}) | \`${data.fingerprint}\` |`,
  );
  if (data.serverName !== undefined) {
    lines.push(
      `| Server name (GitHub secret) | ${flat(data.serverName)} |`,
      `| Delivery type | ${flat(data.deliveryType)} |`,
    );
  }
  if (!isFailure(data)) {
    lines.push(
      "",
      "| Sent at (London) | Found on this server | Latest delivery event |",
      "| --- | --- | --- |",
    );
    for (const m of data.messages) {
      const time = formatTimeWithZone(m.createdAt, LONDON_TIME_ZONE);
      lines.push(
        m.outcome.found
          ? `| ${time} | yes | ${m.outcome.latestEvent} |`
          : m.outcome.console
            ? `| ${time} | ${CONSOLE_LABEL} | - |`
            : `| ${time} | no | - |`,
      );
    }
    lines.push("", `**${conclusion(data)}**`);
  }
  lines.push("");
  return lines.join("\n");
}
