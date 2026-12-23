import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type SaleActionTarget, countLotsNotOffered, useSaleActions } from "./use-sale-actions";

const refresh = vi.fn();
const cancelAction = vi.fn();
const deleteAction = vi.fn();
const publishAction = vi.fn();
const previewAction = vi.fn();
const notifySuccess = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations", () => ({
  adminCancelSaleResultAction: (...args: unknown[]) => cancelAction(...args),
  adminMarkSaleEndedResultAction: vi.fn(),
  adminPublishSaleResultAction: (...args: unknown[]) => publishAction(...args),
  adminSaleAnnouncePreviewAction: (...args: unknown[]) => previewAction(...args),
  adminUnpublishSaleResultAction: vi.fn(),
}));
vi.mock("@/lib/actions/admin-sales", () => ({
  adminSoftDeleteSaleResultAction: (...args: unknown[]) => deleteAction(...args),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: (title: string) => notifySuccess(title), error: vi.fn() },
}));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: vi.fn(),
  recentReauthAttempt: () => false,
}));

const sale: SaleActionTarget = {
  id: "sale_1",
  title: "Autumn Contemporary",
  status: "active",
  saleroom: false,
  canDelete: false,
  atgRefusal: null,
};

function Harness({
  target,
  canManageSales = true,
}: { target: SaleActionTarget; canManageSales?: boolean }) {
  const actions = useSaleActions({ canManageSales });
  return (
    <>
      {actions.actionsFor(target).map((action) => (
        <button
          key={action.id}
          type="button"
          disabled={Boolean(action.disabledReason || action.disabledNote)}
          onClick={() => action.onSelect?.()}
        >
          {action.label}
        </button>
      ))}
      {actions.dialogs}
    </>
  );
}

