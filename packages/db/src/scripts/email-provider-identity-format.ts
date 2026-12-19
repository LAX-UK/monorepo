/**
 * Pure logic for the read-only "which Postmark server does the app send through" report. The
 * repository is public, so nothing here ever renders the token: only a short SHA-256 fingerprint,
 * the server name and id, and yes/no answers.
 */

import { createHash } from "node:crypto";

export const POSTMARK_API = "https://api.postmarkapp.com";
/** Postmark's documented shared test token: it accepts API calls but delivers nothing. */
export const POSTMARK_TEST_TOKEN = "POSTMARK_API_TEST";
export const FINGERPRINT_LENGTH = 8;

/** First 8 hex characters of the SHA-256 of the token: enough to compare two tokens. */
export function tokenFingerprint(token: string): string {
  return createHash("sha256").update(token).digest("hex").slice(0, FINGERPRINT_LENGTH);
}

export function isPostmarkTestToken(token: string): boolean {
  return token === POSTMARK_TEST_TOKEN;
}

export interface StreamCheck {
  name: string;
  exists: boolean;
}

export interface IdentityReportData {
  fingerprint: string;
  isTestToken: boolean;
  /** Set when Postmark refused the token (401 or 422); the server fields are then absent. */
  refusedStatus?: number;
  serverName?: string;
  serverId?: string;
  deliveryType?: string;
  streams: { role: string; name: string; exists: boolean | null }[];
  /** Plain text for any other failure (network, 5xx). Never carries the token. */
  problem?: string;
}

const flat = (text: unknown, limit = 80): string => {
  const out = String(text ?? "")
    .replace(/[|`\r\n]+/gu, " ")
    .trim();
  return out.length > limit ? `${out.slice(0, limit - 1)}…` : out;
};
const yesNo = (value: boolean): string => (value ? "yes" : "no");

export class PostmarkRefusedError extends Error {
  constructor(readonly status: number) {
    super(`Postmark refused the token (${status})`);
  }
}

async function getJson(
  fetchImpl: typeof fetch,
  token: string,
  path: string,
): Promise<Record<string, unknown>> {
  const response = await fetchImpl(`${POSTMARK_API}${path}`, {
    headers: { Accept: "application/json", "X-Postmark-Server-Token": token },
  });
  if (response.status === 401 || response.status === 422) {
    throw new PostmarkRefusedError(response.status);
  }
  if (!response.ok) throw new Error(`Postmark answered ${response.status} for ${path}`);
  return (await response.json()) as Record<string, unknown>;
}

/** Calls GET /server and GET /message-streams. Read-only. */
export async function collectIdentity(
  token: string,
  streamNames: { transactional: string; broadcast: string },
  fetchImpl: typeof fetch = fetch,
): Promise<IdentityReportData> {
  const base: IdentityReportData = {
    fingerprint: tokenFingerprint(token),
    isTestToken: isPostmarkTestToken(token),
    streams: [
      { role: "transactional", name: streamNames.transactional, exists: null },
      { role: "broadcast", name: streamNames.broadcast, exists: null },
    ],
  };
  try {
    const server = await getJson(fetchImpl, token, "/server");
    const list = await getJson(fetchImpl, token, "/message-streams");
    const ids = new Set(
      ((list.MessageStreams as { ID?: unknown }[] | undefined) ?? []).map((s) => String(s.ID)),
    );
    return {
      ...base,
      serverName: String(server.Name ?? "(unnamed)"),
      serverId: String(server.ID ?? "(unknown)"),
      deliveryType: String(server.DeliveryType ?? "(unknown)"),
      streams: base.streams.map((s) => ({ ...s, exists: ids.has(s.name) })),
    };
  } catch (error) {
    if (error instanceof PostmarkRefusedError) return { ...base, refusedStatus: error.status };
    // Message only: a fetch error can carry request details.
    return {
      ...base,
      problem: flat(error instanceof Error ? error.message : "request failed", 120),
    };
  }
}

export function renderIdentityReport(data: IdentityReportData): string {
  const lines = ["# Email provider identity", ""];
  if (data.refusedStatus !== undefined) {
    lines.push(
      `**Postmark refused the app's token (HTTP ${data.refusedStatus}).** The token is invalid, revoked or not a server token.`,
      "",
    );
  } else if (data.problem) {
    lines.push(`**Could not read the Postmark server:** ${data.problem}`, "");
  } else if (data.isTestToken) {
    lines.push(
      "**The app uses Postmark's test token. Mail is accepted but never delivered, so no server shows it.**",
      "",
    );
  } else if (data.deliveryType === "Sandbox") {
    lines.push(
      "**This server is in Sandbox mode: mail is accepted and message ids are returned, but nothing is delivered.**",
      "",
    );
  }
  lines.push(
    "| Item | Value |",
    "| --- | --- |",
    `| Token fingerprint (SHA-256, first ${FINGERPRINT_LENGTH}) | \`${data.fingerprint}\` |`,
    `| Token is Postmark's test token (POSTMARK_API_TEST) | ${yesNo(data.isTestToken)} |`,
  );
  if (data.serverName !== undefined) {
    lines.push(
      `| Server name | ${flat(data.serverName)} |`,
      `| Server ID | ${flat(data.serverId)} |`,
      `| Delivery type | ${flat(data.deliveryType)} |`,
    );
  }
  lines.push("", "| Stream | Configured name | Exists on this server |", "| --- | --- | --- |");
  for (const s of data.streams) {
    lines.push(
      `| ${s.role} | ${flat(s.name)} | ${s.exists === null ? "not checked" : yesNo(s.exists)} |`,
    );
  }
  lines.push(
    "",
    "Compare the fingerprint with the one in the Postmark delivery check job summary. If they differ, the app and the GitHub secret use different tokens.",
    "",
  );
  return lines.join("\n");
}
