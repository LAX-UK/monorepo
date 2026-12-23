/**
 * Pure formatting and verdict logic for the read-only email outbox report. The repository is
 * public, so nothing here ever takes or renders an address, a subject or a message body: the
 * input types carry only counts, template names, statuses and a masked, shortened error text.
 */

import { LONDON_TIME_ZONE, formatTimeWithZone, formatWeekdayDayMonth } from "@auction/datetime";

export const ALLOWED_HOURS = [1, 6, 24, 72] as const;
export const ERROR_MAX_LENGTH = 120;
/** Same lease the worker uses to recover a "sending" row (drizzle-email-outbox.repository.ts). */
export const STUCK_AFTER_MINUTES = 10;
export const MAX_SEND_ATTEMPTS = 5;

// Local part: a quoted string, or any run without whitespace, brackets, quotes-as-delimiters or
// separators (apostrophes and non-ASCII letters are allowed). Replaced entirely, domain included.
const ADDRESS_PATTERN =
  /(?:"[^"\r\n]*"|[^\s@<>"(),;:[\]\\]+)@[^\s@<>"(),;:[\]\\]*[^\s@<>"'(),;:[\]\\.]/gu;

const TRAILING_AT_PATTERN = /\[address\](?:@[^\s@<>"(),;:[\]\\]*)+/gu;
const MASK_INPUT_LIMIT = 2000;

export function maskAddresses(text: string): string {
  // The second pass removes what a stray extra "@" would leave behind (a@b@c.com).
  return text.replace(ADDRESS_PATTERN, "[address]").replace(TRAILING_AT_PATTERN, "[address]");
}

/** Masks address-shaped text, flattens whitespace and cuts to 120 characters. */
export function shortError(raw: string | null | undefined): string {
  if (!raw) return "(none)";
  const flat = maskAddresses(raw.slice(0, MASK_INPUT_LIMIT)).replace(/\s+/gu, " ").trim();
  if (flat === "") return "(none)";
  const chars = Array.from(flat);
  return chars.length > ERROR_MAX_LENGTH
    ? `${chars.slice(0, ERROR_MAX_LENGTH - 1).join("")}…`
    : flat;
}

export function parseHours(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 24;
  const value = Number(raw);
  if (!(ALLOWED_HOURS as readonly number[]).includes(value)) {
    throw new Error(`HOURS must be one of ${ALLOWED_HOURS.join(", ")}`);
  }
  return value;
}

export interface GroupRow {
  template: string;
  status: string;
  category: string;
  stream: string;
  count: number;
}
export interface UnsentRow {
  template: string;
  status: string;
  attempts: number;
  ageMinutes: number;
  lastError: string | null;
}
export interface ReasonRow {
  reason: string;
  count: number;
}
export interface SuppressedRow {
  /** Which path suppressed the row. */
  when: "insert" | "after_enqueue";
  /** email_suppression.reason, or null when the address is no longer on the list. */
  reason: string | null;
  count: number;
}
export interface OutboxReportData {
  hours: number;
  generatedAt: Date;
  groups: GroupRow[];
  unsent: UnsentRow[];
  /** Rows in "sending" past the lease with no provider message id: the worker will retry them. */
  stuckSending: number;
  /** Rows in "sending" past the lease that already have a provider message id (Postmark accepted). */
  sentConfirmationNotSaved: number;
  withProviderMessageId: number;
  suppressionTotals: ReasonRow[];
  /** Only rows with status = 'suppressed' in the window. */
  suppressedBreakdown: SuppressedRow[];
}

/** "Fri 18 Dec, 00:58 GMT" (or BST), in London time. */
export function formatLondon(date: Date): string {
  return `${formatWeekdayDayMonth(date, LONDON_TIME_ZONE)}, ${formatTimeWithZone(date, LONDON_TIME_ZONE)}`;
}

export function formatAge(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  return h < 48 ? `${h} h ${minutes % 60} min` : `${Math.floor(h / 24)} d ${h % 24} h`;
}

const sum = (rows: { count: number }[]): number => rows.reduce((n, r) => n + r.count, 0);
const countStatus = (data: OutboxReportData, status: string): number =>
  sum(data.groups.filter((g) => g.status === status));
const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

const RETRY_NOTE = `the worker retries a stuck row after ${STUCK_AFTER_MINUTES} minutes, up to ${MAX_SEND_ATTEMPTS} attempts, then marks it failed.`;

function suppressionLines(rows: SuppressedRow[]): string[] {
  return rows
    .filter((r) => r.count > 0)
    .map((r) => {
      const n = `${r.count} ${plural(r.count, "email", "emails")}`;
      return r.when === "insert"
        ? `${n} marked suppressed when created: the recipient is on the do-not-email list (reason: ${r.reason ?? "not found in the list"}).`
        : `${n} skipped at send time: the address was added to the do-not-email list after the email was queued${r.reason ? ` (reason: ${r.reason})` : ""}.`;
    });
}

export function buildVerdict(data: OutboxReportData): string {
  const total = sum(data.groups);
  if (total === 0) return `No emails were queued in the last ${data.hours} hours.`;
  const problems: string[] = [];
  const suppressed = countStatus(data, "suppressed");
  if (suppressed > 0) {
    problems.push(`⚠️ ${suppressed} of ${total} ${plural(suppressed, "was", "were")} suppressed.`);
    for (const line of suppressionLines(data.suppressedBreakdown)) problems.push(line);
  }
  if (data.stuckSending > 0) {
    problems.push(
      `⚠️ ${data.stuckSending} ${plural(data.stuckSending, "email is", "emails are")} stuck in sending past ${STUCK_AFTER_MINUTES} minutes: ${RETRY_NOTE}`,
    );
  }
  if (data.sentConfirmationNotSaved > 0) {
    problems.push(
      `⚠️ ${data.sentConfirmationNotSaved} sent, confirmation not saved: Postmark accepted ${plural(data.sentConfirmationNotSaved, "it", "them")} (message id recorded) but the row is still in sending.`,
    );
  }
  const failed = countStatus(data, "failed");
  if (failed > 0) {
    problems.push(`⚠️ ${failed} of ${total} failed to send.`);
  }
  const pending = countStatus(data, "pending");
  if (pending > 0) {
    problems.push(
      `⚠️ ${pending} of ${total} ${plural(pending, "is", "are")} still waiting to be sent.`,
    );
  }
  const sent = countStatus(data, "sent");
  if (sent > 0 && data.withProviderMessageId === 0) {
    problems.push(`⚠️ ${sent} marked sent, but none has a Postmark message id.`);
  }
  if (problems.length > 0) return problems.join(" ");
  return `All ${total} ${plural(total, "email was", "emails were")} handed to Postmark.`;
}

const cell = (value: string | number): string =>
  String(value)
    .replace(/\|/gu, "\\|")
    .replace(/[`\r\n]/gu, " ");

function table(headers: string[], rows: (string | number)[][]): string {
  if (rows.length === 0) return "_None._";
  const line = (cells: (string | number)[]): string => `| ${cells.map(cell).join(" | ")} |`;
  return [line(headers), line(headers.map(() => "---")), ...rows.map(line)].join("\n");
}

export function renderReport(data: OutboxReportData): string {
  const from = new Date(data.generatedAt.getTime() - data.hours * 3_600_000);
  const total = sum(data.groups);
  const sections = [
    "# Email outbox report",
    `**${buildVerdict(data)}**`,
    `Window: last ${data.hours} hours (${formatLondon(from)} to ${formatLondon(data.generatedAt)}). ${total} ${plural(total, "email", "emails")} queued.`,
    "## Emails by template and status",
    table(
      ["Template", "Status", "Category", "Stream", "Emails"],
      data.groups.map((g) => [g.template, g.status, g.category, g.stream, g.count]),
    ),
    "## Emails not yet sent",
    table(
      ["Template", "Status", "Attempts", "Queued", "Last error (shortened)"],
      data.unsent.map((r) => [
        r.template,
        r.status,
        r.attempts,
        `${formatAge(r.ageMinutes)} ago`,
        shortError(r.lastError),
      ]),
    ),
    `Stuck in sending for more than ${STUCK_AFTER_MINUTES} minutes with no Postmark message id: **${data.stuckSending}**. Sent, confirmation not saved (in sending, message id set): **${data.sentConfirmationNotSaved}**.`,
    `Emails in the window with a Postmark message id: **${data.withProviderMessageId}** of ${total}.`,
    "## Do-not-email list",
    table(
      ["Reason", "Addresses on the list"],
      data.suppressionTotals.map((r) => [r.reason, r.count]),
    ),
    "Suppressed emails in the window, by when and why:",
    table(
      ["When", "Reason", "Emails"],
      data.suppressedBreakdown.map((r) => [
        r.when === "insert" ? "When created" : "At send time (added after queued)",
        r.reason ?? "not on the list",
        r.count,
      ]),
    ),
    "## What this means",
    [
      "- An email is created as _pending_, becomes _sending_ while the worker hands it to Postmark, then _sent_ once Postmark accepts it and returns a message id.",
      "- _suppressed_ means nothing was sent: either the row was marked suppressed when created, or the worker skipped it because the address joined the do-not-email list after queueing.",
      "- _failed_ means every attempt errored; the shortened error above is the place to start.",
      `- _sending_ for more than ${STUCK_AFTER_MINUTES} minutes means the worker stopped part-way: ${RETRY_NOTE} With a message id, Postmark already accepted it.`,
      "- Addresses, names, subjects and message contents are never read or shown by this report.",
    ].join("\n"),
  ];
  return `${sections.join("\n\n")}\n`;
}
