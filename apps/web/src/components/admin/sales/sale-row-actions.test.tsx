import { bidStaffAccess } from "@/lib/admin/bid-staff-access";
import type { SalesStaffRow } from "@/lib/admin/sales/sales-staff-list.vm";
import type { StaffAccess } from "@auction/staff-ui";
import type { StaffRoles } from "@auction/types";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saleRowActions } from "./sale-row-actions";
import { saleActionTarget } from "./sales-staff-list";
import { useSaleActions } from "./use-sale-actions";
import { useSaleAtgActions } from "./use-sale-atg-actions";

const refresh = vi.fn();
const atgAction = vi.fn();
const notifySuccess = vi.fn();
const notifyError = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("next/link", async () => (await import("@/test/row-link")).nextLinkMock());
vi.mock("@/lib/actions/admin-atg", () => ({
  adminAtgSaleActionResultAction: (...args: unknown[]) => atgAction(...args),
}));
vi.mock("@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations", () => ({
  adminCancelSaleResultAction: vi.fn(),
  adminMarkSaleEndedResultAction: vi.fn(),
  adminPublishSaleResultAction: vi.fn(),
  adminSaleAnnouncePreviewAction: vi.fn(),
  adminUnpublishSaleResultAction: vi.fn(),
}));
vi.mock("@/lib/actions/admin-sales", () => ({ adminSoftDeleteSaleResultAction: vi.fn() }));
vi.mock("@/lib/ui/notify", () => ({
  notify: {
    success: (title: string) => notifySuccess(title),
    error: (title: string) => notifyError(title),
  },
}));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

const LIVE_NOTE = "Bidding is open on ATG. Close the ATG auction first.";

function row(patch: Partial<SalesStaffRow> = {}): SalesStaffRow {
  return {
    id: "sale_1",
    title: "Modern & Contemporary Prints",
    coverImageUrl: null,
    statusCode: "draft",
    status: { label: "Live", tone: "live", live: true },
    delivery: "Online",
    saleroom: false,
    lotCount: 0,
    line: { facts: [], notes: [] },
    when: { phoneLabel: "Ends", phoneAt: "2026-12-13T19:00:00.000Z", endsNote: null },
    startsAt: "2026-12-01T10:00:00.000Z",
    endsAt: "2026-12-13T19:00:00.000Z",
    addedAt: "2026-11-01T09:00:00.000Z",
    href: "/admin/sales/sale_1",
    editHref: "/admin/sales/sale_1/edit",
    publicHref: "/sales/sale_1",
    canDelete: true,
    atg: {
      refusal: LIVE_NOTE,
      openLots: 4,
      closable: false,
      checkable: true,
      publicUrl: "https://auctions.example/modern-prints",
    },
    ...patch,
  };
}

/** The menu a person gets: the row's actions, minus those their role may never take. */
function Menu({
  sale,
  roles,
  canManageSales,
}: { sale: SalesStaffRow; roles: StaffRoles; canManageSales: boolean }) {
  const access: StaffAccess = bidStaffAccess("staff", roles);
  const lifecycle = useSaleActions({ canManageSales });
  const atg = useSaleAtgActions();
  const actions = saleRowActions({
    row: sale,
    canManageSales,
    atgActions: sale.atg ? atg.actionsFor({ id: sale.id, title: sale.title, atg: sale.atg }) : [],
    lifecycleActions: lifecycle.actionsFor(saleActionTarget(sale)),
  }).filter((action) => !action.requires || access.can(action.requires));
  return (
    <>
      <ul>
        {actions.map((action) => (
          <li key={action.id} data-separator={action.separatorBefore ? "before" : undefined}>
            <button
              type="button"
              disabled={Boolean(action.disabledNote)}
              data-note={action.disabledNote}
              onClick={() => action.onSelect?.()}
            >
              {action.label}
            </button>
          </li>
        ))}
      </ul>
      {atg.dialogs}
    </>
  );
}

const labels = () => screen.getAllByRole("button").map((button) => button.textContent);

/** The menu items a separator sits before: the first item of each group after the first. */
const separated = () =>
  screen
    .getAllByRole("listitem")
    .filter((item) => item.getAttribute("data-separator") === "before")
    .map((item) => item.textContent);

