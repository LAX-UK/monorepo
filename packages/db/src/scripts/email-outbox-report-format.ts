/**
 * Pure formatting and verdict logic for the email outbox report (scripts/email-outbox-report.ts).
 * It only ever receives counts, template names, statuses and a masked, shortened error text, so
 * no address, name, subject or message body can reach the report.
 */

export const ALLOWED_HOURS = [1, 6, 24, 72] as const;
export const STUCK_AFTER_MINUTES = 5;
export const MAX_ERROR_LENGTH = 120;

const ADDRESS_PATTERN = /(?:"[^"]*"|[^\s<>"'(),;:@]+)@([^\s<>"'(),;:@]+)/gu;

export interface OutboxGroup {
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
  createdAt: Date;
  lastError: string | null;
}

export interface ReasonCount {
  reason: string;
  count: number;
}

export interface ReportData {
  hours: number;
  generatedAt: Date;
  groups: OutboxGroup[];
  unsent: UnsentRow[];
  stuckSending: { count: number; oldestMinutes: number };
  rowsWithProviderId: number;
  suppressionByReason: ReasonCount[];
  windowOnSuppressionList: ReasonCount[];
}

export function parseHours(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 24;
  const value = Number(raw);
  if (!(ALLOWED_HOURS as readonly number[]).includes(value)) {
    throw new Error(`HOURS must be one of ${ALLOWED_HOURS.join(", ")}`);
  }
  return value;
}

/** Replaces every address-shaped piece of text with `•••@domain`. */
export function maskAddresses(text: string): string {
  return text.replace(ADDRESS_PATTERN, (_match, domain: string) => `•••@${domain}`);
}

/** Masks addresses, collapses whitespace and cuts to 120 characters. Null or blank gives "". */
export function shortError(raw: string | null | undefined): string {
  if (!raw) return "";
  const oneLine = maskAddresses(raw).replace(/\s+/gu, " ").trim();
  const chars = Array.from(oneLine);
  return chars.length > MAX_ERROR_LENGTH
    ? `${chars.slice(0, MAX_ERROR_LENGTH - 1).join("")}…`
    : oneLine;
}

/** Makes text safe inside a Markdown table cell. */
export function cell(text: string): string {
  return text
    .replace(/[\r\n]+/gu, " ")
    .replace(/\\/gu, "\\\\")
    .replace(/\|/gu, "\\|")
    .replace(/[`<>]/gu, (c) => `\\${c}`);
}

/** "Fri 18 Dec, 00:58 GMT" in London time (BST in summer). */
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
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}, ${get("hour")}:${get("minute")} ${get("timeZoneName")}`;
}

export function formatAge(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h < 48) return rest === 0 ? `${h} h` : `${h} h ${rest} min`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

function reasonText(reasons: ReasonCount[]): string {
  return reasons.map((r) => r.reason).join(", ");
}

function countStatus(groups: OutboxGroup[], status: string): number {
  return groups.filter((g) => g.status === status).reduce((sum, g) => sum + g.count, 0);
}

/** One line, most serious problem first. */
export function buildVerdict(data: ReportData): string {
  const total = data.groups.reduce((sum, g) => sum + g.count, 0);
  if (total === 0) return `No emails were queued in the last ${data.hours} hours.`;
  const sent = countStatus(data.groups, "sent");
  const suppressed = countStatus(data.groups, "suppressed");
  const failed = countStatus(data.groups, "failed");
  const pending = countStatus(data.groups, "pending");
  const sending = countStatus(data.groups, "sending");
  const { stuckSending } = data;

  if (stuckSending.count > 0) {
    const n = stuckSending.count;
    return `⚠️ ${n} ${plural(n, "email is", "emails are")} stuck in sending (the oldest for ${formatAge(stuckSending.oldestMinutes)}).`;
  }
  if (suppressed > 0) {
    const why =
      data.windowOnSuppressionList.length > 0
        ? `the recipient is on the do-not-email list (reason: ${reasonText(data.windowOnSuppressionList)})`
        : "the recipient was on the do-not-email list when it was queued";
    return `⚠️ ${suppressed} of ${total} ${plural(suppressed, "was", "were")} marked suppressed before sending: ${why}.`;
  }
  if (failed > 0) {
    return `⚠️ ${failed} of ${total} ${plural(failed, "email", "emails")} failed to send.`;
  }
  if (pending + sending > 0) {
    const n = pending + sending;
    return `⚠️ ${n} of ${total} ${plural(n, "email is", "emails are")} still waiting to be sent.`;
  }
  if (sent === total && data.rowsWithProviderId === 0) {
    return `⚠️ All ${total} ${plural(total, "email is", "emails are")} marked sent, but none has a Postmark message id.`;
  }
  return `All ${total} ${plural(total, "email was", "emails were")} handed to Postmark.`;
}

function table(headers: string[], rows: string[][]): string[] {
  if (rows.length === 0) return ["_None._", ""];
  return [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`),
    "",
  ];
}

export function renderReport(data: ReportData): string {
  const total = data.groups.reduce((sum, g) => sum + g.count, 0);
  const suppressionTotal = data.suppressionByReason.reduce((s, r) => s + r.count, 0);
  const onList = data.windowOnSuppressionList.reduce((s, r) => s + r.count, 0);
  const lines: string[] = [
    "## Email outbox report",
    "",
    `**${buildVerdict(data)}**`,
    "",
    `Window: last ${data.hours} hours, to ${formatLondon(data.generatedAt)}. Emails queued: ${total}.`,
    "",
    "### Emails by template and status",
    "",
    ...table(
      ["Template", "Status", "Category", "Stream", "Emails"],
      data.groups.map((g) => [g.template, g.status, g.category, g.stream, String(g.count)]),
    ),
    "### Emails not yet sent",
    "",
    ...table(
      ["Template", "Status", "Attempts", "Age", "Queued", "Last error"],
      data.unsent.map((r) => [
        r.template,
        r.status,
        String(r.attempts),
        formatAge(r.ageMinutes),
        formatLondon(r.createdAt),
        shortError(r.lastError) || "none",
      ]),
    ),
    `Stuck in sending for more than ${STUCK_AFTER_MINUTES} minutes: **${data.stuckSending.count}**. ` +
      `Emails in the window with a Postmark message id: **${data.rowsWithProviderId}** of ${total}.`,
    "",
    "### Do-not-email list",
    "",
    ...table(
      ["Reason", "Addresses on the list"],
      data.suppressionByReason.map((r) => [r.reason, String(r.count)]),
    ),
    `Total on the list: ${suppressionTotal}. Window emails to an address on the list: **${onList}**.`,
    "",
    ...table(
      ["Reason", "Window emails"],
      data.windowOnSuppressionList.map((r) => [r.reason, String(r.count)]),
    ),
    "<details><summary>What this means</summary>",
    "",
    "- **sent** means the email was handed to Postmark and Postmark returned a message id.",
    `- **pending** emails wait for the worker; **sending** means a worker has claimed one. Staying in sending for more than ${STUCK_AFTER_MINUTES} minutes means the worker stopped before recording the result.`,
    "- **suppressed** emails were never sent: the recipient is on the do-not-email list (a hard bounce, complaint or unsubscribe).",
    "- **failed** emails ran out of attempts; the last error above is shortened, with addresses masked.",
    "- The list matches recipients by hash only. This report reads no addresses or email contents.",
    "",
    "</details>",
    "",
  ];
  return lines.join("\n");
}
