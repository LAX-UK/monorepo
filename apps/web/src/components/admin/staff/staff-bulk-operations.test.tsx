import type { BulkOperation } from "@/lib/admin/bulk-ops/types";
import { notify } from "@/lib/ui/notify";
import { StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StaffBulkOperations } from "./staff-bulk-operations";

const refresh = vi.fn();
const { reportRouteError } = vi.hoisted(() => ({ reportRouteError: vi.fn() }));
vi.mock("@/lib/observability/use-report-route-error", () => ({ reportRouteError }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("@/lib/ui/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), action: vi.fn() },
}));

const run = vi.fn();
const noun = { one: "sale", other: "sales" };

function renderOps(operation: BulkOperation) {
  return render(
    <StaffBulkOperations
      operations={[operation]}
      selectedIds={["s1", "s2"]}
      onClear={vi.fn()}
      noun={noun}
    />,
  );
}

describe("StaffBulkOperations", () => {
  beforeEach(() => {
    run.mockReset();
    run.mockResolvedValue({ ok: true });
  });

  it("asks to confirm it's them for a stale sign-in instead of reporting a failed bulk action", async () => {
    const stale = { ok: false, error: "Recent sign-in required", errorCode: "step_up_required" };
    run.mockResolvedValue(stale);
    renderOps({ id: "publish", label: "Publish", confirm: "Publish all?", run });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Publish" }).at(-1) as HTMLElement);
    const dialog = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(dialog).toHaveTextContent("To publish 2 sales, sign in again.");
    // The confirm stays open underneath, so Cancel returns to it.
    expect(screen.getByText("Publish all?")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says it could not confirm the result, refreshes, and returns focus, when the request throws", async () => {
    run.mockRejectedValue(new Error("network"));
    renderOps({ id: "publish", label: "Publish", confirm: "Publish all?", run });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Publish" }).at(-1) as HTMLElement);
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        "We could not confirm the result. Refresh and check before trying again.",
      ),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(reportRouteError).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Publish" })),
    );
  });

  it("asks for the reason through the kit confirm and sends it", async () => {
    renderOps({
      id: "cancel",
      label: "Cancel",
      destructive: true,
      reasonPrompt: {
        title: "Cancel the selected sales?",
        description: "Bidding stops.",
        fieldLabel: "Reason for cancelling",
        placeholder: "",
        actionLabel: "Cancel sales",
        minLength: 3,
      },
      run,
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel sales" }));
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByText("Enter a reason of at least 3 characters.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Reason for cancelling"), {
      target: { value: "Venue closed" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel sales" }));
    await waitFor(() => expect(run).toHaveBeenCalledWith(["s1", "s2"], { reason: "Venue closed" }));
  });

  it("keeps a destructive operation locked until its phrase is typed", async () => {
    renderOps({
      id: "delete",
      label: "Delete drafts",
      destructive: true,
      typedConfirm: {
        title: "Delete selected draft sales?",
        description: "Removed from the catalogue.",
        actionLabel: "Delete sales",
        confirmationPhrase: (count) => `DELETE ${count} DRAFT SALES`,
      },
      run,
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete drafts" }));
    const confirm = screen.getByRole("button", { name: "Delete sales" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: /to confirm/ }), {
      target: { value: "DELETE 2 DRAFT SALES" },
    });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith(["s1", "s2"], {
        confirmationPhrase: "DELETE 2 DRAFT SALES",
      }),
    );
  });

  it("names the count in a plain confirmation", () => {
    renderOps({ id: "publish", label: "Publish", confirm: "Publish all?", run });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(screen.getByRole("heading", { name: "Publish 2 sales?" })).toBeInTheDocument();
  });

  describe("an operation that covers only some of the selection", () => {
    const reach = {
      run: ["s1", "s2"],
      skipped: [{ name: "Modern & Contemporary Prints", reason: "runs on ATG" }],
    };
    const threeSelected = (operation: BulkOperation) =>
      render(
        <StaffTooltipProvider>
          <StaffBulkOperations
            operations={[operation]}
            selectedIds={["s1", "s2", "s3"]}
            onClear={vi.fn()}
            noun={noun}
          />
        </StaffTooltipProvider>,
      );

    it("says how many it reaches on the button, and names what it skips in the confirm", () => {
      threeSelected({
        id: "publish",
        label: "Publish",
        confirm: "Publish all?",
        reachConfirm: (n, k) => `Publish the ${n} draft sales? ${k} is skipped:`,
        reach: () => reach,
        run,
      });
      fireEvent.click(screen.getByRole("button", { name: "Publish 2 of 3" }));
      expect(screen.getByRole("heading", { name: "Publish 2 sales?" })).toBeInTheDocument();
      expect(screen.getByText("Publish the 2 draft sales? 1 is skipped:")).toBeInTheDocument();
      expect(screen.getByText("Skipped (1)")).toBeInTheDocument();
      expect(screen.getByText("Modern & Contemporary Prints runs on ATG")).toBeInTheDocument();
    });

    it("runs on the covered rows only", async () => {
      threeSelected({
        id: "publish",
        label: "Publish",
        confirm: "Publish all?",
        reach: () => reach,
        run,
      });
      fireEvent.click(screen.getByRole("button", { name: "Publish 2 of 3" }));
      fireEvent.click(screen.getAllByRole("button", { name: "Publish" }).at(-1) as HTMLElement);
      await waitFor(() => expect(run).toHaveBeenCalledWith(["s1", "s2"], undefined));
    });

    it("uses the short label for the reach when the operation has one", () => {
      threeSelected({
        id: "delete",
        label: "Delete drafts",
        reachLabel: "Delete",
        reach: () => reach,
        run,
      });
      expect(screen.getByRole("button", { name: "Delete 2 of 3" })).toBeInTheDocument();
    });

    it("keeps the plain label when it covers everything", () => {
      threeSelected({
        id: "publish",
        label: "Publish",
        confirm: "Publish all?",
        reach: (ids) => ({ run: [...ids], skipped: [] }),
        run,
      });
      expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
    });

    it("is disabled, with the reason, when it covers none", () => {
      threeSelected({
        id: "publish",
        label: "Publish",
        reach: () => ({
          run: [],
          skipped: [
            { name: "Modern & Contemporary Prints", reason: "runs on ATG" },
            { name: "Spring Silver", reason: "is not a draft" },
          ],
        }),
        run,
      });
      const button = screen.getByRole("button", { name: "Publish" });
      expect(button).toHaveAttribute("aria-disabled", "true");
      // A disabled kit button still takes a click: it must open no confirm and run nothing.
      fireEvent.click(button);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(run).not.toHaveBeenCalled();
    });
  });
});
