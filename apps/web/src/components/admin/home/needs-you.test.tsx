import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import {
  HOME_NAV_BADGES,
  HOME_QUEUE_IDS,
  HOME_QUEUE_RULES,
  type HomeQueueDto,
  type HomeSummaryDto,
  homeQueueTone,
} from "@auction/validators";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { NeedsYou, needsYouItems } from "./needs-you";
import { NEEDS_YOU_QUEUE_FALLBACK } from "./needs-you-unavailable";
import { workSectionLoaders } from "./work-sections-fixtures";
import { HarnessLink } from "./work-sections-harness";

type Viewer = Parameters<typeof workSectionLoaders>[0];

async function summaryFor(viewer: Viewer): Promise<HomeSummaryDto> {
  const load = await workSectionLoaders(viewer, "ready").summary();
  if (load.status !== "ready") throw new Error("fixture");
  return load.data;
}

const draw = (
  load: Parameters<typeof NeedsYou>[0]["load"],
  scope: "yours" | "everyone" = "yours",
  retry?: React.ReactNode,
) => render(<NeedsYou load={load} scope={scope} Link={HarnessLink as never} retry={retry} />);

const queue = (id: string, count: number, over: Partial<HomeQueueDto> = {}): HomeQueueDto => ({
  id,
  label: `${id} waiting`,
  count,
  href: `/admin/${id}`,
  tone: "neutral",
  legal: false,
  ...over,
});

