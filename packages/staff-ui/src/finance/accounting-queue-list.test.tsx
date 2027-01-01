import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffTooltipProvider, useStaffStepUp } from "../index.js";
import { AccountingQueueList, type AccountingQueueListProps } from "./accounting-queue-list.js";
import { type AccountingHref, toAccountingStaffRows } from "./accounting-queue.vm.js";
import { accountingRow } from "./testing.js";

const { tryAgain, release, bookToday, refresh, navigate } = vi.hoisted(() => ({
  tryAgain: vi.fn(),
  release: vi.fn(),
  bookToday: vi.fn(),
  refresh: vi.fn(),
  navigate: vi.fn(),
}));

const href: AccountingHref = (_search, patch) =>
  `/accounting?${new URLSearchParams(
    Object.entries(patch).flatMap(([k, v]) =>
      v === null || v === undefined ? [] : [[k, String(v)]],
    ),
  )}`;

function PlainLink({ href: to, children, ...rest }: { href: string; children: React.ReactNode }) {
  return (
    <a href={to} {...rest}>
      {children}
    </a>
  );
}

const rows = toAccountingStaffRows([
  accountingRow(),
  accountingRow({
    id: "doc-2",
    reference: "LAX-BID-CN-7",
    label: "Credit note · Bid",
    documentType: "credit_note",
    product: "bid",
    organisation: "london_auction_xchange",
    lockedPeriod: true,
    problem: "The document's date is in a period that is locked in Books.",
  }),
]);
const counts = { needs_person: 4, failed: 2, waiting: 0, issued: 9 };

type ListData = Omit<AccountingQueueListProps, "ports" | "listKey">;

/** The list with its ports stood in for, as an admin would wire them. */
function Wired(props: ListData) {
  const stepUp = useStaffStepUp({ onReauthenticate: vi.fn() });
  return (
    <AccountingQueueList
      {...props}
      listKey="test.accounting"
      ports={{
        href,
        navigation: { pending: false, navigate, Link: PlainLink },
        actions: { tryAgain, release, bookToday },
        stepUp,
        notify: { success: vi.fn(), error: vi.fn() },
        refresh,
      }}
    />
  );
}

function renderList(patch: Partial<ListData> = {}) {
  const props: ListData = {
    search: {},
    tab: "failed",
    rows,
    counts,
    issuedToday: 0,
    lastSent: null,
    reference: "",
    referenceError: null,
    pageSize: 50,
    pagination: { summary: "1–2 of 2 documents", prevHref: null, nextHref: null },
    filtered: false,
    loadError: null,
    canAct: true,
    rehearsal: false,
    unreadable: 0,
    ...patch,
  };
  return render(
    <StaffTooltipProvider>
      <Wired {...props} />
    </StaffTooltipProvider>,
  );
}

async function openActions(reference: string) {
  const [trigger] = screen.getAllByRole("button", {
    name: new RegExp(`Actions for .*${reference}`),
  });
  if (!trigger) throw new Error("no actions");
  fireEvent.keyDown(trigger, { key: "Enter" });
  return screen.findByRole("menu");
}

