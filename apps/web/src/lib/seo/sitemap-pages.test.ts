import { beforeEach, describe, expect, it, vi } from "vitest";

const { captureMessage, captureException } = vi.hoisted(() => ({
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => ({ captureMessage, captureException }));

import { SITEMAP_PAGE_SIZE, collectSitemapRows } from "./sitemap-pages";

const rowsOf = (from: number, count: number) =>
  Array.from({ length: count }, (_, n) => ({ id: `r${from + n}` }));

/** A list of `total` rows, served in pages of the API's size. */
const listOf = (total: number) => async (offset: number) =>
  rowsOf(offset, Math.max(0, Math.min(SITEMAP_PAGE_SIZE, total - offset)));

const collect = (total: number, maxRows: number) =>
  collectSitemapRows({
    label: "test",
    readPage: listOf(total),
    keyOf: (row) => row.id,
    maxRows,
  });

describe("collectSitemapRows", () => {
  beforeEach(() => {
    captureMessage.mockReset();
    captureException.mockReset();
  });

  it("does not warn when the list ends exactly at the cap", async () => {
    const result = await collect(200, 200);
    expect(result.rows).toHaveLength(200);
    expect(result.truncated).toBe(false);
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("warns and stops at the cap when rows are left unread", async () => {
    const result = await collect(250, 200);
    expect(result.rows).toHaveLength(200);
    expect(result.truncated).toBe(true);
    expect(captureMessage).toHaveBeenCalledTimes(1);
  });

  it("groups a failure by list so an outage does not flood", async () => {
    const result = await collectSitemapRows({
      label: "lots-active",
      readPage: async () => {
        throw new Error("503");
      },
      keyOf: (row: { id: string }) => row.id,
      maxRows: 10,
    });
    expect(result.failed).toBe(true);
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({
      fingerprint: ["sitemap-list-failed", "lots-active"],
    });
  });

  it("shares one seen set across lists so a repeat is neither listed nor counted", async () => {
    const seen = new Set<string>();
    const input = { keyOf: (row: { id: string }) => row.id, maxRows: 5, seen };
    const first = await collectSitemapRows({ ...input, label: "a", readPage: listOf(3) });
    const second = await collectSitemapRows({ ...input, label: "b", readPage: listOf(3) });
    expect(first.rows).toHaveLength(3);
    expect(second.rows).toHaveLength(0);
  });
});
