import { describe, expect, it } from "vitest";
import { migrationReportCsv } from "./migration-csv.js";

const at = new Date("2026-11-23T10:00:00Z");

describe("migrationReportCsv", () => {
  it("writes one line per subject, quoting commas, quotes and JSON detail", () => {
    const csv = migrationReportCsv([
      {
        runId: "migrate:dry_run:2026-11-23",
        step: "migrate_dry_run",
        subject: "run:listing-1",
        class: "matched_fill",
        finding: null,
        laxArtworkId: "listing-1",
        zohoRecordId: "7000000001",
        code: "LAX-PRT-MP-GAC-26-0037-A2-COT",
        title: 'Harbour, "dusk"',
        detail: { reasons: [] },
        error: null,
        recordedAt: at,
      },
    ]);
    const [header, line] = csv.trimEnd().split("\n");
    expect(header).toBe(
      "subject,class,finding,lax_artwork_id,zoho_record_id,code,title,error,detail",
    );
    expect(line).toBe(
      'run:listing-1,matched_fill,,listing-1,7000000001,LAX-PRT-MP-GAC-26-0037-A2-COT,"Harbour, ""dusk""",,"{""reasons"":[]}"',
    );
  });

  it("never lets a cell start like a spreadsheet formula", () => {
    const csv = migrationReportCsv([
      {
        runId: "r",
        step: "migrate_dry_run",
        subject: "run:x",
        class: "blocked",
        finding: null,
        laxArtworkId: null,
        zohoRecordId: null,
        code: null,
        title: "=HYPERLINK(1)",
        detail: {},
        error: null,
        recordedAt: at,
      },
    ]);
    expect(csv).toContain(",'=HYPERLINK(1),");
  });
});
