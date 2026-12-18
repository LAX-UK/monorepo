/**
 * Pure formatting and verdict logic for the read-only email outbox report. The repository is
 * public, so nothing here ever takes or renders an address, a subject or a message body: the
 * input types carry only counts, template names, statuses and a masked, shortened error text.
 */

export const ALLOWED_HOURS = [1, 6, 24, 72] as const;
export const ERROR_MAX_LENGTH = 120;
export const STUCK_AFTER_MINUTES = 5;

const ADDRESS_PATTERN = /(?:"[^"]*"|[^\s<>"'(),;:@]+)@([^\s<>"'(),;:@]+)/gu;

export function maskAddresses(text: string): string {
  return text.replace(ADDRESS_PATTERN, (_match, domain: string) => `•••@${domain}`);
}

/** Masks address-shaped text, flattens whitespace and cuts to 120 characters. */
export function shortError(raw: string | null | undefined): string {
  if (!raw) return "(none)";
  const flat = maskAddresses(raw).replace(/\s+/gu, " ").trim();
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
export interface OutboxReportData {
  hours: number;
  generatedAt: Date;
  groups: GroupRow[];
  unsent: UnsentRow[];
  stuckSending: number;
  withProviderMessageId: number;
  suppressionTotals: ReasonRow[];
  windowRowsSuppressed: ReasonRow[];
}

/** "Fri 18 Dec, 00:58 GMT" (or BST), in London time. */
export function formatLondon(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).formatToParts(date);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}, ${get("hour")}:${get("minute")} ${get("timeZoneName")}`;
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

export function buildVerdict(data: OutboxReportData): string {
  const total = sum(data.groups);
  if (total === 0) return `No emails were queued in the last ${data.hours} hours.`;
  const problems: string[] = [];
  const suppressed = countStatus(data, "suppressed");
  if (suppressed > 0) {
    const reasons = data.windowRowsSuppressed
      .filter((r) => r.count > 0)
      .map((r) => r.reason)
      .sort()
      .join(", ");
    problems.push(
      `⚠️ ${suppressed} of ${total} ${plural(suppressed, "was", "were")} marked suppressed before sending: the recipient is on the do-not-email list (reason: ${reasons || "not found in the list"}).`,
    );
  }
  if (data.stuckSending > 0) {
    problems.push(
      `⚠️ ${data.stuckSending} ${plural(data.stuckSending, "email is", "emails are")} stuck in sending.`,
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
    `Stuck in sending for more than ${STUCK_AFTER_MINUTES} minutes: **${data.stuckSending}**.`,
    `Emails in the window with a Postmark message id: **${data.withProviderMessageId}** of ${total}.`,
    "## Do-not-email list",
    table(
      ["Reason", "Addresses on the list"],
      data.suppressionTotals.map((r) => [r.reason, r.count]),
    ),
    "Emails in the window whose recipient is on the list:",
    table(
      ["Reason", "Emails"],
      data.windowRowsSuppressed.map((r) => [r.reason, r.count]),
    ),
    "## What this means",
    [
      "- An email is created as _pending_, becomes _sending_ while the worker hands it to Postmark, then _sent_ once Postmark accepts it and returns a message id.",
      "- _suppressed_ means the recipient was on the do-not-email list when the worker tried, so nothing was sent. Check the reason above.",
      "- _failed_ means every attempt errored; the shortened error above is the place to start.",
      "- _sending_ for more than five minutes means the worker stopped part-way and the email may never go out.",
      "- Addresses, names, subjects and message contents are never read or shown by this report.",
    ].join("\n"),
  ];
  return `${sections.join("\n\n")}\n`;
}
