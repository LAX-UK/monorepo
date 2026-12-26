import { useSaleSetupSubmit } from "@/components/admin/sale-form/use-sale-setup-submit";
import { emptyAdminSaleFormValues } from "@/lib/forms/schemas/admin-sale-defaults";
import type { AdminSaleFormValues } from "@/lib/forms/schemas/admin-sale-form";
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { useForm } from "react-hook-form";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createAction = vi.fn();
const updateAction = vi.fn();
const publishAction = vi.fn();
const notifyError = vi.fn();
const notifySuccess = vi.fn();

vi.mock("@/lib/actions/admin-sales", () => ({
  adminCreateSaleResultAction: (...args: unknown[]) => createAction(...args),
  adminUpdateSaleResultAction: (...args: unknown[]) => updateAction(...args),
}));
vi.mock("@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations", () => ({
  adminPublishSaleResultAction: (...args: unknown[]) => publishAction(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: {
    success: (...args: unknown[]) => notifySuccess(...args),
    error: (...args: unknown[]) => notifyError(...args),
  },
}));

const stale = { expectedUpdatedAt: () => "2026-12-01T10:00:00.000Z", markStale: vi.fn() };

function useSubmitHarness({
  saleId,
  values,
  onValidationFailure,
  withToken = false,
}: {
  saleId: string | null;
  values: AdminSaleFormValues;
  onValidationFailure: () => void;
  withToken?: boolean;
}) {
  const form = useForm<AdminSaleFormValues>({ defaultValues: values });
  const wizardGoToRef = useRef<(index: number) => void>(() => {});
  const submit = useSaleSetupSubmit({
    form,
    saleId,
    setSaleId: vi.fn(),
    lots: [],
    savedTimeZone: null,
    wizardGoToRef,
    setStepNotice: vi.fn(),
    setShowFirstSaveNudge: vi.fn(),
    onValidationFailure,
    ...(withToken ? { staleEdit: stale } : {}),
  });
  // Read during render, as the form does, so the hook sees each change to the errors.
  const errors = form.formState.errors;
  return { form, submit, errors };
}

function renderSubmit(
  saleId: string | null,
  overrides: Partial<AdminSaleFormValues> = {},
  withToken = false,
) {
  const onValidationFailure = vi.fn();
  const values = { ...emptyAdminSaleFormValues(), ...overrides };
  const hook = renderHook(() =>
    useSubmitHarness({ saleId, values, onValidationFailure, withToken }),
  );
  return { ...hook, onValidationFailure };
}

describe("useSaleSetupSubmit", () => {
  beforeEach(() => {
    for (const fn of [createAction, updateAction, publishAction, notifyError, notifySuccess]) {
      fn.mockReset();
    }
  });

  it("puts a new sale's validation errors on their fields, with no toast", async () => {
    const { result, onValidationFailure } = renderSubmit(null);

    await act(async () => {
      expect(await result.current.submit.persistSale()).toBeNull();
    });

    expect(createAction).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
    expect(onValidationFailure).toHaveBeenCalledTimes(1);
    // The summary reads these messages from the form's own field errors.
    expect(result.current.errors.title?.message).toBeTruthy();
    expect(result.current.errors.root).toBeUndefined();
  });

  it("puts an edited sale's validation errors on their fields, with no toast", async () => {
    const { result, onValidationFailure } = renderSubmit("sale-1", {
      title: "Evening sale",
      startTime: "2030-06-02T10:00",
      endTime: "2030-06-08T18:00",
      previewStartTime: "2030-06-03T10:00",
    });

    await act(async () => {
      expect(await result.current.submit.persistSale()).toBeNull();
    });

    expect(updateAction).not.toHaveBeenCalled();
    expect(notifyError).not.toHaveBeenCalled();
    expect(onValidationFailure).toHaveBeenCalledTimes(1);
    // In staff words, the same message the summary lists.
    expect(result.current.errors.previewStartTime?.message).toBe(
      "Preview must start before the sale opens.",
    );
  });

  it("keeps a refused save in the form's own notice, with no toast", async () => {
    updateAction.mockResolvedValue({ ok: false, error: "The sale is locked.", status: 409 });
    const { result } = renderSubmit("sale-1", {
      title: "Evening sale",
      startTime: "2030-06-02T10:00",
      endTime: "2030-06-08T18:00",
    });

    await act(async () => {
      expect(await result.current.submit.persistSale()).toBeNull();
    });

    expect(notifyError).not.toHaveBeenCalled();
    expect(result.current.errors.root?.message).toContain("The sale is locked.");
  });

  describe("saving over a change someone else made", () => {
    const valid = {
      title: "Evening sale",
      startTime: "2030-06-02T10:00",
      endTime: "2030-06-08T18:00",
    };

    it("sends the loaded version with the save of an existing sale", async () => {
      updateAction.mockResolvedValue({ ok: true });
      const { result } = renderSubmit("sale-1", valid, true);

      await act(async () => {
        await result.current.submit.persistSale();
      });

      expect(updateAction).toHaveBeenCalledWith(
        "sale-1",
        expect.objectContaining({ expectedUpdatedAt: "2026-12-01T10:00:00.000Z" }),
      );
    });

    it("sends no version where the page loaded none", async () => {
      updateAction.mockResolvedValue({ ok: true });
      const { result } = renderSubmit("sale-1", valid);

      await act(async () => {
        await result.current.submit.persistSale();
      });

      expect(updateAction.mock.calls[0]?.[1]).not.toHaveProperty("expectedUpdatedAt");
    });

    it("hands a stale_version refusal to the notice, with when, instead of a failed-save error", async () => {
      updateAction.mockResolvedValue({
        ok: false,
        error: "This sale was updated by someone else.",
        status: 409,
        errorCode: "stale_version",
        meta: { code: "stale_version", currentUpdatedAt: "2026-12-01T10:05:00.000Z" },
      });
      stale.markStale.mockReset();
      const { result } = renderSubmit("sale-1", valid, true);

      await act(async () => {
        expect(await result.current.submit.persistSale()).toBeNull();
      });

      expect(stale.markStale).toHaveBeenCalledWith({
        currentUpdatedAt: "2026-12-01T10:05:00.000Z",
      });
      expect(result.current.errors.root).toBeUndefined();
      expect(notifyError).not.toHaveBeenCalled();
    });
  });

  it("hands a refused publish back to the dialog instead of toasting it", async () => {
    publishAction.mockResolvedValue({ ok: false, error: "Add a venue before going live." });
    const { result } = renderSubmit("sale-1", { title: "Evening sale" });

    let outcome: Awaited<ReturnType<typeof result.current.submit.handlePublish>> | undefined;
    await act(async () => {
      outcome = await result.current.submit.handlePublish("sale-1");
    });

    expect(outcome).toEqual({ ok: false, message: "Add a venue before going live." });
    expect(notifyError).not.toHaveBeenCalled();
  });

  it("toasts only the success", async () => {
    publishAction.mockResolvedValue({ ok: true });
    const { result } = renderSubmit("sale-1", { title: "Evening sale" });

    await act(async () => {
      expect(await result.current.submit.handlePublish("sale-1")).toEqual({ ok: true });
    });

    expect(notifySuccess).toHaveBeenCalledWith("Sale published");
  });
});