describe("AccountingQueueList", () => {
  beforeEach(() => {
    tryAgain.mockReset();
    bookToday.mockReset();
    refresh.mockReset();
    navigate.mockReset();
  });

  it("lists each document with its reference, type, amount and problem", () => {
    renderList();
    for (const text of [
      "LAX-BID-INV-01hx3",
      "Invoice · Bid",
      "Credit note · Bid",
      "£150.00",
      "Failed",
      "Locked period",
      "A line carries VAT, but Books has no VAT rate set up for it.",
    ]) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
  });

  it("counts the waiting tabs, and the Issued tab by today's total", () => {
    renderList({ issuedToday: 5 });
    const tabs = screen.getByRole("navigation", { name: /views/i });
    expect(within(tabs).getByRole("link", { name: /Needs a person/ })).toHaveTextContent("4");
    expect(within(tabs).getByRole("link", { name: /Failed/ })).toHaveTextContent("2");
    expect(within(tabs).getByRole("link", { name: /Issued today/ })).toHaveTextContent("5");
  });

  it("leaves the Issued tab uncounted when nothing was issued today", () => {
    renderList({ issuedToday: 0 });
    const tabs = screen.getByRole("navigation", { name: /views/i });
    expect(within(tabs).getByRole("link", { name: /Issued/ })).not.toHaveTextContent(/\d/);
  });

  it("gives Last problem the table's spare room and keeps the phone's Tried line out of the table", () => {
    renderList();
    const table = screen.getByRole("grid", { name: "Accounting documents" });
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((th) => th.textContent);
    expect(headers).toContain("Last problem");
    expect(headers).not.toContain("Tried");
    // The flexible column sets no width of its own; the table keeps room for it.
    const problem = within(table).getByRole("columnheader", { name: "Last problem" });
    expect(problem.style.width).toBe("");
    expect(table.style.getPropertyValue("--staff-table-min-lg")).not.toBe("");
  });

  it("on a phone, shows the whole reference, the status under it and the last problem", () => {
    renderList();
    const list = screen.getByRole("list", { name: "Accounting documents" });
    const [first] = within(list).getAllByRole("listitem");
    if (!first) throw new Error("no rows");
    // The reference wraps instead of being cut.
    expect(within(first).getByText("LAX-BID-INV-01hx3")).not.toHaveClass("truncate");
    expect(
      within(first).getByText("A line carries VAT, but Books has no VAT rate set up for it."),
    ).toHaveClass("line-clamp-2");
    expect(within(first).getByText("Failed")).toBeInTheDocument();
    expect(within(first).getByText(/Tried twice|Tried 2 times/)).toBeInTheDocument();
  });

  it("on a phone, leaves the last-problem line out when there is no problem; the table keeps an empty value", () => {
    renderList({
      tab: "waiting",
      rows: toAccountingStaffRows([
        accountingRow({
          id: "doc-n",
          reference: "LAX-BID-INV-none",
          state: "pending",
          problem: null,
        }),
      ]),
    });
    const list = screen.getByRole("list", { name: "Accounting documents" });
    const [card] = within(list).getAllByRole("listitem");
    if (!card) throw new Error("no rows");
    expect(card.querySelector('[data-mobile-slot="detail"]')).toBeNull();
    expect(within(card).queryByText("None", { exact: true })).toBeNull();
    // The table cell still reads as "None" to assistive tech.
    const table = screen.getByRole("grid", { name: "Accounting documents" });
    expect(within(table).getAllByText("None").length).toBeGreaterThan(0);
  });

  it("on a phone, lets the Tried line wrap beside Try again instead of cutting the time off", () => {
    renderList();
    const list = screen.getByRole("list", { name: "Accounting documents" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const meta = row.querySelector("[data-meta-line]");
      if (!meta) throw new Error("no meta line");
      // The kit's meta slot truncates; this line opts back into wrapping, whole time included.
      expect(meta).toHaveClass("whitespace-normal");
      expect(meta).not.toHaveClass("truncate");
      expect(meta.textContent).toMatch(/^Tried (once|\d+ times) · last .+\d{2}:\d{2}/);
    }
  });

  it("has no Company control and no Company column, and never names Art Exchange", () => {
    const { container } = renderList();
    expect(screen.queryByRole("group", { name: "Company" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Company" })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Art Exchange/);
  });

  it("names the source and when it last reached Books", () => {
    renderList({ lastSent: { at: "2026-11-11T09:00:00.000Z", rehearsal: false } });
    expect(screen.getByText(/Zoho Books · last sent/)).toBeInTheDocument();
  });

  it("names the company once in the header when the screen is for one", () => {
    renderList({
      companyName: "London Art Exchange Ltd",
      lastSent: { at: "2026-11-11T09:00:00.000Z", rehearsal: false },
    });
    expect(
      screen.getByText(/Zoho Books · London Art Exchange Ltd · last sent/),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/London Art Exchange Ltd/)).toHaveLength(1);
  });

  it("says when the last document was only rehearsed", () => {
    renderList({ lastSent: { at: "2026-11-11T09:00:00.000Z", rehearsal: true } });
    expect(screen.getByText(/Rehearsal only · last rehearsed/)).toBeInTheDocument();
  });

  it("tries a document again after a confirm that names the same reference", async () => {
    tryAgain.mockResolvedValue({
      ok: true,
      data: { id: rows[0]?.id, reference: "LAX-BID-INV-01hx3", outcome: "requeued" },
    });
    renderList();
    const menu = await openActions("LAX-BID-INV-01hx3");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Try again" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Try LAX-BID-INV-01hx3 again?")).toBeInTheDocument();
    expect(within(dialog).getByText(/No new document is made/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(tryAgain).toHaveBeenCalledTimes(1));
    expect(tryAgain.mock.calls[0]?.[0]).toMatchObject({ documentId: rows[0]?.id });
    expect(tryAgain.mock.calls[0]?.[0].idempotencyKey).toEqual(expect.any(String));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("offers each actionable row a visible Try again button", () => {
    renderList();
    // The failed row has a Try again button in its own cell, as well as in the … menu.
    expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(0);
  });

  it("explains a locked period above the list", () => {
    renderList({ tab: "needs_person" });
    expect(screen.getByText("1 document is dated in a locked period")).toBeInTheDocument();
  });

  it("requires an acknowledgement before trying a locked period again", async () => {
    renderList();
    const menu = await openActions("LAX-BID-CN-7");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Try again" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/accountant has closed/)).toBeInTheDocument();
    const confirm = within(dialog).getByRole("button", { name: "Try again" });
    expect(confirm).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("checkbox"));
    expect(confirm).toBeEnabled();
  });

  it("keeps the dialog open with the reason when the try again is refused", async () => {
    tryAgain.mockResolvedValue({ ok: false, error: "This document cannot be tried again now." });
    renderList();
    const menu = await openActions("LAX-BID-INV-01hx3");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Try again" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    expect(
      await within(dialog).findByText("This document cannot be tried again now."),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("asks to confirm it's them for a stale sign-in, without a failure in the confirm dialog", async () => {
    tryAgain.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      errorCode: "step_up_required",
    });
    renderList();
    const menu = await openActions("LAX-BID-INV-01hx3");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Try again" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
    const stepUp = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(stepUp).toHaveTextContent("To resend this document, sign in again.");
    expect(screen.queryByText("The document was not sent again")).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("offers no try again to someone who may only look", async () => {
    renderList({ canAct: false });
    const menu = await openActions("LAX-BID-INV-01hx3");
    expect(within(menu).queryByRole("menuitem", { name: "Try again" })).not.toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Copy lax reference" })).toBeInTheDocument();
  });

  it("opens a details sheet with the whole problem when a row is opened", async () => {
    renderList();
    fireEvent.click(screen.getAllByText("LAX-BID-INV-01hx3")[0] as HTMLElement);
    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByText("A line carries VAT, but Books has no VAT rate set up for it."),
    ).toBeInTheDocument();
    expect(within(sheet).getByText("lax reference")).toBeInTheDocument();
  });

  it("links an issued document to Books by its Books number", () => {
    renderList({
      tab: "issued",
      rows: toAccountingStaffRows([
        accountingRow({
          state: "issued",
          problem: null,
          canTryAgain: false,
          books: {
            number: "INV-000042",
            id: "4600000000123",
            url: "https://books.zoho.eu/app/1#/invoices/4600000000123",
          },
        }),
      ]),
    });
    expect(screen.getAllByRole("link", { name: /INV-000042/ })[0]).toHaveAttribute(
      "href",
      "https://books.zoho.eu/app/1#/invoices/4600000000123",
    );
  });

  it("searches by lax reference from the toolbar", () => {
    renderList();
    const search = screen.getByRole("searchbox", { name: /lax reference/ });
    fireEvent.change(search, { target: { value: "LAX-BID-INV-9" } });
    fireEvent.submit(search.closest("form") as HTMLFormElement);
    expect(navigate).toHaveBeenCalledWith(expect.stringContaining("reference=LAX-BID-INV-9"));
  });

  it("warns when the search is not a lax reference", () => {
    renderList({ referenceError: "Enter a lax reference, e.g. LAX-BID-INV-….", rows: [] });
    expect(screen.getByText("That is not a lax reference")).toBeInTheDocument();
  });

  it("says a rehearsal reaches no Books organisation", () => {
    renderList({ rehearsal: true });
    expect(screen.getByText("Rehearsal only")).toBeInTheDocument();
  });

  it("explains an empty tab as good news", () => {
    renderList({ tab: "needs_person", rows: [], pagination: null });
    expect(screen.getByText("Nothing needs a person")).toBeInTheDocument();
  });

  it("shows a failure in place of the rows, with a way to try loading again", () => {
    renderList({
      rows: [],
      pagination: null,
      loadError: "We could not reach the accounting service.",
    });
    expect(screen.getByText("Accounting documents couldn't be loaded")).toBeInTheDocument();
    expect(screen.getByText("We could not reach the accounting service.")).toBeInTheDocument();
  });
});

describe("AccountingQueueList: payments", () => {
  it("lists bank transfers part received above the documents, with nothing to try", () => {
    renderList({
      partFunded: [
        {
          reference: "LAX-BID-PAY-grp-0b6a7c1e",
          kind: "Pay several",
          buyer: "Collector Ltd",
          received: "£1,000.01 of £2,500.00 received",
          since: null,
        },
      ],
    });
    const list = screen.getByRole("list", { name: "Bank transfers part received" });
    expect(within(list).getByText("LAX-BID-PAY-grp-0b6a7c1e")).toBeTruthy();
    expect(
      within(list).getByText(/Pay several · Collector Ltd · £1,000.01 of £2,500.00 received/),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Nothing goes to Books until the whole amount has arrived and been applied.",
      ),
    ).toBeTruthy();
  });

  it("shows a parked delivery invoice as waiting for the accountant, without Try again", () => {
    renderList({
      tab: "needs_person",
      rows: toAccountingStaffRows([
        accountingRow({
          reference: "LAX-BID-INV-dlv-0b6a7c1e",
          label: "Delivery · Pay several",
          state: "needs_review",
          parked: "vat_on_delivery",
          canTryAgain: false,
          problem:
            "VAT on delivery. This stays out of Books until the accountant confirms how delivery is booked. Then press Release.",
        }),
      ]),
    });
    expect(screen.getAllByText("Waiting for the accountant").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Delivery · Pay several").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("offers Release on a parked row to someone who may act, confirms, and sends it", async () => {
    release.mockResolvedValue({
      ok: true,
      data: {
        id: "doc-p",
        reference: "LAX-BID-INV-dlv-0b6a7c1e",
        outcome: "released",
        rebuilt: true,
      },
    });
    renderList({
      tab: "needs_person",
      rows: toAccountingStaffRows([
        accountingRow({
          id: "doc-p",
          reference: "LAX-BID-INV-dlv-0b6a7c1e",
          state: "needs_review",
          parked: "vat_on_delivery",
          canTryAgain: false,
          canRelease: true,
        }),
      ]),
    });
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Release" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Release LAX-BID-INV-dlv-0b6a7c1e?")).toBeTruthy();
    expect(
      within(dialog).getByText(/If the reason is not settled, nothing changes\./),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Release" }));
    await waitFor(() => expect(release).toHaveBeenCalledTimes(1));
    expect(release.mock.calls[0]?.[0]).toMatchObject({ documentId: "doc-p" });
    expect(tryAgain).not.toHaveBeenCalled();
  });

  it("names the row's own product in the release dialog", async () => {
    renderList({
      tab: "needs_person",
      rows: toAccountingStaffRows([
        accountingRow({
          id: "doc-s",
          reference: "LAX-SHOP-INV-dlv-0b6a7c1e",
          product: "shop",
          state: "needs_review",
          parked: "vat_on_delivery",
          canTryAgain: false,
          canRelease: true,
        }),
      ]),
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Release" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText(/It is checked against what Shop holds now and queued for Books/),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/what Bid holds now/)).toBeNull();
  });

  it("asks to confirm it's them before a release when the sign-in is stale", async () => {
    release.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      errorCode: "step_up_required",
    });
    renderList({
      tab: "needs_person",
      rows: toAccountingStaffRows([
        accountingRow({
          id: "doc-p",
          reference: "LAX-BID-INV-dlv-0b6a7c1e",
          state: "needs_review",
          parked: "vat_on_delivery",
          canTryAgain: false,
          canRelease: true,
        }),
      ]),
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Release" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Release" }));
    const stepUp = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(stepUp).toHaveTextContent("To release this document, sign in again.");
    expect(screen.queryByText("The document was not released")).toBeNull();
  });

  it("shows the API's reason when a release is refused, and offers no Release to someone who may only look", async () => {
    release.mockResolvedValue({
      ok: false,
      error:
        "The accountant has not yet confirmed how delivery is booked, so this stays out of Books.",
    });
    const parked = toAccountingStaffRows([
      accountingRow({
        id: "doc-p",
        reference: "LAX-BID-INV-dlv-0b6a7c1e",
        state: "needs_review",
        parked: "vat_on_delivery",
        canTryAgain: false,
        canRelease: true,
      }),
    ]);
    const { unmount } = renderList({ tab: "needs_person", rows: parked });
    fireEvent.click(screen.getAllByRole("button", { name: "Release" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Release" }));
    expect(await within(dialog).findByText("The document was not released")).toBeTruthy();
    expect(
      within(dialog).getByText(/accountant has not yet confirmed how delivery is booked/),
    ).toBeTruthy();
    unmount();
    renderList({ tab: "needs_person", rows: parked, canAct: false });
    expect(screen.queryByRole("button", { name: "Release" })).toBeNull();
  });

  it("names the invoice a waiting payment waits for and where it is, in the row and the details", async () => {
    renderList({
      tab: "waiting",
      rows: toAccountingStaffRows([
        accountingRow({
          id: "doc-w",
          reference: "LAX-BID-PAY-grp-0b6a7c1e",
          documentType: "payment",
          state: "pending",
          attempts: 0,
          problem: null,
          problemCode: null,
          canTryAgain: false,
          appliedTo: [{ reference: "LAX-BID-INV-01hx3", amountPence: 15_000 }],
          waitingFor: [{ reference: "LAX-BID-INV-01hx3", state: "failed" }],
        }),
      ]),
    });
    expect(screen.getAllByText("Waiting for LAX-BID-INV-01hx3 · Failed").length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByText("LAX-BID-PAY-grp-0b6a7c1e")[0] as HTMLElement);
    const sheet = await screen.findByRole("dialog");
    const waiting = within(sheet).getByRole("region", { name: "Waiting for" });
    expect(within(waiting).getByText("LAX-BID-INV-01hx3")).toBeTruthy();
    expect(within(waiting).getByText("Failed")).toBeTruthy();
  });

  it("does not say Books gave no reason for a payment never tried; it says when it will be sent", async () => {
    renderList({
      tab: "waiting",
      rows: toAccountingStaffRows([
        accountingRow({
          id: "doc-q",
          reference: "LAX-BID-PAY-grp-0b6a7c1e",
          documentType: "payment",
          state: "pending",
          attempts: 0,
          problem: null,
          problemCode: null,
          canTryAgain: false,
          appliedTo: [{ reference: "LAX-BID-INV-01hx3", amountPence: 15_000 }],
        }),
      ]),
    });
    fireEvent.click(screen.getAllByText("LAX-BID-PAY-grp-0b6a7c1e")[0] as HTMLElement);
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).queryByText("Last problem")).toBeNull();
    expect(within(sheet).queryByText("Books gave no reason.")).toBeNull();
    expect(within(sheet).getByText("Not sent yet")).toBeTruthy();
    expect(within(sheet).getAllByText("Sent once each invoice it pays is in Books.")).toHaveLength(
      1,
    );
  });

  it("titles a parked notice once: the body does not repeat 'Waiting for the accountant'", async () => {
    renderList({
      tab: "needs_person",
      rows: toAccountingStaffRows([
        accountingRow({
          id: "doc-v",
          reference: "LAX-BID-INV-dlv-0b6a7c1e",
          state: "needs_review",
          parked: "vat_on_delivery",
          attempts: 0,
          canTryAgain: false,
          problem:
            "VAT on delivery. This stays out of Books until the accountant confirms how delivery is booked. Then press Release.",
        }),
      ]),
    });
    fireEvent.click(screen.getAllByText("LAX-BID-INV-dlv-0b6a7c1e")[0] as HTMLElement);
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getAllByText("Waiting for the accountant").length).toBeGreaterThan(0);
    expect(within(sheet).getByText(/^VAT on delivery\. This stays out of Books/)).toBeTruthy();
    expect(within(sheet).queryByText(/Waiting for the accountant: VAT/)).toBeNull();
  });
});

describe("AccountingQueueList: book on today's date", () => {
  const locked = toAccountingStaffRows([
    accountingRow({
      lockedPeriod: true,
      problem: "This falls in a period your accountant has closed.",
      bookToday: { from: "2026-11-12", to: "2027-01-05" },
    }),
  ]);

  beforeEach(() => {
    bookToday.mockReset();
    refresh.mockReset();
  });

  async function openDialog() {
    renderList({ rows: locked, tab: "needs_person" });
    fireEvent.click(screen.getAllByRole("button", { name: "Book on today's date" })[0] as Element);
    return screen.findByRole("dialog");
  }

  it("states both days in the confirm, and sends today with the request", async () => {
    bookToday.mockResolvedValue({ ok: true, data: { outcome: "requeued" } });
    const dialog = await openDialog();

    expect(dialog).toHaveTextContent("Book LAX-BID-INV-01hx3 on today's date?");
    expect(dialog).toHaveTextContent("Dated now");
    expect(dialog).toHaveTextContent("Thu 12 Nov 2026");
    expect(dialog).toHaveTextContent("Tue 5 Jan 2027");
    fireEvent.click(within(dialog).getByRole("button", { name: "Book on today's date" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(bookToday).toHaveBeenCalledTimes(1);
    expect(bookToday).toHaveBeenCalledWith({
      documentId: locked[0]?.id,
      idempotencyKey: expect.any(String),
      date: "2027-01-05",
    });
  });

  it("keeps the dialog open with the reason when it is refused", async () => {
    bookToday.mockResolvedValue({ ok: false, error: "The date has changed." });
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Book on today's date" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The document was not booked on today's date",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps Try again in the row's menu, for a reopened period", async () => {
    renderList({ rows: locked, tab: "needs_person" });
    const menu = await openActions("LAX-BID-INV-01hx3");

    expect(within(menu).getByRole("menuitem", { name: "Try again" })).toBeInTheDocument();
    expect(
      within(menu).getByRole("menuitem", { name: "Book on today's date" }),
    ).toBeInTheDocument();
  });

  it("offers it to nobody who may only look", () => {
    renderList({ rows: locked, tab: "needs_person", canAct: false });
    expect(screen.queryByRole("button", { name: "Book on today's date" })).toBeNull();
  });
});
