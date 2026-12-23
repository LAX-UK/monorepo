import { describe, expect, it } from "vitest";
import { parseCatalogueCutoverArgs } from "./zoho-catalogue-cutover.args.js";

const parse = (argv: string[]) => parseCatalogueCutoverArgs(argv, "zoho:catalogue-master-migrate");

describe("parseCatalogueCutoverArgs", () => {
  it("is a dry run unless --apply is asked for", () => {
    expect(parse([])).toEqual({ apply: false });
    expect(parse(["--dry-run"])).toEqual({ apply: false });
    expect(parse(["--", "--apply"])).toEqual({ apply: true });
  });

  it("takes a CSV path", () => {
    expect(parse(["--dry-run", "--csv", "/tmp/report.csv"])).toEqual({
      apply: false,
      csv: "/tmp/report.csv",
    });
  });

  it("refuses both modes at once, an unknown option and a --csv without a path", () => {
    expect(() => parse(["--dry-run", "--apply"])).toThrow(/cannot both be given/);
    expect(() => parse(["--force"])).toThrow(/unknown or incomplete option: --force/);
    expect(() => parse(["--csv"])).toThrow(/usage: zoho:catalogue-master-migrate/);
    expect(() => parse(["--csv", "--apply"])).toThrow(/incomplete option: --csv/);
  });
});
