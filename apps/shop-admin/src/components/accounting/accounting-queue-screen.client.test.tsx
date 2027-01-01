// @vitest-environment jsdom
import { laxStaffAccess } from "@/server/domain/lax-staff-access";
import { StaffAccessProvider, StaffTooltipProvider } from "@auction/staff-ui";
import { toAccountingStaffRows } from "@auction/staff-ui/finance";
import { accountingRow } from "@auction/staff-ui/finance/testing";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  bookTodayAccountingDocument,
  tryAgainAccountingDocument,
  releaseAccountingDocument,
  refresh,
  success,
  startStepUpReauth,
} = vi.hoisted(() => ({
  bookTodayAccountingDocument: vi.fn(),
  tryAgainAccountingDocument: vi.fn(),
  releaseAccountingDocument: vi.fn(),
  refresh: vi.fn(),
  success: vi.fn(),
  startStepUpReauth: vi.fn(),
}));

vi.mock("@/server/application/admin-accounting-actions.server", () => ({
  bookTodayAccountingDocument,
  tryAgainAccountingDocument,
  releaseAccountingDocument,
}));
vi.mock("@/components/step-up-reauth.client", () => ({
  startStepUpReauth,
  recentStepUpReauth: () => false,
  clearStepUpReauth: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  usePathname: () => "/accounting",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success, error: vi.fn(), warning: vi.fn() }),
  Toaster: () => null,
}));

const { installLayoutStubs } = await import("@/test/radix-stubs");
installLayoutStubs();
const { AccountingQueueScreen } = await import("./accounting-queue-screen.client");

const ROW = accountingRow({
  id: "6c1f3a50-1f43-4f63-9f2b-5e8f3f7f1a10",
  reference: "LAX-SHOP-INV-0001",
  organisation: "london_art_exchange",
  product: "shop",
});

function show(canAct: boolean) {
  return render(
    <StaffTooltipProvider>
      <StaffAccessProvider access={laxStaffAccess(["accounting.read"], "Finance")}>
        <AccountingQueueScreen
          search={{ tab: "failed" }}
          tab="failed"
          rows={toAccountingStaffRows([ROW])}
          counts={{ needs_person: 0, failed: 1, waiting: 0, issued: 0 }}
          issuedToday={0}
          lastSent={null}
          reference=""
          referenceError={null}
          pageSize={50}
          pagination={null}
          filtered={false}
          loadError={null}
          canAct={canAct}
          rehearsal={false}
          unreadable={0}
        />
      </StaffAccessProvider>
    </StaffTooltipProvider>,
  );
}

async function confirmTryAgain() {
  fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0] as HTMLElement);
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Try again" }));
}

