import { HOME_FORBIDDEN, HOME_UNAVAILABLE, homeReady } from "@/lib/admin/home/home-load";
import { PlainLink } from "@auction/ui/lax/link";
import {
  HOME_ATTENTION_ROWS,
  HOME_QUEUE_IDS,
  HOME_QUEUE_RULES,
  type HomeQueueDto,
  type HomeSummaryDto,
  homeQueueTone,
} from "@auction/validators";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HOME_KIT_ROLES } from "./home-kit-roles";
import { homeEmptySummaryFixture, homeSummaryFixture } from "./home-summary-fixtures";
import { NeedsYou, needsYouItems } from "./needs-you";

const role = (id: string) => {
  const found = HOME_KIT_ROLES.find((entry) => entry.id === id);
  if (!found) throw new Error(id);
  return found;
};

const draw = (
  load: Parameters<typeof NeedsYou>[0]["load"],
  scope: "yours" | "everyone" = "yours",
  retry?: React.ReactNode,
) => render(<NeedsYou load={load} scope={scope} Link={PlainLink} retry={retry} />);

const queue = (id: string, count: number, over: Partial<HomeQueueDto> = {}): HomeQueueDto => ({
  id,
  label: `${id} waiting`,
  count,
  href: `/admin/${id}`,
  tone: "neutral",
  legal: false,
  ...over,
});

const summaryOf = (
  queues: HomeQueueDto[],
  unavailableQueues: HomeSummaryDto["unavailableQueues"] = [],
): HomeSummaryDto => ({
  generatedAt: "2026-12-21T14:32:00Z",
  viewer: { viewOnly: false, department: null },
  queues,
  queueTotal: queues.reduce((sum, q) => sum + q.count, 0),
  assigned: null,
  liveSales: 0,
  unavailable: [],
  unavailableQueues,
});