describe("useSaleActions", () => {
  beforeEach(() => {
    for (const fn of [
      refresh,
      cancelAction,
      deleteAction,
      notifySuccess,
      publishAction,
      previewAction,
    ])
      fn.mockReset();
  });

  it("offers nothing to a role that cannot manage sales", () => {
    render(<Harness target={sale} canManageSales={false} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("cancels a live sale only with a reason, and keeps the sale as the way out", async () => {
    cancelAction.mockResolvedValue({ ok: true });
    render(<Harness target={sale} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel sale…" }));
    expect(screen.getByRole("button", { name: "Keep sale" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Reason for cancelling"), {
      target: { value: "Venue flooded" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel sale" }));
    await waitFor(() => expect(cancelAction).toHaveBeenCalledWith("sale_1", "Venue flooded"));
    await waitFor(() =>
      expect(notifySuccess).toHaveBeenCalledWith("Autumn Contemporary cancelled"),
    );
  });

  describe("a sale ATG owns", () => {
    const refusal = "Bidding is open on ATG. Close the ATG auction first.";
    const owned: SaleActionTarget = { ...sale, status: "draft", atgRefusal: refusal };

    it("keeps publish, cancel and delete disabled", () => {
      render(<Harness target={{ ...owned, canDelete: true }} />);
      expect(screen.getByRole("button", { name: "Publish sale" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Cancel sale…" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Delete sale…" })).toBeDisabled();
    });

    it("gives all three the one reason, for the staff who manage ATG only", () => {
      function Probe() {
        const { actionsFor } = useSaleActions({ canManageSales: true });
        return <pre>{JSON.stringify(actionsFor(owned))}</pre>;
      }
      const { container } = render(<Probe />);
      const actions = JSON.parse(container.querySelector("pre")?.textContent ?? "[]") as Array<{
        id: string;
        disabledNote?: string;
        disabledReason?: string;
        requires?: string;
      }>;
      expect(actions.map((a) => a.id)).toEqual(["publish", "cancel", "delete"]);
      for (const action of actions) {
        expect(action.disabledNote).toBe(refusal);
        expect(action.requires).toBe("auction.manage");
        expect(action.disabledReason).toBeUndefined();
      }
    });

    it("offers a read-only role none of them", () => {
      render(<Harness target={owned} canManageSales={false} />);
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });

  it("offers ending only for saleroom sales", () => {
    const { rerender } = render(<Harness target={sale} />);
    expect(screen.queryByRole("button", { name: "End onsite sale…" })).not.toBeInTheDocument();
    rerender(<Harness target={{ ...sale, saleroom: true }} />);
    expect(screen.getByRole("button", { name: "End onsite sale…" })).toBeInTheDocument();
  });

  describe("ending a sale", () => {
    const room: SaleActionTarget = { ...sale, saleroom: true };

    function openEndDialog(target: SaleActionTarget) {
      render(<Harness target={target} />);
      fireEvent.click(screen.getByRole("button", { name: "End onsite sale…" }));
    }

    it("says what becomes of the lots not offered yet", () => {
      openEndDialog({ ...room, lotsNotOffered: 12 });
      expect(
        screen.getByText(/12 lots have not been offered yet\. They will close unsold\./),
      ).toBeInTheDocument();
    });

    it("words a single lot in the singular", () => {
      openEndDialog({ ...room, lotsNotOffered: 1 });
      expect(
        screen.getByText(/1 lot has not been offered yet\. It will close unsold\./),
      ).toBeInTheDocument();
    });

    it("names the lot on the block and says it closes unsold too", () => {
      openEndDialog({ ...room, lotsNotOffered: 2, lotOnBlock: { number: 7 } });
      expect(screen.getByText(/2 lots have not been offered yet\./)).toBeInTheDocument();
      expect(
        screen.getByText(/Lot 7 is on the block and will also close unsold\./),
      ).toBeInTheDocument();
    });

    it("leaves the on-block line out when nothing is on the block", () => {
      openEndDialog({ ...room, lotsNotOffered: 2, lotOnBlock: null });
      expect(screen.queryByText(/is on the block/)).not.toBeInTheDocument();
    });

    it("leaves the line out when no lot is waiting or the count is not known", () => {
      openEndDialog({ ...room, lotsNotOffered: 0 });
      expect(screen.queryByText(/not been offered yet/)).not.toBeInTheDocument();
      expect(
        screen.getByText(/The saleroom closes and every lot still open ends now/),
      ).toBeInTheDocument();
    });
  });

  describe("publishing", () => {
    const draft: SaleActionTarget = { ...sale, status: "draft" };

    it("shows the Announce box ticked, with how many people it reaches", async () => {
      previewAction.mockResolvedValue({ ok: true, data: { subscribers: 1284 } });
      publishAction.mockResolvedValue({ ok: true });
      render(<Harness target={draft} />);
      fireEvent.click(screen.getByRole("button", { name: "Publish sale" }));
      const box = await screen.findByRole("checkbox", {
        name: /Announce to sale alert subscribers/,
      });
      expect(box).toBeChecked();
      expect(screen.getByText(/1,284 people, in the next 08:00 email/)).toBeInTheDocument();
      fireEvent.click(
        screen.getAllByRole("button", { name: "Publish sale" }).at(-1) as HTMLElement,
      );
      await waitFor(() => expect(publishAction).toHaveBeenCalledWith("sale_1", { announce: true }));
    });

    it("publishes without announcing when the box is unticked", async () => {
      previewAction.mockResolvedValue({ ok: true, data: { subscribers: 1 } });
      publishAction.mockResolvedValue({ ok: true });
      render(<Harness target={draft} />);
      fireEvent.click(screen.getByRole("button", { name: "Publish sale" }));
      fireEvent.click(await screen.findByRole("checkbox", { name: /Announce/ }));
      expect(screen.getByText(/1 person, in the next 08:00 email/)).toBeInTheDocument();
      fireEvent.click(
        screen.getAllByRole("button", { name: "Publish sale" }).at(-1) as HTMLElement,
      );
      await waitFor(() =>
        expect(publishAction).toHaveBeenCalledWith("sale_1", { announce: false }),
      );
    });

    it("shows the reason and refreshes the lot list when the sale's lots changed during publish", async () => {
      previewAction.mockResolvedValue({ ok: true, data: { subscribers: 3 } });
      const message =
        "The sale's lots changed while it was being published. Check the lots and publish again.";
      publishAction.mockResolvedValue({
        ok: false,
        error: message,
        errorCode: "sale_lots_changed",
        status: 409,
      });
      render(<Harness target={draft} />);
      fireEvent.click(screen.getByRole("button", { name: "Publish sale" }));
      await screen.findByRole("checkbox", { name: /Announce/ });
      fireEvent.click(
        screen.getAllByRole("button", { name: "Publish sale" }).at(-1) as HTMLElement,
      );
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(refresh).toHaveBeenCalled();
    });

    it("still offers the box when the count cannot be read", async () => {
      previewAction.mockResolvedValue({ ok: false, error: "down" });
      render(<Harness target={draft} />);
      fireEvent.click(screen.getByRole("button", { name: "Publish sale" }));
      expect(await screen.findByRole("checkbox", { name: /Announce/ })).toBeChecked();
      expect(screen.getByText(/They get it in the next 08:00 email/)).toBeInTheDocument();
    });
  });
});

describe("countLotsNotOffered", () => {
  const lots = [
    { id: "a", status: "scheduled" },
    { id: "b", status: "active" },
    { id: "c", status: "active" },
    { id: "d", status: "ended" },
    { id: "e", status: "draft" },
  ];

  it("counts scheduled lots and lots open for bids mid-room", () => {
    expect(countLotsNotOffered(lots, null)).toBe(3);
  });

  it("leaves out the lot on the block", () => {
    expect(countLotsNotOffered(lots, "b")).toBe(2);
  });
});