describe("LAX Admin Accounting screen", () => {
  beforeEach(() => {
    for (const fn of [
      bookTodayAccountingDocument,
      tryAgainAccountingDocument,
      releaseAccountingDocument,
      refresh,
      success,
    ]) {
      fn.mockReset();
    }
    startStepUpReauth.mockReset();
  });

  it("lists the document and offers Try again to someone who may act", () => {
    show(true);
    expect(screen.getAllByText("LAX-SHOP-INV-0001").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Try again" }).length).toBeGreaterThan(0);
  });

  it("is view only without the write permission: no Try again and no Release", () => {
    show(false);
    expect(screen.getAllByText("LAX-SHOP-INV-0001").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Release" })).toBeNull();
  });

  it("sends the document again under an idempotency key, then toasts and refreshes", async () => {
    tryAgainAccountingDocument.mockResolvedValue({
      ok: true,
      data: { id: ROW.id, reference: ROW.reference, outcome: "requeued" },
    });
    show(true);
    await confirmTryAgain();
    await waitFor(() => expect(tryAgainAccountingDocument).toHaveBeenCalledTimes(1));
    expect(tryAgainAccountingDocument.mock.calls[0]?.[0]).toMatchObject({
      documentId: ROW.id,
      idempotencyKey: expect.any(String),
    });
    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(success.mock.calls[0]?.[0]).toContain("LAX-SHOP-INV-0001");
    expect(refresh).toHaveBeenCalled();
  });

  it("asks the person to confirm it is them when the sign-in is stale", async () => {
    tryAgainAccountingDocument.mockResolvedValue({
      ok: false,
      kind: "step_up_required",
      message: "Sign in again with step-up to continue.",
    });
    show(true);
    await confirmTryAgain();
    const stepUp = await screen.findByRole("dialog", { name: /confirm it/i });
    expect(stepUp).toHaveTextContent("To resend this document, sign in again.");
    expect(success).not.toHaveBeenCalled();
    fireEvent.click(within(stepUp).getByRole("button", { name: /sign in again/i }));
    expect(startStepUpReauth).toHaveBeenCalledWith("/accounting");
  });

  it("shows why a try again was refused, in the dialog", async () => {
    tryAgainAccountingDocument.mockResolvedValue({
      ok: false,
      kind: "conflict",
      message: "This document cannot be tried again.",
    });
    show(true);
    await confirmTryAgain();
    expect(await screen.findByText("This document cannot be tried again.")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("books a locked-period failure on the day the dialog named, under an idempotency key", async () => {
    bookTodayAccountingDocument.mockResolvedValue({
      ok: true,
      data: { id: ROW.id, reference: ROW.reference, outcome: "requeued", bookedOn: "2026-11-20" },
    });
    const row = { ...ROW, bookToday: { from: "2026-09-30", to: "2026-11-20" } };
    render(
      <StaffTooltipProvider>
        <StaffAccessProvider access={laxStaffAccess(["accounting.read"], "Finance")}>
          <AccountingQueueScreen
            search={{ tab: "failed" }}
            tab="failed"
            rows={toAccountingStaffRows([row])}
            counts={{ needs_person: 0, failed: 1, waiting: 0, issued: 0 }}
            issuedToday={0}
            lastSent={null}
            reference=""
            referenceError={null}
            pageSize={50}
            pagination={null}
            filtered={false}
            loadError={null}
            canAct
            rehearsal={false}
            unreadable={0}
          />
        </StaffAccessProvider>
      </StaffTooltipProvider>,
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "Book on today's date" })[0] as HTMLElement,
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Book on today's date" }));
    await waitFor(() => expect(bookTodayAccountingDocument).toHaveBeenCalledTimes(1));
    expect(bookTodayAccountingDocument.mock.calls[0]?.[0]).toMatchObject({
      documentId: ROW.id,
      date: "2026-11-20",
      idempotencyKey: expect.any(String),
    });
    await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
    expect(refresh).toHaveBeenCalled();
  });

  it.each([
    ["shop", "Shop"],
    ["lax_art", "Art"],
  ] as const)("names %s as %s in the release dialog, not both products", async (product, label) => {
    const row = accountingRow({
      id: "6c1f3a50-1f43-4f63-9f2b-5e8f3f7f1a11",
      reference: "LAX-SHOP-INV-0002",
      organisation: "london_art_exchange",
      product,
      state: "needs_review",
      parked: "vat_on_delivery",
      canTryAgain: false,
      canRelease: true,
    });
    render(
      <StaffTooltipProvider>
        <StaffAccessProvider
          access={laxStaffAccess(["accounting.read", "accounting.write"], "Finance")}
        >
          <AccountingQueueScreen
            search={{}}
            tab="needs_person"
            rows={toAccountingStaffRows([row])}
            counts={{ needs_person: 1, failed: 0, waiting: 0, issued: 0 }}
            issuedToday={0}
            lastSent={null}
            reference=""
            referenceError={null}
            pageSize={50}
            pagination={null}
            filtered={false}
            loadError={null}
            canAct
            rehearsal={false}
            unreadable={0}
          />
        </StaffAccessProvider>
      </StaffTooltipProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Release" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(`It is checked against what ${label} holds now`);
    expect(dialog).not.toHaveTextContent("Shop and Art");
  });
});
