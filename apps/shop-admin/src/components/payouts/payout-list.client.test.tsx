// @vitest-environment jsdom
import { pinClock } from "@/test/pin-clock";
import { expectBackCloses, expectQueuePanel } from "@/test/queue-panel";
import { adjustment, review } from "@/test/refund-review-fixtures";
import type { AdminPayoutList } from "@auction/shop-contracts";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const markPayoutPaid = vi.fn();
const refresh = vi.fn();
const push = vi.fn();

const loadPayoutRefundReview = vi.fn();
const reviewPayoutRefund = vi.fn();

vi.mock("@/server/application/admin-operations-actions.server", () => ({
  markPayoutPaid,
  loadPayoutRefundReview,
  reviewPayoutRefund,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => "/payouts",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));

vi.mock("@auction/ui/components/dropdown-menu", async () =>
  (await import("@/test/radix-stubs")).dropdownMenuStub(),
);

const { PayoutList } = await import("./payout-list.client");
const { payoutsList } = await import("@/server/domain/sales-lists.vm");

const row = (overrides: Partial<AdminPayoutList["items"][number]>) => ({
  payoutId: "0f8b2c4e-1111-4222-8333-444455556666",
  ownerPartyId: "22222222-2222-4222-8222-222222222222",
  ownerDisplayName: "Theo Marsh",
  source: "order_line",
  grossPence: 10000,
  deductionsPence: 1500,
  netPence: 8500,
  status: "due",
  payoutDueAt: "2026-10-02T09:30:00.000Z",
  paidAt: null,
  paidReference: null,
  createdAt: "2026-09-02T09:30:00.000Z",
  ...overrides,
});

const page: AdminPayoutList = {
  items: [
    row({}),
    row({
      payoutId: "1a000000-1111-4222-8333-444455556666",
      ownerDisplayName: "Cavendish Gallery",
      status: "pending_refund_period",
      netPence: 12000,
      payoutDueAt: "2036-10-15T09:30:00.000Z",
    }),
    row({
      payoutId: "2b000000-1111-4222-8333-444455556666",
      ownerDisplayName: "Ada Lee",
      status: "paid",
      netPence: 4000,
      paidAt: "2026-09-20T10:00:00.000Z",
      paidReference: "FPS-0920-01",
    }),
    row({
      payoutId: "3c000000-1111-4222-8333-444455556666",
      ownerDisplayName: "Old Gallery",
      status: "cancelled",
      netPence: 2500,
    }),
  ],
  nextCursor: "next-page",
  counts: { due: 1, pending_refund_period: 1, paid: 1, cancelled: 1 },
};

function renderList(
  canMarkPaid = true,
  query: Record<string, string> = {},
  shown: AdminPayoutList = page,
) {
  return render(
    <StaffTooltipProvider>
      <PayoutList state={payoutsList.parse(query)} page={shown} canMarkPaid={canMarkPaid} />
    </StaffTooltipProvider>,
  );
}

const grid = () => screen.getByRole("grid", { name: "Payouts" });
const tableRow = (payee: string) => within(grid()).getByText(payee).closest("tr") as HTMLElement;
const menuItem = (payee: string, name: RegExp) =>
  within(tableRow(payee)).queryByRole("menuitem", { name });

beforeEach(() => {
  window.history.replaceState(null, "", "/payouts");
  markPayoutPaid.mockReset();
  refresh.mockReset();
  push.mockReset();
  markPayoutPaid.mockResolvedValue({ ok: true, data: { id: "x", status: "paid" } });
});

pinClock();

describe("the payouts list", () => {
  it("reads statuses in words, money formatted and dates in London", () => {
    renderList();
    const table = grid();
    expect(within(table).getByText("Waiting for refund period")).toBeInTheDocument();
    expect(within(tableRow("Theo Marsh")).getByText("Due")).toBeInTheDocument();
    expect(within(tableRow("Theo Marsh")).getByText("Fri 2 Oct")).toBeInTheDocument();
    expect(table.textContent).not.toMatch(/pending_refund_period|\d{2}\/\d{2}\/\d{4}/);
    expect(within(table).getByText("£85.00")).toBeInTheDocument();
  });

  it("shows a view per status with its count, and sorts soonest due first", () => {
    renderList();
    expect(screen.getByRole("link", { name: /Due\s*1/ })).toHaveAttribute(
      "href",
      "/payouts?view=due",
    );
    expect(screen.getByRole("columnheader", { name: /Due/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  it("asks the server for the next page and keeps the view", () => {
    renderList(true, { view: "due" });
    expect(screen.getByRole("link", { name: /Next/ })).toHaveAttribute(
      "href",
      "/payouts?view=due&cursor=next-page",
    );
  });

  it("offers Mark paid in the menu of the due payout only", () => {
    renderList();
    expect(menuItem("Theo Marsh", /Mark £85.00 paid/)).toBeInTheDocument();
    expect(menuItem("Ada Lee", /Mark/)).not.toBeInTheDocument();
    expect(menuItem("Old Gallery", /Mark/)).not.toBeInTheDocument();
  });

  it("shows Mark paid disabled, with its reason, while the refund period runs", () => {
    renderList();
    const blocked = menuItem("Cavendish Gallery", /Mark £120.00 paid/);
    expect(blocked).toHaveAttribute("aria-disabled", "true");
    expect(blocked).toHaveTextContent("Payable once the refund period ends");
  });

  it("hides every payment action from a role that cannot pay", () => {
    renderList(false);
    expect(screen.queryByRole("menuitem", { name: /Mark .*paid/ })).not.toBeInTheDocument();
  });
});

describe("marking a payout paid", () => {
  async function openDialog() {
    renderList();
    const item = menuItem("Theo Marsh", /Mark £85.00 paid/);
    if (!item) throw new Error("no Mark paid item");
    fireEvent.click(item);
    return screen.findByRole("dialog", { name: "Mark the payout to Theo Marsh as paid?" });
  }

  it("names the payee, the amount and the reference, and starts on Cancel", async () => {
    const dialog = await openDialog();
    expect(within(dialog).getByText("Theo Marsh")).toBeInTheDocument();
    expect(within(dialog).getByText("£85.00")).toBeInTheDocument();
    expect(within(dialog).getByText("0f8b2c4e")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Mark £85.00 paid" })).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus(),
    );
  });

  it("asks for the transfer reference and sends nothing without one", async () => {
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark £85.00 paid" }));
    expect(
      await within(dialog).findByText("Enter the reference from the transfer."),
    ).toBeInTheDocument();
    expect(markPayoutPaid).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText("Transfer reference")).toHaveAttribute("maxlength", "120");
  });

  it("sends the payout, the reference and an idempotency key, then closes", async () => {
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("Transfer reference"), {
      target: { value: " FPS-20261024-01 " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark £85.00 paid" }));

    await waitFor(() => expect(markPayoutPaid).toHaveBeenCalledTimes(1));
    expect(markPayoutPaid).toHaveBeenCalledWith({
      payoutId: "0f8b2c4e-1111-4222-8333-444455556666",
      paidReference: "FPS-20261024-01",
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Mark the payout to Theo Marsh as paid?" }),
      ).not.toBeInTheDocument(),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("asks the person to confirm it is them when the API needs a recent sign-in", async () => {
    markPayoutPaid.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Recent authentication is required for this action",
    });
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("Transfer reference"), {
      target: { value: "FPS-1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark £85.00 paid" }));

    const stepUp = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(stepUp).toHaveTextContent("To mark £85.00 paid, sign in again.");
    expect(within(stepUp).getByRole("button", { name: "Sign in again" })).toBeInTheDocument();
  });

  it("keeps a failure in the dialog and repeats the idempotency key on retry", async () => {
    markPayoutPaid.mockResolvedValue({ ok: false, kind: "failed", message: "Try again" });
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("Transfer reference"), {
      target: { value: "FPS-1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark £85.00 paid" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Try again");
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark £85.00 paid" }));
    await waitFor(() => expect(markPayoutPaid).toHaveBeenCalledTimes(2));

    const keys = markPayoutPaid.mock.calls.map(([input]) => input.idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
  });
});

describe("the payout panel", () => {
  it("opens from the URL with the full record and the same Mark paid action", async () => {
    renderList(true, { payout: "0f8b2c4e-1111-4222-8333-444455556666" });
    const panel = await screen.findByRole("dialog", { name: /Payout to Theo Marsh/ });
    expect(within(panel).getByText("£100.00")).toBeInTheDocument();
    expect(within(panel).getByText("−£15.00")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Mark £85.00 paid" }));
    expect(
      await screen.findByRole("dialog", { name: "Mark the payout to Theo Marsh as paid?" }),
    ).toBeInTheDocument();
  });

  it("opens from the row and puts the record in the URL", async () => {
    renderList();
    fireEvent.click(within(grid()).getByRole("link", { name: "Ada Lee" }));
    const panel = await screen.findByRole("dialog", { name: /Payout to Ada Lee/ });
    expect(window.location.search).toBe("?payout=2b000000-1111-4222-8333-444455556666");
    expect(within(panel).getByText("FPS-0920-01")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /Mark .* paid/ })).not.toBeInTheDocument();
  });

  it("explains why a payout in its refund period cannot be paid yet", async () => {
    renderList(true, { payout: "1a000000-1111-4222-8333-444455556666" });
    const panel = await screen.findByRole("dialog", { name: /Payout to Cavendish Gallery/ });
    expect(within(panel).getByRole("button", { name: "Mark £120.00 paid" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});

describe("the payouts queue", () => {
  const theo = {
    link: "Theo Marsh",
    panel: /Payout to Theo Marsh/,
    id: "0f8b2c4e-1111-4222-8333-444455556666",
  };
  const cavendish = {
    link: "Cavendish Gallery",
    panel: /Payout to Cavendish Gallery/,
    id: "1a000000-1111-4222-8333-444455556666",
  };

  it("opens a payout in the URL, steps with J and K, and Esc returns to the row", async () => {
    renderList();
    await expectQueuePanel({
      grid: "Payouts",
      path: "/payouts",
      param: "payout",
      first: theo,
      second: cavendish,
      total: 4,
    });
  });

  it("closes the panel on Back, leaving the list where it was", async () => {
    renderList();
    await expectBackCloses({ grid: "Payouts", path: "/payouts", record: theo });
  });

  it("keeps the payout's own address for a new tab", () => {
    renderList();
    expect(within(grid()).getByRole("link", { name: "Theo Marsh" })).toHaveAttribute(
      "href",
      `/payouts?payout=${theo.id}`,
    );
  });

  it("asks before marking paid from the panel, and sends nothing until confirmed", async () => {
    renderList(true, { payout: theo.id });
    const panel = await screen.findByRole("dialog", { name: theo.panel });
    fireEvent.click(within(panel).getByRole("button", { name: "Mark £85.00 paid" }));
    expect(
      await screen.findByRole("dialog", { name: "Mark the payout to Theo Marsh as paid?" }),
    ).toBeInTheDocument();
    expect(markPayoutPaid).not.toHaveBeenCalled();
  });

  it("offers no Mark paid in the panel to a role that cannot pay", async () => {
    renderList(false, { payout: theo.id });
    const panel = await screen.findByRole("dialog", { name: theo.panel });
    expect(within(panel).queryByRole("button", { name: /Mark .* paid/ })).toBeNull();
  });
});

describe("payouts with a refund to review", () => {
  const MIRA = "9d000000-1111-4222-8333-444455556666";
  const heldPage: AdminPayoutList = {
    items: [
      row({
        payoutId: MIRA,
        ownerDisplayName: "Mira Hale",
        grossPence: 40_000,
        deductionsPence: 0,
        refundedPence: 0,
        netPence: 40_000,
        refundsToReview: 1,
        holds: ["Refund review"],
      }),
      row({
        payoutId: "9e000000-1111-4222-8333-444455556666",
        ownerDisplayName: "Ada Lee",
        status: "pending_refund_period",
        refundsToReview: 0,
        holds: ["Waiting for delivery", "Dispute"],
      }),
    ],
    nextCursor: null,
    counts: { due: 1, pending_refund_period: 1, refund_review: 1, owed_back: 2 },
  };

  beforeEach(() => {
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({ payoutId: MIRA }),
    });
  });

  it("adds the two views, after Due and after Paid, with their counts", () => {
    renderList(true, {}, heldPage);
    expect(screen.getByRole("link", { name: /Needs refund review\s*1/ })).toHaveAttribute(
      "href",
      "/payouts?view=refund_review",
    );
    expect(screen.getByRole("link", { name: /Owed back\s*2/ })).toHaveAttribute(
      "href",
      "/payouts?view=owed_back",
    );
  });

  it("shows every hold reason in the On hold column", () => {
    renderList(true, {}, heldPage);
    expect(within(tableRow("Mira Hale")).getByText("Refund review")).toBeInTheDocument();
    expect(
      within(tableRow("Ada Lee")).getByText("Waiting for delivery, Dispute"),
    ).toBeInTheDocument();
  });

  it("offers Review refund… in the row menu of the payout with a refund waiting, and disables Mark paid with the reason", () => {
    renderList(true, {}, heldPage);
    expect(menuItem("Mira Hale", /Review refund…/)).toBeInTheDocument();
    expect(menuItem("Ada Lee", /Review refund…/)).not.toBeInTheDocument();
    const blocked = menuItem("Mira Hale", /Mark £400.00 paid/);
    expect(blocked).toHaveAttribute("aria-disabled", "true");
    expect(blocked).toHaveTextContent("On hold until the refund is reviewed");
  });

  it("hides Review refund… from a role that may not review", () => {
    renderList(false, {}, heldPage);
    expect(screen.queryByRole("menuitem", { name: /Review refund…/ })).not.toBeInTheDocument();
  });

  it("opens the review dialog from the row menu", async () => {
    renderList(true, {}, heldPage);
    fireEvent.click(menuItem("Mira Hale", /Review refund…/) as HTMLElement);
    expect(
      await screen.findByRole("dialog", { name: "Review refund and release payout" }),
    ).toBeInTheDocument();
    expect(loadPayoutRefundReview).toHaveBeenCalledWith(MIRA);
  });

  it("shows the hold, a provisional net and the refunds in the panel, and Review refund… as the primary action", async () => {
    renderList(true, { payout: MIRA }, heldPage);
    const panel = await screen.findByRole("dialog", { name: /Payout to Mira Hale/ });
    expect(within(panel).getByText("On hold: Refund review")).toBeInTheDocument();
    expect(await within(panel).findByText("−£60.00")).toBeInTheDocument();
    expect(within(panel).getByText("(to review)")).toBeInTheDocument();
    expect(within(panel).getByText("£340.00")).toBeInTheDocument();
    expect(within(panel).getByText("(provisional until reviewed)")).toBeInTheDocument();
    expect(within(panel).getByText("Sale price")).toBeInTheDocument();
    expect(within(panel).getByText("LAX fees")).toBeInTheDocument();
    expect(
      within(panel).getByText("£60.00 · Damaged in transit · Item · Succeeded Mon 14 Dec"),
    ).toBeInTheDocument();
    expect(within(panel).getByText("Needs review")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /Mark .* paid/ })).not.toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Review refund…" }));
    expect(
      await screen.findByRole("dialog", { name: "Review refund and release payout" }),
    ).toBeInTheDocument();
  });

  it("shows what a paid payout was paid, never a provisional net, and what a review would ask back", async () => {
    const PAID = "9c000000-1111-4222-8333-444455556666";
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({ payoutId: PAID, status: "paid", paidAt: "2026-12-11T10:00:00.000Z" }),
    });
    const paidPage: AdminPayoutList = {
      ...heldPage,
      items: [
        row({
          payoutId: PAID,
          ownerDisplayName: "Mira Hale",
          status: "paid",
          grossPence: 40_000,
          deductionsPence: 0,
          refundedPence: 0,
          netPence: 40_000,
          paidAt: "2026-12-11T10:00:00.000Z",
          refundsToReview: 1,
          holds: ["Refund review"],
        }),
      ],
    };
    renderList(true, { payout: PAID }, paidPage);
    const panel = await screen.findByRole("dialog", { name: /Payout to Mira Hale/ });
    expect(await within(panel).findByText("−£60.00")).toBeInTheDocument();
    expect(within(panel).getByText("Net paid")).toBeInTheDocument();
    // The net it was paid at, beside the sale price.
    expect(within(panel).getAllByText("£400.00")).toHaveLength(2);
    expect(within(panel).queryByText("£340.00")).not.toBeInTheDocument();
    expect(within(panel).queryByText(/provisional/)).not.toBeInTheDocument();
    expect(within(panel).getByText("(to review)")).toBeInTheDocument();
    expect(within(panel).getByText("Owed back")).toBeInTheDocument();
    expect(within(panel).getByText("(proposed, until reviewed)")).toBeInTheDocument();
  });

  it("says the panel's refunds did not load, and tries again", async () => {
    loadPayoutRefundReview.mockResolvedValueOnce({ status: "failed" });
    renderList(true, { payout: MIRA }, heldPage);
    const panel = await screen.findByRole("dialog", { name: /Payout to Mira Hale/ });
    expect(
      await within(panel).findByText("The payout didn't load. Try again."),
    ).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Try again" }));
    expect(await within(panel).findByText("Needs review")).toBeInTheDocument();
  });

  it("shows Mark paid disabled with the hold's reason in the panel of a held payout nobody can review yet", async () => {
    renderList(true, { payout: "9e000000-1111-4222-8333-444455556666" }, heldPage);
    const panel = await screen.findByRole("dialog", { name: /Payout to Ada Lee/ });
    expect(within(panel).getByRole("button", { name: /Mark £85.00 paid/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("opens the dialog on the payout the order page linked to", async () => {
    window.history.replaceState(null, "", `/payouts?view=refund_review&payout=${MIRA}&review=1`);
    renderList(true, { view: "refund_review", payout: MIRA }, heldPage);
    expect(
      await screen.findByRole("dialog", { name: "Review refund and release payout" }),
    ).toBeInTheDocument();
  });

  it("reads the panel's refunds again once a review is saved, so it no longer says Needs review", async () => {
    reviewPayoutRefund.mockResolvedValue({
      ok: true,
      data: {
        payoutId: MIRA,
        status: "pending_refund_period",
        refundedPence: 6_000,
        netPence: 34_000,
        cancelled: false,
        owedBack: false,
        held: false,
      },
    });
    renderList(true, { payout: MIRA }, heldPage);
    const panel = await screen.findByRole("dialog", { name: /Payout to Mira Hale/ });
    expect(await within(panel).findByText("Needs review")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Review refund…" }));
    const dialog = await screen.findByRole("dialog", { name: "Review refund and release payout" });
    await within(dialog).findByText("Adds up to £60.00 of £60.00");
    // After the save the server reads the refund as reviewed.
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({
        payoutId: MIRA,
        adjustments: [
          adjustment({
            status: "reviewed",
            split: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
          }),
        ],
      }),
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Confirm and release/ }));
    await waitFor(() => expect(reviewPayoutRefund).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(panel).queryByText("Needs review")).not.toBeInTheDocument());
    expect(within(panel).getByText(/Reviewed/)).toBeInTheDocument();
  });

  it("clears ?review=1 and returns focus to the open panel when the linked dialog closes", async () => {
    window.history.replaceState(null, "", `/payouts?view=refund_review&payout=${MIRA}&review=1`);
    renderList(true, { view: "refund_review", payout: MIRA }, heldPage);
    const dialog = await screen.findByRole("dialog", { name: "Review refund and release payout" });
    await within(dialog).findByText("Adds up to £60.00 of £60.00");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Review refund and release payout" }),
      ).not.toBeInTheDocument(),
    );
    expect(window.location.search).not.toContain("review=1");
    const panel = await screen.findByRole("dialog", { name: /Payout to Mira Hale/ });
    await waitFor(() => expect(panel.contains(document.activeElement)).toBe(true));
  });

  it("lists a refund LAX paid in full on a payout with no hold and nothing off the artist", async () => {
    const LEE = "9f000000-1111-4222-8333-444455556666";
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({
        payoutId: LEE,
        holds: [],
        adjustments: [
          adjustment({
            purpose: "delivery",
            reason: null,
            sharePence: 1_200,
            refundPence: 1_200,
            status: "reviewed",
            split: { artistPence: 0, deliveryPence: 1_200, goodwillPence: 0 },
          }),
        ],
      }),
    });
    renderList(
      true,
      { payout: LEE },
      {
        items: [row({ payoutId: LEE, ownerDisplayName: "Lee Park", refundedPence: 0, holds: [] })],
        nextCursor: null,
        counts: {},
      },
    );
    const panel = await screen.findByRole("dialog", { name: /Payout to Lee Park/ });
    expect(await within(panel).findByText("Paid by LAX")).toBeInTheDocument();
  });

  it("shows no refunds section on a payout that has none", async () => {
    const LEE = "9f000000-1111-4222-8333-444455556666";
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({ payoutId: LEE, holds: [], adjustments: [] }),
    });
    renderList(
      true,
      { payout: LEE },
      {
        items: [row({ payoutId: LEE, ownerDisplayName: "Lee Park", holds: [] })],
        nextCursor: null,
        counts: {},
      },
    );
    const panel = await screen.findByRole("dialog", { name: /Payout to Lee Park/ });
    await waitFor(() => expect(loadPayoutRefundReview).toHaveBeenCalledWith(LEE));
    expect(within(panel).queryByText("Refunds on this order")).not.toBeInTheDocument();
  });

  it("reads no refunds and shows no error for a third-party sale payout, even one on hold", async () => {
    const SALE = "9a000000-1111-4222-8333-444455556666";
    loadPayoutRefundReview.mockClear();
    renderList(
      true,
      { payout: SALE },
      {
        items: [
          row({
            payoutId: SALE,
            ownerDisplayName: "Third Seller",
            source: "third_party_sale",
            status: "pending_refund_period",
            holds: ["Waiting for delivery"],
          }),
        ],
        nextCursor: null,
        counts: {},
      },
    );
    const panel = await screen.findByRole("dialog", { name: /Payout to Third Seller/ });
    expect(within(panel).getByText("On hold: Waiting for delivery")).toBeInTheDocument();
    expect(within(panel).queryByText("Refunds on this order")).not.toBeInTheDocument();
    expect(within(panel).queryByText("The payout didn't load. Try again.")).not.toBeInTheDocument();
    expect(loadPayoutRefundReview).not.toHaveBeenCalled();
  });

  it("treats a refund read that finds no order line as no refunds, not a failure", async () => {
    const LEE = "9f000000-1111-4222-8333-444455556666";
    loadPayoutRefundReview.mockResolvedValue({ status: "not_found" });
    renderList(
      true,
      { payout: LEE },
      {
        items: [
          row({ payoutId: LEE, ownerDisplayName: "Lee Park", refundedPence: 500, holds: [] }),
        ],
        nextCursor: null,
        counts: {},
      },
    );
    const panel = await screen.findByRole("dialog", { name: /Payout to Lee Park/ });
    expect(await within(panel).findByText("No refunds on this payout.")).toBeInTheDocument();
    expect(within(panel).queryByText("The payout didn't load. Try again.")).not.toBeInTheDocument();
  });

  it("does not show one payout's refunds in the panel of the next payout while it loads", async () => {
    const A = "9a000000-1111-4222-8333-444455556666";
    const B = "9b000000-1111-4222-8333-444455556666";
    loadPayoutRefundReview.mockImplementation(async (id: string) =>
      id === A ? { status: "ok", data: review({ payoutId: A }) } : new Promise(() => {}),
    );
    const items = [
      row({ payoutId: A, ownerDisplayName: "Alma", holds: ["Refund review"], refundsToReview: 1 }),
      row({ payoutId: B, ownerDisplayName: "Bram", holds: ["Refund review"], refundsToReview: 1 }),
    ];
    renderList(true, { payout: A }, { items, nextCursor: null, counts: {} });
    const alma = await screen.findByRole("dialog", { name: /Payout to Alma/ });
    expect(await within(alma).findByText("Needs review")).toBeInTheDocument();
    // J steps the panel to the next payout in the queue without closing it.
    fireEvent.keyDown(alma, { key: "j" });
    const panel = await screen.findByRole("dialog", { name: /Payout to Bram/ });
    expect(within(panel).queryByText("Needs review")).not.toBeInTheDocument();
  });

  it("explains an empty Needs refund review view", () => {
    renderList(true, { view: "refund_review" }, { items: [], nextCursor: null, counts: {} });
    expect(screen.getByText("No refunds to review")).toBeInTheDocument();
    expect(
      screen.getByText(
        "When a refund on an order goes through, the artist's payout waits here for you to confirm how much comes off it.",
      ),
    ).toBeInTheDocument();
  });
});

describe("viewing a reviewed refund", () => {
  const LEE = "9f000000-1111-4222-8333-444455556666";
  const reviewedPage: AdminPayoutList = {
    items: [row({ payoutId: LEE, ownerDisplayName: "Lee Park", refundedPence: 6_000, holds: [] })],
    nextCursor: null,
    counts: {},
  };
  const reviewed = () =>
    review({
      payoutId: LEE,
      holds: [],
      adjustments: [
        adjustment({
          status: "reviewed",
          split: { artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 },
          reviewedByName: "R. Patel",
          reviewedAt: "2026-12-15T09:00:00.000Z",
          note: "Artist agreed to share the cost",
        }),
      ],
    });

  it.each([true, false])(
    "opens the read-only dialog from the refund's row (can mark paid: %s) and gives focus back",
    async (canMarkPaid) => {
      loadPayoutRefundReview.mockResolvedValue({ status: "ok", data: reviewed() });
      renderList(canMarkPaid, { payout: LEE }, reviewedPage);
      const panel = await screen.findByRole("dialog", { name: /Payout to Lee Park/ });
      const viewReview = await within(panel).findByRole("button", {
        name: "View review of £60.00 refund",
      });
      viewReview.focus();
      fireEvent.click(viewReview);
      const dialog = await screen.findByRole("dialog", {
        name: "Review refund and release payout",
      });
      await within(dialog).findByText("Mira Hale");
      expect(within(dialog).getByText("£40.00")).toBeInTheDocument();
      expect(within(dialog).getByText("£20.00")).toBeInTheDocument();
      expect(within(dialog).getByText("Reviewed by R. Patel, Tue 15 Dec")).toBeInTheDocument();
      expect(within(dialog).getByText("Artist agreed to share the cost")).toBeInTheDocument();
      expect(within(dialog).queryByRole("button", { name: /Confirm/ })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(viewReview).toHaveFocus());
    },
  );

  it("offers no View review on a refund still to review", async () => {
    loadPayoutRefundReview.mockResolvedValue({
      status: "ok",
      data: review({ payoutId: LEE }),
    });
    renderList(true, { payout: LEE }, reviewedPage);
    const panel = await screen.findByRole("dialog", { name: /Payout to Lee Park/ });
    await within(panel).findByText("Needs review");
    expect(within(panel).queryByRole("button", { name: /View review/ })).not.toBeInTheDocument();
  });
});
