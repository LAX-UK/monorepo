#!/usr/bin/env node
/**
 * Postmark delivery check: what happened to the emails a Postmark server sent recently.
 *
 * Reads Postmark's outbound activity with the server token and writes a short report to the
 * job summary. The repository is public, so the report never shows a full address or an email
 * subject (subjects can carry names): recipients appear as "•••@domain" and a message is found
 * by its reference (such as E-1032), which is matched without being printed beside a subject.
 *
 * Read-only: it only calls GET endpoints.
 */
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const POSTMARK_API = "https://api.postmarkapp.com";
/** Postmark streams the apps send on (POSTMARK_TRANSACTIONAL_STREAM / POSTMARK_BROADCAST_STREAM). */
export const STREAMS = ["outbound", "broadcast"];
/** Newest messages read per stream; anything older in the window is reported, never dropped silently. */
export const PAGE_SIZE = 50;
export const ALLOWED_HOURS = [1, 6, 24, 72];
const REFERENCE_PATTERN = /^[A-Z]{1,4}-\d{1,9}$/;
/** Anything shaped like an address, including non-ASCII and quoted local parts: masked before printing. */
const EMAIL_PATTERN = /(?:"[^"]*"|[^\s<>"'(),;:@]+)@([^\s<>"'(),;:@]+)/gu;

export const FINGERPRINT_LENGTH = 8;

/**
 * First FINGERPRINT_LENGTH hex characters of the token's SHA-256: lets two tokens be compared without showing either.
 * Same algorithm as tokenFingerprint in packages/db/src/scripts/email-provider-identity-format.ts; both are pinned by
 * the known-answer vector ("known-answer-token" -> 62e8b199) in each test file.
 */
export function tokenFingerprint(token) {
  return createHash("sha256").update(String(token)).digest("hex").slice(0, FINGERPRINT_LENGTH);
}

/** "someone@gmail.com" → "•••@gmail.com". Anything that is not an address is hidden entirely. */
export function maskAddress(address) {
  const at = typeof address === "string" ? address.lastIndexOf("@") : -1;
  if (at < 1) return "•••";
  return `•••@${address.slice(at + 1).toLowerCase()}`;
}

