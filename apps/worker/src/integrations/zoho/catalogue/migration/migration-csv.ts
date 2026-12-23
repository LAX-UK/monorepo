import type { ZohoCatalogueMigrationOutcome } from "@auction/persistence/interfaces";

const COLUMNS = [
  "subject",
  "class",
  "finding",
  "lax_artwork_id",
  "zoho_record_id",
  "code",
  "title",
  "error",
  "detail",
] as const;

/** A CSV field: quoted when it holds a comma, quote or line break; a formula never starts it. */
function field(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : JSON.stringify(value);
  // A spreadsheet would run a cell that starts like a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The report of one run of the migrate or revert script, one line per subject (4.2: "plus a CSV"). */
export function migrationReportCsv(outcomes: readonly ZohoCatalogueMigrationOutcome[]): string {
  const lines = [COLUMNS.join(",")];
  for (const o of outcomes) {
    lines.push(
      [
        o.subject,
        o.class,
        o.finding,
        o.laxArtworkId,
        o.zohoRecordId,
        o.code,
        o.title,
        o.error,
        o.detail,
      ]
        .map(field)
        .join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