describe("a row's menu for a sale ATG owns", () => {
  beforeEach(() => {
    for (const fn of [refresh, atgAction, notifySuccess, notifyError]) fn.mockReset();
  });
  afterEach(cleanup);

  it("gives staff who manage ATG the ATG actions, then the lifecycle ones disabled under one note", () => {
    render(<Menu sale={row()} roles={["sales_manager"]} canManageSales />);
    expect(labels()).toEqual([
      "Open lots",
      "View on lax bid",
      "Open on lax auctions",
      "Open ATG sync",
      "Check ATG now",
      "Edit sale",
      "Publish sale",
      "Cancel sale…",
      "Delete sale…",
    ]);
    for (const name of ["Publish sale", "Cancel sale…", "Delete sale…"]) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
      expect(screen.getByRole("button", { name })).toHaveAttribute("data-note", LIVE_NOTE);
    }
    expect(screen.queryByRole("button", { name: "Continue setup" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open sale page" })).toBeNull();
  });

  it("shows read-only staff only the pages and the public link, and nothing disabled", () => {
    render(<Menu sale={row()} roles={["read_only"]} canManageSales={false} />);
    expect(labels()).toEqual(["Open lots", "View on lax bid", "Open on lax auctions"]);
  });

  it("leaves out the public link until staff have entered it", () => {
    const sale = row();
    render(
      <Menu
        sale={{
          ...sale,
          atg: { ...(sale.atg as NonNullable<SalesStaffRow["atg"]>), publicUrl: null },
        }}
        roles={["read_only"]}
        canManageSales={false}
      />,
    );
    expect(labels()).toEqual(["Open lots", "View on lax bid"]);
  });

  it("offers Close on ATG only when the sale is ready to be closed", () => {
    const closable = row({
      atg: {
        refusal: "Bidding has finished on ATG. Close the ATG auction first.",
        openLots: 3,
        closable: true,
        checkable: true,
        publicUrl: null,
      },
    });
    render(<Menu sale={closable} roles={["sales_manager"]} canManageSales />);
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeInTheDocument();
  });

  it("offers no check where the sync is off", () => {
    const sale = row();
    render(
      <Menu
        sale={{
          ...sale,
          atg: { ...(sale.atg as NonNullable<SalesStaffRow["atg"]>), checkable: false },
        }}
        roles={["sales_manager"]}
        canManageSales
      />,
    );
    expect(screen.queryByRole("button", { name: "Check ATG now" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open ATG sync" })).toBeInTheDocument();
  });

  it("asks ATG to look again, and says it will take a minute or two", async () => {
    atgAction.mockResolvedValue({ ok: true, data: { jobId: "job-1" } });
    render(<Menu sale={row()} roles={["sales_manager"]} canManageSales />);
    fireEvent.click(screen.getByRole("button", { name: "Check ATG now" }));
    await waitFor(() => expect(atgAction).toHaveBeenCalledWith("sale_1", "poll"));
    await waitFor(() =>
      expect(notifySuccess).toHaveBeenCalledWith(
        "Checking ATG. The state updates in a minute or two.",
      ),
    );
  });

  it("tells staff why a check was refused instead of failing quietly", async () => {
    atgAction.mockResolvedValue({
      ok: false,
      error: "ATG was checked a moment ago. Try again in half a minute.",
    });
    render(<Menu sale={row()} roles={["sales_manager"]} canManageSales />);
    fireEvent.click(screen.getByRole("button", { name: "Check ATG now" }));
    await waitFor(() =>
      expect(notifyError).toHaveBeenCalledWith(
        "ATG was checked a moment ago. Try again in half a minute.",
      ),
    );
  });

  it("closes through the existing close action, after a confirm", async () => {
    atgAction.mockResolvedValue({ ok: true, data: { jobId: "job-2" } });
    const closable = row({
      atg: {
        refusal: LIVE_NOTE,
        openLots: 3,
        closable: true,
        checkable: true,
        publicUrl: null,
      },
    });
    render(<Menu sale={closable} roles={["sales_manager"]} canManageSales />);
    fireEvent.click(screen.getByRole("button", { name: "Close on ATG" }));
    expect(atgAction).not.toHaveBeenCalled();
    // The confirm says how many lots are still open, as the ATG tab's does.
    expect(await screen.findByText(/3 lots are still open on ATG/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Close auction" }));
    await waitFor(() => expect(atgAction).toHaveBeenCalledWith("sale_1", "close"));
  });

  it("keeps the menu of every other sale as it was", () => {
    const { atg: _owned, ...plain } = row();
    render(<Menu sale={plain} roles={["sales_manager"]} canManageSales />);
    expect(labels()).toEqual([
      "Open lots",
      "View on lax bid",
      "Edit sale",
      "Continue setup",
      "Publish sale",
      "Cancel sale…",
      "Delete sale…",
    ]);
  });

  it("does not repeat the row's own link to the sale's page", () => {
    const { atg: _owned, ...plain } = row();
    render(<Menu sale={plain} roles={["sales_manager"]} canManageSales />);
    expect(screen.queryByRole("button", { name: "Open sale page" })).toBeNull();
  });

  it("groups where to go, the work on the sale and its lifecycle, a separator between", () => {
    const { atg: _owned, ...plain } = row();
    render(<Menu sale={plain} roles={["sales_manager"]} canManageSales />);
    expect(separated()).toEqual(["Edit sale", "Publish sale"]);
  });

  it("groups a sale ATG owns the same way, with the ATG links among where to go", () => {
    render(<Menu sale={row()} roles={["sales_manager"]} canManageSales />);
    expect(separated()).toEqual(["Edit sale", "Publish sale"]);
  });

  it("puts no separator where a group is empty", () => {
    const { atg: _owned, ...plain } = row({ editHref: null, statusCode: "active" });
    render(<Menu sale={plain} roles={["sales_manager"]} canManageSales />);
    expect(labels()[0]).toBe("Open lots");
    expect(separated()).toHaveLength(1);
    expect(separated()[0]).not.toBe("Open lots");
  });
});