describe("Needs you", () => {
  it("lists the queues most urgent first, each opening exactly its list, with its oldest age", () => {
    draw(homeReady(homeSummaryFixture(role("finance"))));
    const card = screen.getByRole("region", { name: "Needs you" });
    const rows = within(card).getAllByRole("link");
    // Red first (the oldest of them first), then amber, then the queue that could not be counted.
    expect(rows[0]).toHaveTextContent("1disputes openoldest 5 days");
    expect(rows[1]).toHaveTextContent("2failed payoutsoldest 2 days");
    expect(rows[1]).toHaveAttribute("href", "/admin/payouts");
    expect(rows[2]).toHaveTextContent("31payments waiting for manual reviewoldest 6 days");
    expect(rows[2]).toHaveAttribute("href", "/admin/payments?manualReview=1");
    expect(card).toHaveTextContent("Your areas");
  });

  it("ends in 'All N in Works' with a link to Works", () => {
    draw(homeReady(homeSummaryFixture(role("finance"))));
    const card = screen.getByRole("region", { name: "Needs you" });
    expect(card).toHaveTextContent("All 34 in Works");
    expect(within(card).getByRole("link", { name: "Open Works" })).toHaveAttribute(
      "href",
      "/admin/works",
    );
  });

  it("shows a dash, never a 0, for a queue whose count could not be read", () => {
    draw(homeReady(homeSummaryFixture(role("finance"))));
    const card = screen.getByRole("region", { name: "Needs you" });
    const row = within(card).getByRole("link", { name: /purchase problems nobody has taken on/ });
    expect(row).toHaveTextContent("—purchase problems nobody has taken on");
    expect(row).toHaveAttribute("href", "/admin/purchase-problems");
    expect(within(row).getByRole("img", { name: "Count unavailable" })).toBeInTheDocument();
    expect(row).not.toHaveTextContent("0");
    // The total counts only what was counted.
    expect(card).toHaveTextContent("All 34 in Works");
  });

  it("orders red, then amber, then the rows with a dash, then neutral", () => {
    const items = needsYouItems(
      summaryOf(
        [
          queue("n1", 9, { oldestAgeMinutes: 900 }),
          queue("w1", 3, { tone: "warning", oldestAgeMinutes: 100 }),
          queue("d1", 1, { tone: "danger", oldestAgeMinutes: 10 }),
          queue("n2", 4, { oldestAgeMinutes: 50 }),
          queue("w2", 8, { tone: "warning", oldestAgeMinutes: 400 }),
          queue("d2", 2, { tone: "danger", oldestAgeMinutes: 20 }),
        ],
        ["aml", "inbox"],
      ),
    );
    expect(items.map((item) => item.id)).toEqual(["d2", "d1", "w2", "w1", "aml", "inbox", "n1"]);
  });

  it("caps the list at seven rows, which can leave out calm queues but never a red one", () => {
    const queues = [
      ...Array.from({ length: 9 }, (_, i) => queue(`q${i}`, 2)),
      queue("late", 1, { tone: "danger" }),
    ];
    const items = needsYouItems(summaryOf(queues, ["aml"]));
    expect(items).toHaveLength(HOME_ATTENTION_ROWS);
    expect(items[0]?.id).toBe("late");
    expect(items[1]?.id).toBe("aml");
  });

  it("uses the tone the shared rule gives, so a row and its menu badge agree", () => {
    for (const entry of HOME_KIT_ROLES) {
      const summary = homeSummaryFixture(entry);
      const items = needsYouItems(summary);
      for (const queueDto of summary.queues) {
        // The list draws seven rows; the rest are behind "All N in Works".
        if (!items.some((item) => item.id === queueDto.id)) continue;
        const id = queueDto.id as keyof typeof HOME_QUEUE_RULES;
        const expected = homeQueueTone(HOME_QUEUE_RULES[id], {
          count: queueDto.count,
          oldestAgeMinutes: queueDto.oldestAgeMinutes ?? null,
          pastDeadline: queueDto.legal || queueDto.tone === "danger" ? 1 : 0,
          pastTarget: queueDto.tone === "warning" ? 1 : 0,
        });
        expect(items.find((item) => item.id === queueDto.id)?.tone, `${entry.id}/${id}`).toBe(
          expected,
        );
      }
    }
  });

  it("marks a data request past its legal date with a warning icon", () => {
    draw(homeReady(homeSummaryFixture(role("read-only"))), "everyone");
    const row = screen.getByRole("link", { name: /data requests due or overdue/ });
    expect(within(row).getByRole("img", { name: "Past its legal date" })).toBeInTheDocument();
  });

  it("reads 'Everyone's queues' with View only for Read-only, with a gap between them", () => {
    draw(homeReady(homeSummaryFixture(role("read-only"))), "everyone");
    const card = screen.getByRole("region", { name: "Needs you" });
    expect(card).toHaveTextContent("Everyone's queues");
    expect(card).toHaveTextContent("View only");
    expect(card).not.toHaveTextContent("Your areas");
    const line = within(card).getByText("View only").closest("p");
    expect(line?.className).toMatch(/gap-x-2/);
  });

  it("says so when nothing needs anyone, and has no footer", () => {
    draw(homeReady(homeEmptySummaryFixture(role("clerk"))));
    expect(screen.getByText("Nothing needs you right now.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open Works" })).toBeNull();
  });

  it("is an error, not 'nothing needs you', when the queues could not be read", () => {
    draw(
      homeReady({
        ...homeEmptySummaryFixture(role("clerk")),
        unavailable: ["queues"],
      }),
    );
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

  it("keeps the same header in every state, so it never changes size", () => {
    const header = (load: Parameters<typeof NeedsYou>[0]["load"]) => {
      const { container, unmount } = draw(
        load,
        "everyone",
        <button type="button">Try again</button>,
      );
      const html = container.querySelector("h2")?.parentElement?.outerHTML;
      unmount();
      return html;
    };
    const ready = header(homeReady(homeSummaryFixture(role("read-only"))));
    expect(header("loading")).toBe(ready);
    expect(header(HOME_UNAVAILABLE)).toBe(ready);
  });
});

describe("the words and links of every queue", () => {
  it("name and link every queue the dash row can need", () => {
    for (const id of HOME_QUEUE_IDS) {
      const items = needsYouItems(summaryOf([], [id]));
      expect(items[0]?.label, id).not.toBe("");
      expect(items[0]?.href, id).toMatch(/^\/admin\//);
    }
  });
});