/** Masks every address inside free text (bounce details quote them) and keeps it to one short line. */
export function maskText(text, limit = 140) {
  const flat = String(text ?? "")
    .replace(EMAIL_PATTERN, (_m, domain) => `•••@${domain.toLowerCase()}`)
    .replace(/[|`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

/** "Fri 18 Dec, 00:58 GMT" in London time, the house date style. */
export function formatLondon(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "unknown time";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZoneName: "short",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.weekday} ${parts.day} ${parts.month}, ${parts.hour}:${parts.minute} ${parts.timeZoneName}`;
}

export function parseInputs(env) {
  const hours = Number(env.HOURS ?? 24);
  if (!ALLOWED_HOURS.includes(hours)) {
    throw new Error(`HOURS must be one of ${ALLOWED_HOURS.join(", ")}`);
  }
  const reference = String(env.REFERENCE ?? "")
    .trim()
    .toUpperCase();
  if (reference && !REFERENCE_PATTERN.test(reference)) {
    throw new Error("REFERENCE must look like E-1032");
  }
  return { hours, reference: reference || null };
}

/** Postmark bounce types in plain words, with what to do about each. */
const BOUNCES = {
  HardBounce: [
    "Hard bounce",
    "The address does not exist or refuses mail. Postmark will not send to it again until it is reactivated.",
  ],
  SoftBounce: [
    "Soft bounce",
    "The mailbox was full or busy. Postmark retried; ask the person to check their mailbox.",
  ],
  Transient: ["Temporary failure", "Postmark is retrying."],
  SpamNotification: ["Flagged as spam", "The receiving server flagged it as spam."],
  SpamComplaint: [
    "Spam complaint",
    "The person marked an earlier email as spam, so Postmark stops sending to them.",
  ],
  Blocked: [
    "Blocked",
    "The receiving server blocked it, often because of the sending domain's reputation.",
  ],
  DnsError: ["Domain not found", "The recipient domain could not be looked up."],
  BadEmailAddress: ["Bad address", "Postmark says the address is not valid. Check it for typos."],
  ManuallyDeactivated: ["Turned off", "The address was turned off in Postmark."],
};

/**
 * Postmark files these under bounces, but the email was delivered.
 * Kept in step with the webhook handler (apps/api postmark-webhook-event-registry.ts), which ignores
 * these for suppression. Types it also ignores but that are real failures here (for example
 * SMTPApiError) stay out of this set on purpose: a report should still show them.
 */
const NOT_FAILURES = new Set([
  "AutoResponder",
  "Subscribe",
  "Unsubscribe",
  "ChallengeVerification",
]);

/**
 * One result per message: what the person should take from it.
 * tone: ok | wait | bad | muted
 */
export function resultFor(message, events, suppressed) {
  const recipients = (message.Recipients ?? message.To?.map((t) => t.Email) ?? []).map((r) =>
    String(r).toLowerCase(),
  );
  const isBounce = (e) => e.Type === "Bounced";
  const bounced = events.find((e) => isBounce(e) && !NOT_FAILURES.has(e.Details?.Type));
  if (bounced) {
    const [name, advice] = BOUNCES[bounced.Details?.Type] ?? [
      "Refused",
      "The receiving server refused it.",
    ];
    const summary = bounced.Details?.Summary;
    return {
      label: "Bounced",
      tone: "bad",
      detail: maskText(summary ? `${name}: ${summary}` : name),
      advice,
    };
  }
  const autoReplied = events.some((e) => isBounce(e) && e.Details?.Type === "AutoResponder");
  if (events.some((e) => e.Type === "Delivered" || isBounce(e))) {
    const opened = events.some((e) => e.Type === "Opened");
    return {
      label: opened ? "Delivered · opened" : autoReplied ? "Delivered · auto-reply" : "Delivered",
      tone: "ok",
      detail: "Accepted by the receiving server",
      advice: opened
        ? "The person opened it."
        : "It reached the mailbox. If they cannot see it, it is in Spam, Promotions or another tab.",
    };
  }
  if (recipients.some((r) => suppressed.has(r))) {
    return {
      label: "Sent · address now suppressed",
      tone: "bad",
      detail: "No delivery confirmed, and Postmark has since stopped sending to this address",
      advice:
        "A bounce or spam complaint put the address on the suppression list, so later emails to it are refused. Reactivate it in Postmark if it is valid.",
    };
  }
  if (message.Status === "Queued") {
    return {
      label: "Queued",
      tone: "wait",
      detail: "Waiting in Postmark",
      advice: "Postmark has not sent it yet.",
    };
  }
  return {
    label: "Sent · no answer yet",
    tone: "wait",
    detail: "Sent; the receiving server has not confirmed",
    advice:
      "Usually a few minutes. If it stays like this, the receiving server is slow or deferring it.",
  };
}

const TONE_MARK = { ok: "✅", wait: "⏳", bad: "⚠️", muted: "❔" };

/** Shown when Postmark would not give a message's events; the rest of the report still stands. */
export function unavailableResult(error) {
  return {
    label: "Details unavailable",
    tone: "muted",
    detail: maskText(error?.message ?? "Postmark did not answer", 100),
    advice: "Postmark would not give this email's events. Run the check again in a minute.",
  };
}

function verdict(rows) {
  if (rows.length === 0) {
    return "No emails were sent in this window. If the app queued one, Postmark refused it at send time: check Bid admin › Failed jobs and the worker log.";
  }
  const count = (tone) => rows.filter((r) => r.result.tone === tone).length;
  const bad = count("bad");
  const waiting = count("wait");
  const unknown = count("muted");
  const delivered = count("ok");
  if (bad === 0 && waiting === 0 && unknown === 0) {
    return `${TONE_MARK.ok} All ${rows.length} delivered.`;
  }
  const bits = [`${delivered} of ${rows.length} delivered`];
  if (bad) bits.push(`${bad} not delivered`);
  if (waiting) bits.push(`${waiting} still waiting`);
  if (unknown) bits.push(`${unknown} unknown`);
  return `${bad ? TONE_MARK.bad : TONE_MARK.wait} ${bits.join(" · ")}.`;
}

function referenceSection(reference, matches) {
  if (!reference) return [];
  if (matches.length === 0) {
    return [
      `### ${reference}`,
      "",
      `${TONE_MARK.bad} Postmark has no email for ${reference}. The app either has not sent it yet or Postmark refused it at send time: check Bid admin › Failed jobs and the worker log.`,
      "",
    ];
  }
  return [
    `### ${reference}`,
    "",
    ...matches.map(
      (r) =>
        `${TONE_MARK[r.result.tone]} **${r.result.label}** to ${r.to} on ${formatLondon(r.sentAt)} (${r.stream}). ${r.result.advice}`,
    ),
    "",
  ];
}

/**
 * The server's delivery mode. A Sandbox server accepts every email and delivers none, so the app
 * shows "Sent" while nobody receives anything.
 */
export function deliveryTypeLines(deliveryType) {
  if (!deliveryType) return [];
  if (deliveryType === "Sandbox") {
    return [
      "> ⚠️ This server is in **Sandbox** mode: Postmark accepts every email and delivers none. Switch it to Live in Postmark.",
      "",
    ];
  }
  return [`Delivery mode: **${maskText(deliveryType, 20)}**`, ""];
}

/** The job summary. Takes already-masked rows; never sees a subject. */
export function renderReport({
  environment,
  serverName,
  deliveryType = null,
  tokenFingerprint: fingerprint,
  hours,
  reference,
  rows,
  referenceMatches,
  truncated,
  problems = [],
}) {
  const lines = [
    `## Postmark delivery check · ${environment}`,
    "",
    `Server **${maskText(serverName, 60)}** · last ${hours} ${hours === 1 ? "hour" : "hours"} · streams ${STREAMS.join(", ")}`,
    "",
    ...deliveryTypeLines(deliveryType),
    ...(fingerprint
      ? [`Token fingerprint (SHA-256, first ${FINGERPRINT_LENGTH}): \`${fingerprint}\``, ""]
      : []),
    `> ${verdict(rows)}`,
    "",
    ...referenceSection(reference, referenceMatches),
  ];
  for (const problem of problems) lines.push(`${TONE_MARK.bad} ${problem}`, "");
  if (rows.length > 0) {
    lines.push(
      "### Emails",
      "",
      "| Sent | To | Stream | Result | Detail |",
      "| --- | --- | --- | --- | --- |",
      ...rows.map(
        (r) =>
          `| ${formatLondon(r.sentAt)} | ${r.to} | ${r.stream} | ${TONE_MARK[r.result.tone]} ${r.result.label} | ${r.result.detail} |`,
      ),
      "",
    );
  }
  for (const stream of truncated) {
    lines.push(
      hours === ALLOWED_HOURS[0]
        ? `_Showing the newest ${PAGE_SIZE} emails on ${stream}; more were sent in this hour. Add a reference to find one email._`
        : `_Only the newest ${PAGE_SIZE} emails on ${stream} were read; older ones in this window are not shown. Pick a shorter window or add a reference._`,
      "",
    );
  }
  lines.push(
    "<details><summary>What the results mean</summary>",
    "",
    "- **Delivered**: the receiving server accepted it. If the person cannot see it, it is in Spam, Promotions or another tab.",
    "- **Sent · no answer yet**: Postmark sent it and the receiving server has not confirmed. Usually minutes.",
    "- **Bounced**: the receiving server refused it. The detail says why.",
    "- **Sent · address now suppressed**: sent, never confirmed, and Postmark has since stopped sending to that address after a bounce or spam complaint.",
    "- **Not in this list at all**: Postmark refused it when the app tried to send (a suppressed address, or an account awaiting approval). Check Bid admin › Failed jobs.",
    "",
    "Addresses are shortened to their domain and subjects are left out because this repository is public.",
    "",
    "</details>",
    "",
  );
  return lines.join("\n");
}

export function createPostmarkClient(token, fetchImpl = fetch) {
  return async function get(path, query = {}) {
    const url = new URL(path, POSTMARK_API);
    for (const [k, v] of Object.entries(query))
      if (v !== undefined) url.searchParams.set(k, String(v));
    const response = await fetchImpl(url, {
      headers: { Accept: "application/json", "X-Postmark-Server-Token": token },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const hint = response.status === 401 ? " (the server token was refused)" : "";
      throw new Error(
        `Postmark answered ${response.status}${hint}: ${maskText(body.Message ?? "no message", 200)}`,
      );
    }
    return response.json();
  };
}

/** A Bounced event carries only a bounce id; the bounce record says which kind it was. */
async function withBounceTypes(get, events) {
  return Promise.all(
    events.map(async (event) => {
      const bounceId = event.Details?.BounceID;
      if (event.Type !== "Bounced" || event.Details?.Type || !bounceId) return event;
      const bounce = await get(`/bounces/${encodeURIComponent(bounceId)}`).catch(() => null);
      return bounce?.Type ? { ...event, Details: { ...event.Details, Type: bounce.Type } } : event;
    }),
  );
}

/** Reads Postmark and returns the masked report model. */
export async function collect(get, { hours, reference, now = new Date() }) {
  const server = await get("/server");
  const since = now.getTime() - hours * 3_600_000;
  const rows = [];
  const referenceMatches = [];
  const truncated = [];
  const problems = [];

  for (const stream of STREAMS) {
    try {
      await collectStream(stream);
    } catch (error) {
      problems.push(
        `Stream ${stream} could not be read: ${maskText(error.message, 160)}. The other streams are shown.`,
      );
    }
  }

  async function collectStream(stream) {
    const dump = await get(`/message-streams/${stream}/suppressions/dump`).catch(() => ({
      Suppressions: [],
    }));
    const suppressed = new Set(
      (dump.Suppressions ?? []).map((s) => String(s.EmailAddress).toLowerCase()),
    );

    const toRow = async (message) => {
      const recipients = message.Recipients ?? message.To?.map((t) => t.Email) ?? [];
      let result;
      try {
        const details = await get(
          `/messages/outbound/${encodeURIComponent(message.MessageID)}/details`,
        );
        const events = await withBounceTypes(get, details.MessageEvents ?? []);
        result = resultFor(message, events, suppressed);
      } catch (error) {
        result = unavailableResult(error);
      }
      return {
        id: message.MessageID,
        sentAt: message.ReceivedAt,
        to: [...new Set(recipients.map(maskAddress))].join(", ") || "•••",
        stream,
        result,
      };
    };

    const page = await get("/messages/outbound", {
      count: PAGE_SIZE,
      offset: 0,
      messagestream: stream,
    });
    const messages = page.Messages ?? [];
    const inWindow = messages.filter((m) => new Date(m.ReceivedAt).getTime() >= since);
    if (messages.length === PAGE_SIZE && inWindow.length === PAGE_SIZE) truncated.push(stream);
    for (const message of inWindow) rows.push(await toRow(message));

    if (reference) {
      // Searched separately so a reference is found even outside the window. Postmark matches
      // the subject; the subject itself is never put in the report.
      const found = await get("/messages/outbound", {
        count: 10,
        offset: 0,
        messagestream: stream,
        subject: reference,
      });
      for (const message of found.Messages ?? []) {
        // "(E-10)" must not match "(E-1032)": subjects carry the reference in brackets.
        if (!String(message.Subject ?? "").includes(`(${reference})`)) continue;
        const existing = rows.find((r) => r.id === message.MessageID);
        referenceMatches.push(existing ?? (await toRow(message)));
      }
    }
  }

  rows.sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt));
  referenceMatches.sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt));
  return {
    serverName: server.Name ?? "(unnamed)",
    deliveryType: typeof server.DeliveryType === "string" ? server.DeliveryType : null,
    rows,
    referenceMatches,
    truncated,
    problems,
  };
}

async function main() {
  const token = process.env.POSTMARK_SERVER_TOKEN;
  if (!token) throw new Error("POSTMARK_SERVER_TOKEN is not set for this environment");
  const environment = process.env.ENVIRONMENT ?? "test";
  const { hours, reference } = parseInputs(process.env);
  const model = await collect(createPostmarkClient(token), { hours, reference });
  const report = renderReport({
    environment,
    hours,
    reference,
    tokenFingerprint: tokenFingerprint(token),
    ...model,
  });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  process.stdout.write(report);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(`::error::${maskText(error.message, 300)}`);
    process.exit(1);
  });
}
