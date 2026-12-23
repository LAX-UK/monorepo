import { StaffTooltipProvider } from "@auction/staff-ui";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DealTermsDialog } from "./deal-terms-dialog";
import { dealRecord } from "./deal.fixture";

const update = vi.fn();
const onDone = vi.fn();

vi.mock("@/lib/actions/admin/admin-private-sales", () => ({ updateDealTermsAction: vi.fn() }));

function renderDialog() {
  return render(
    <StaffTooltipProvider>
      <DealTermsDialog
        open
        onOpenChange={vi.fn()}
        deal={dealRecord()}
        onReload={vi.fn()}
        onDone={onDone}
        update={update as never}
      />
    </StaffTooltipProvider>,
  );
}

async function changeATermAndSave() {
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(
    within(dialog).getByRole("checkbox", { name: /The buyer and seller may know who/ }),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Save terms" }));
  return dialog;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DealTermsDialog: saving", () => {
  it("saves the changed terms and closes", async () => {
    update.mockResolvedValue({ ok: true, data: dealRecord() });
    renderDialog();
    await changeATermAndSave();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith("PS-0012", {
      version: expect.any(Number),
      terms: { partiesDisclosed: true },
    });
  });

  it("asks to confirm it's them when the sign-in is stale, instead of showing a failure", async () => {
    update.mockResolvedValue({
      ok: false,
      error: "Recent sign-in required",
      status: 403,
      errorCode: "step_up_required",
    });
    renderDialog();
    const dialog = await changeATermAndSave();
    const stepUp = await screen.findByRole("dialog", { name: "Confirm it’s you" });
    expect(stepUp).toHaveTextContent("To change these terms, sign in again.");
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
  });
});
