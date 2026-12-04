import { adminUpdateLotResultAction } from "@/lib/actions/admin";
import type { AdminLotFormValues } from "@/lib/forms/schemas/admin-lot-form";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { submitLotForm } from "./use-lot-form-submit";

const success = vi.fn();

vi.mock("@/lib/ui/notify", () => ({
  notify: { success: (...a: unknown[]) => success(...a), warning: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/actions/admin", () => ({
  adminCreateLotResultAction: vi.fn(),
  adminUpdateLotResultAction: vi.fn(async () => ({ ok: true, data: {} })),
  adminUpdateLotMarketingDetailsResultAction: vi.fn(async () => ({ ok: true, data: {} })),
}));
vi.mock("@/lib/forms/schemas/admin-lot-form", async (original) => ({
  ...(await original<typeof import("@/lib/forms/schemas/admin-lot-form")>()),
  safeParseUpdateLotFromForm: () => ({ success: true, data: {} }),
  formValuesToImageAltsPatch: () => ({}),
}));

function args() {
  return {
    mode: "edit" as const,
    lotId: "lot-1",
    form: { setError: vi.fn(), clearErrors: vi.fn() },
    formSchema: {},
    lotStepFields: [],
    editTabFields: {},
    wizardGoTo: vi.fn(),
    tabGoTo: vi.fn(),
    createIdempotencyKey: "k",
    clearDraft: vi.fn(),
    onValidationBanner: vi.fn(),
    router: { push: vi.fn(), refresh: vi.fn() },
  } as unknown as Parameters<typeof submitLotForm>[1];
}

describe("lot save toast (STF-66)", () => {
  beforeEach(() => success.mockClear());

  it("names the lot that was saved", async () => {
    await submitLotForm({ title: "  Blue study " } as AdminLotFormValues, args());
    expect(success).toHaveBeenCalledWith("Blue study saved");
  });

  it("falls back to “Lot saved” when the title is blank, never a bare “Saved”", async () => {
    await submitLotForm({ title: "   " } as AdminLotFormValues, args());
    expect(success).toHaveBeenCalledWith("Lot saved");
  });
});

describe("lot save refused because the lot went live", () => {
  it("shows the reason on the form and keeps the draft and the page as they are", async () => {
    const message = "This lot is live — only images can be changed. Reload to see the current lot.";
    vi.mocked(adminUpdateLotResultAction).mockResolvedValueOnce({
      ok: false,
      error: message,
      status: 409,
    } as never);
    const input = args();

    await submitLotForm({ title: "Blue study" } as AdminLotFormValues, input);

    expect(input.form.setError).toHaveBeenCalledWith("root", { type: "server", message });
    expect(input.clearDraft).not.toHaveBeenCalled();
    expect(input.router.push).not.toHaveBeenCalled();
  });
});
