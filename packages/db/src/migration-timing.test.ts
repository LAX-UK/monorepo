import { describe, expect, it } from "vitest";
import { createMigrationTimer } from "./migration-timing.js";

function clock(...ticks: number[]) {
  let i = 0;
  return () => ticks[Math.min(i++, ticks.length - 1)] ?? 0;
}

describe("createMigrationTimer", () => {
  it("logs one line per migration with its start and duration", async () => {
    const lines: string[] = [];
    // runStart, then start/end for each migration
    const timer = createMigrationTimer((l) => lines.push(l), clock(0, 1000, 1000, 1000, 1250));
    await timer.measure("0001_a", async () => {});
    await timer.measure("0002_b", async () => {});
    expect(lines).toEqual([
      "Migration 0001_a started=1970-01-01T00:00:01.000Z duration_ms=0",
      "Migration 0002_b started=1970-01-01T00:00:01.000Z duration_ms=250",
    ]);
  });

  it("still logs the duration and rethrows when a migration fails", async () => {
    const lines: string[] = [];
    const timer = createMigrationTimer((l) => lines.push(l), clock(0, 10, 40));
    await expect(
      timer.measure("0003_c", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(lines[0]).toContain("duration_ms=30");
  });

  it("summarises the total and the ten slowest in descending order", async () => {
    const lines: string[] = [];
    const ticks = [0];
    let t = 0;
    for (let i = 1; i <= 12; i++) {
      ticks.push(t, t + i * 10);
      t += i * 10;
    }
    ticks.push(t);
    const timer = createMigrationTimer((l) => lines.push(l), clock(...ticks));
    for (let i = 1; i <= 12; i++) await timer.measure(`m${i}`, async () => {});
    lines.length = 0;
    timer.summarise();
    expect(lines).toHaveLength(1);
    const line = lines[0] ?? "";
    expect(line).toContain("count=12");
    expect(line).toContain("total_ms=780");
    expect(line).toContain("slowest=[m12=120ms, m11=110ms");
    expect(line).not.toContain("m2=");
    expect(line).not.toContain("m1=");
  });

  it("logs no summary when nothing ran", () => {
    const lines: string[] = [];
    createMigrationTimer((l) => lines.push(l)).summarise();
    expect(lines).toEqual([]);
  });
});
