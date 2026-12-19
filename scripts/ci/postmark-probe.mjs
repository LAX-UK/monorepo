#!/usr/bin/env node
/**
 * Known-good check for the Postmark delivery tools.
 *
 * Sends one message with the environment's server token to Postmark's black-hole address (accepted
 * and discarded, never delivered to a person), then looks it up by id and in the outbound list with
 * the same token. If Postmark accepts the send but neither lookup finds it, the lookup tools are
 * wrong; if both find it, they are right and any "not found" for app mail means the app sends
 * through another server.
 *
 * Nothing secret or personal is printed: only the token fingerprint, the server name, the message
 * id and what each lookup found.
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { maskText, tokenFingerprint } from "./postmark-delivery-report.mjs";

const POSTMARK_API = "https://api.postmarkapp.com";
export const BLACK_HOLE = "test@blackhole.postmarkapp.com";
const LOOKUP_ATTEMPTS = 6;
const LOOKUP_DELAY_MS = 20_000;

export function createClient(token, fetchImpl = fetch) {
  return async function call(method, path, { query = {}, body } = {}) {
    const url = new URL(path, POSTMARK_API);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
    const response = await fetchImpl(url, {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": token,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await response.json().catch(() => ({}));
    return { status: response.status, json };
  };
}

/** Runs the probe; `wait` is injectable so tests do not sleep. */
export async function probe(call, { from, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const server = await call("GET", "/server");
  if (server.status !== 200) {
    return { ok: false, step: "server", detail: `GET /server answered ${server.status}` };
  }
  const serverName = server.json.Name ?? "(unnamed)";
  const sent = await call("POST", "/email", {
    body: {
      From: from,
      To: BLACK_HOLE,
      Subject: "LAX delivery probe",
      TextBody: "Delivery probe for the LAX Postmark tools. Discarded by Postmark.",
      MessageStream: "outbound",
    },
  });
  if (sent.status !== 200 || sent.json.ErrorCode) {
    const message = String(sent.json.Message ?? "");
    // Postmark refuses a From whose domain or address is not set up on this server.
    const senderMissing =
      /sender signature/i.test(message) && !/not confirmed|unconfirmed/i.test(message);
    return {
      ok: false,
      serverName,
      step: "send",
      senderMissing,
      detail: `Postmark refused the send: ${sent.status} code ${sent.json.ErrorCode ?? "?"} ${maskText(message, 160)}`,
    };
  }
  const id = sent.json.MessageID;
  let byId = false;
  let inList = false;
  // Last answer of each lookup: a miss only counts when Postmark answered normally (200 for the
  // list, 422 with ErrorCode 701 "not found" for the id), never after a rate limit or server error.
  let byIdAnswer = "none";
  let listAnswer = "none";
  for (let attempt = 1; attempt <= LOOKUP_ATTEMPTS && !(byId && inList); attempt += 1) {
    await wait(LOOKUP_DELAY_MS);
    if (!byId) {
      const details = await call("GET", `/messages/outbound/${encodeURIComponent(id)}/details`);
      byId = details.status === 200;
      byIdAnswer =
        details.status === 200 || (details.status === 422 && details.json.ErrorCode === 701)
          ? "normal"
          : `HTTP ${details.status}`;
    }
    if (!inList) {
      // The newest 50 messages: the probe is the newest unless the test server sends 50 more
      // within the retry window.
      const list = await call("GET", "/messages/outbound", {
        query: { count: 50, offset: 0, messagestream: "outbound" },
      });
      inList = (list.json.Messages ?? []).some((m) => m.MessageID === id);
      listAnswer = list.status === 200 ? "normal" : `HTTP ${list.status}`;
    }
  }
  const conclusive = (byId || byIdAnswer === "normal") && (inList || listAnswer === "normal");
  return {
    ok: byId && inList,
    conclusive,
    serverName,
    step: "lookup",
    id,
    byId,
    inList,
    byIdAnswer,
    listAnswer,
  };
}

export function renderProbe(result, fingerprint) {
  const lines = [
    "# Postmark probe",
    "",
    `Token fingerprint (SHA-256, first 8): \`${fingerprint}\``,
    `Server: **${maskText(result.serverName ?? "unknown", 60)}**`,
    "",
  ];
  if (result.step !== "lookup") {
    lines.push(`**Stopped at ${result.step}.** ${result.detail}`);
    if (result.senderMissing) {
      lines.push(
        "",
        "This sending domain is not set up on this server, so app mail that Postmark accepts from it goes through another server.",
      );
    }
    return `${lines.join("\n")}\n`;
  }
  lines.push(
    `Probe message id: \`${result.id}\``,
    `- Found by id: ${result.byId ? "yes" : `no (last answer: ${result.byIdAnswer})`}`,
    `- Found in the outbound list: ${result.inList ? "yes" : `no (last answer: ${result.listAnswer})`}`,
    "",
    result.ok
      ? "**The lookup tools work.** App mail that is not found on this server was sent through another server."
      : result.conclusive
        ? '**Postmark accepted the probe but the lookups did not find it.** The lookup tools are wrong; do not trust their "not found".'
        : "**Inconclusive.** Postmark did not answer the lookups normally (see above). Run the probe again.",
  );
  return `${lines.join("\n")}\n`;
}

async function main() {
  const token = process.env.POSTMARK_SERVER_TOKEN;
  const from = process.env.PROBE_FROM;
  if (!token) throw new Error("POSTMARK_SERVER_TOKEN is not set for this environment");
  if (!from) throw new Error("PROBE_FROM is not set");
  const result = await probe(createClient(token), { from });
  const report = renderProbe(result, tokenFingerprint(token));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  process.stdout.write(report);
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(`::error::${maskText(error.message, 300)}`);
    process.exit(1);
  });
}