describe("Needs you", () => {
  it("lists the queues most urgent first, each opening exactly its list, with its oldest age", async () => {
    draw(homeReady(await summaryFor("finance")));
    const card = screen.getByRole("region", { name: "Needs you" });
    const rows = within(card).getAllByRole("link");
    // Red first (the oldest of them first), then amber.
    expect(rows[0]).toHaveTextContent("1disputes openoldest 5 days");
    expect(rows[1]).toHaveTextContent("2failed payoutsoldest 2 days");
    expect(rows[1]).toHaveAttribute("href", "/admin/payouts");
    expect(rows[2]).toHaveTextContent("31payments waiting for manual reviewoldest 6 days");
    expect(rows[2]).toHaveAttribute("href", "/admin/payments?manualReview=1");
    expect(card).toHaveTextContent("Your areas");
  });

  it("ends in 'All N in Works' with a link to Works", async () => {
    draw(homeReady(await summaryFor("finance")));
    const card = screen.getByRole("region", { name: "Needs you" });
    expect(card).toHaveTextContent("All 34 in Works");
    expect(within(card).getByRole("link", { name: "Open Works" })).toHaveAttribute(
      "href",
      "/admin/works",
    );
  });

  it("shows a dash, never a 0, for a queue whose count could not be read", async () => {
    draw(homeReady(await summaryFor("finance")));
    const card = screen.getByRole("region", { name: "Needs you" });
    const row = within(card).getByRole("link", { name: /purchase problems nobody has taken on/ });
    expect(row).toHaveTextContent("—purchase problems nobody has taken on");
    expect(row).toHaveAttribute("href", "/admin/purchase-problems");
    expect(within(row).getByRole("img", { name: "Count unavailable" })).toBeInTheDocument();
    expect(row).not.toHaveTextContent("0");
    // The total counts only what was counted.
    expect(card).toHaveTextContent("All 34 in Works");
  });

  it("keeps every dash row and fills the rest of the seven places with counted queues", () => {
    const summary: HomeSummaryDto = {
      generatedAt: "2026-12-21T14:32:00Z",
      viewer: { viewOnly: false, department: null },
      queues: Array.from({ length: 9 }, (_, i) =>
        queue(`q${i}`, 9 - i, { oldestAgeMinutes: 100 - i }),
      ),
      queueTotal: 45,
      assigned: null,
      liveSales: 0,
      unavailable: [],
      unavailableQueues: ["aml", "inbox"],
    };
    const items = needsYouItems(summary);
    expect(items).toHaveLength(7);
    expect(items.filter((item) => item.unavailable).map((item) => item.id)).toEqual([
      "aml",
      "inbox",
    ]);
    expect(items.slice(0, 5).map((item) => item.id)).toEqual(["q0", "q1", "q2", "q3", "q4"]);
  });

  it("caps the list at seven rows", () => {
    const summary: HomeSummaryDto = {
      generatedAt: "2026-12-21T14:32:00Z",
      viewer: { viewOnly: false, department: null },
      queues: Array.from({ length: 12 }, (_, i) => queue(`q${i}`, 2)),
      queueTotal: 24,
      assigned: null,
      liveSales: 0,
      unavailable: [],
      unavailableQueues: [],
    };
    expect(needsYouItems(summary)).toHaveLength(7);
  });

  it("uses the tone the shared rule gives, so a row and its menu badge agree", async () => {
    for (const viewer of ["clerk", "specialist", "finance", "readOnly"] as const) {
      const summary = await summaryFor(viewer);
      const items = needsYouItems(summary);
      for (const queueDto of summary.queues) {
        // The list draws seven rows; the rest are behind "All N in Works".
        if (!items.some((item) => item.id === queueDto.id)) continue;
        const id = queueDto.id as keyof typeof HOME_QUEUE_RULES;
        const rule = HOME_QUEUE_RULES[id];
        const expected = homeQueueTone(rule, {
          count: queueDto.count,
          oldestAgeMinutes: queueDto.oldestAgeMinutes ?? null,
          pastDeadline: queueDto.tone === "danger" && rule.kind === "deadline" ? 1 : 0,
        });
        expect(items.find((item) => item.id === queueDto.id)?.tone, `${viewer}/${id}`).toBe(
          expected,
        );
      }
    }
  });

  it("marks a data request past its legal date with a warning icon", async () => {
    draw(homeReady(await summaryFor("readOnly")), "everyone");
    const row = screen.getByRole("link", { name: /data requests due or overdue/ });
    expect(within(row).getByRole("img", { name: "Past its legal date" })).toBeInTheDocument();
  });

  it("reads 'Everyone's queues' with View only for Read-only", async () => {
    draw(homeReady(await summaryFor("readOnly")), "everyone");
    const card = screen.getByRole("region", { name: "Needs you" });
    expect(card).toHaveTextContent("Everyone's queues");
    expect(card).toHaveTextContent("View only");
    expect(card).not.toHaveTextContent("Your areas");
  });

  it("says so when nothing needs anyone, and has no footer", async () => {
    const summary = await summaryFor("clerk");
    draw(homeReady({ ...summary, queues: [], queueTotal: 0, unavailableQueues: [] }));
    expect(screen.getByText("Nothing needs you right now.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open Works" })).toBeNull();
  });

  it("is an error, not 'nothing needs you', when the queues could not be read", async () => {
    const summary = await summaryFor("clerk");
    draw(homeReady({ ...summary, queues: [], queueTotal: 0, unavailable: ["queues"] }));
    expect(screen.getByRole("alert")).toHaveTextContent("Needs you could not load");
    expect(screen.queryByText("Nothing needs you right now.")).toBeNull();
  });

  it("fails on its own with Try again, loads as a skeleton, and is absent when refused", () => {
    const failed = draw(HOME_UNAVAILABLE, "yours", <button type="button">Try again</button>);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Needs you could not load");
    expect(alert).toHaveTextContent("The rest of Home is up to date. Try again, or open the Works");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    failed.unmount();
    const loading = draw("loading");
    expect(loading.container.querySelector("[aria-busy='true']")).not.toBeNull();
    loading.unmount();
    expect(draw(HOME_FORBIDDEN).container).toBeEmptyDOMElement();
  });
});

describe("the fallback for queues whose count could not be read", () => {
  it("names and links every queue", () => {
    for (const id of HOME_QUEUE_IDS) {
      const entry = NEEDS_YOU_QUEUE_FALLBACK[id];
      expect(entry.label, id).not.toBe("");
      expect(entry.href, id).toMatch(/^\/admin\//);
    }
  });

  it("covers exactly the queues the menu counts", () => {
    const menuQueues = new Set(
      Object.values(HOME_NAV_BADGES).flatMap((badge) => ("queue" in badge ? [badge.queue] : [])),
    );
    expect([...menuQueues].sort()).toEqual([...HOME_QUEUE_IDS].sort());
  });
});
