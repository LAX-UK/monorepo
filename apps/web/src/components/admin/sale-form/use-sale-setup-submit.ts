"use client";

import {
  clearWizardDraft,
  wizardDraftCookieKey,
} from "@/components/admin/admin-form-wizard/wizard-draft";
import type { StaleEdit } from "@/components/admin/use-stale-edit";
import {
  adminCreateSaleResultAction,
  adminUpdateSaleResultAction,
} from "@/lib/actions/admin-sales";
import { applyCatalogZodIssueToForm } from "@/lib/admin/catalog-form-zod";
import { adminPublishSaleResultAction } from "@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations";
import {
  findPersistBlockingLotWindowConflicts,
  parseSaleWindowFromForm,
} from "@/lib/admin/sale-lot-window-sync";
import {
  formatSaleSetupActionError,
  humanizeSetupError,
  saleSavedMessage,
  saleSetupHref,
  saveDraftSuccessMessage,
  scheduleLotConflictPersistBlocked,
} from "@/lib/admin/sale-setup";
import type { SaleSetupStepId } from "@/lib/admin/sale-setup";
import {
  type AdminSaleFormValues,
  safeParseCreateSaleFromForm,
  safeParseUpdateSaleFromForm,
} from "@/lib/forms/schemas/admin-sale-form";
import { notify } from "@/lib/ui/notify";
import type { Lot } from "@auction/types";
import { isStaleEditCode } from "@auction/validators";
import { useRouter } from "next/navigation";
import type { RefObject } from "react";
import { useCallback, useRef } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { ZodIssue } from "zod";
import { saleSetupZodIssuePath } from "./use-sale-setup-steps";

type PersistOpts = {
  savedNoticeStep?: SaleSetupStepId;
  /** When set, advance to this step with a single navigation instead of router.refresh(). */
  nextStep?: SaleSetupStepId;
};

/** Publishing went through, or failed with a message for the publish dialog (null: see the form). */
export type SalePublishOutcome = { ok: true } | { ok: false; message: string | null };

type SaveFailure = Parameters<typeof formatSaleSetupActionError>[0];

type UseSaleSetupSubmitArgs = {
  form: UseFormReturn<AdminSaleFormValues>;
  saleId: string | null;
  setSaleId: (id: string | null) => void;
  lots: Lot[];
  /** The zone the sale is saved in; null before the first save. */
  savedTimeZone: string | null;
  wizardDraftEntityId?: string | undefined;
  wizardGoToRef: RefObject<(index: number) => void>;
  setStepNotice: (msg: string | null) => void;
  setShowFirstSaveNudge: (show: boolean) => void;
  /** A save the form's checks stopped: the errors are on their fields and in the summary. */
  onValidationFailure: () => void;
  /**
   * The sale's `updatedAt` as the page loaded it, sent with a save of an existing sale, and where
   * to say so when the API refuses because someone else changed the sale since.
   */
  staleEdit?:
    | {
        expectedUpdatedAt: () => string | undefined;
        markStale: (stale: StaleEdit) => void;
      }
    | undefined;
};

export function useSaleSetupSubmit({
  form,
  saleId,
  setSaleId,
  lots,
  savedTimeZone,
  wizardDraftEntityId,
  wizardGoToRef,
  setStepNotice,
  setShowFirstSaveNudge,
  onValidationFailure,
  staleEdit,
}: UseSaleSetupSubmitArgs) {
  const router = useRouter();
  const createIdempotencyKeyRef = useRef(`sale-create-${crypto.randomUUID()}`);

  // Each message goes under its field, in the words the summary at the top of the form repeats.
  const showValidationErrors = useCallback(
    (issues: readonly ZodIssue[]) => {
      for (const iss of issues) {
        applyCatalogZodIssueToForm(
          form,
          [...iss.path],
          humanizeSetupError({ message: iss.message }),
          saleSetupZodIssuePath,
        );
      }
      onValidationFailure();
    },
    [form, onValidationFailure],
  );

  // A failed save stays on the form, in the notice above it, until the next attempt.
  const showSaveFailure = useCallback(
    (failure: SaveFailure) => {
      form.setError("root", { type: "server", message: formatSaleSetupActionError(failure) });
    },
    [form],
  );

  const persistSale = useCallback(
    async (opts?: PersistOpts): Promise<string | null> => {
      form.clearErrors("root");
      const values = form.getValues();
      if (!saleId) {
        const api = safeParseCreateSaleFromForm(values);
        if (!api.success) {
          showValidationErrors(api.error.issues);
          return null;
        }
        const r = await adminCreateSaleResultAction(api.data, createIdempotencyKeyRef.current);
        if (!r.ok) {
          showSaveFailure(r);
          return null;
        }
        clearWizardDraft(wizardDraftCookieKey("admin_sale_new", wizardDraftEntityId ?? "new"));
        if (!r.data?.id) return null;
        const newId = r.data.id;
        setSaleId(newId);
        setShowFirstSaveNudge(true);
        const nextStep = opts?.savedNoticeStep ?? "documents";
        router.replace(saleSetupHref(newId, nextStep));
        setStepNotice(saleSavedMessage(nextStep));
        return newId;
      }

      const api = safeParseUpdateSaleFromForm(values);
      if (!api.success) {
        showValidationErrors(api.error.issues);
        return null;
      }
      const pendingWindow = parseSaleWindowFromForm(values);
      if (pendingWindow && lots.length > 0) {
        const conflicts = findPersistBlockingLotWindowConflicts(
          lots,
          pendingWindow,
          savedTimeZone ?? pendingWindow.timeZone,
        );
        if (conflicts.length > 0) {
          const titles = conflicts.map((c) => c.lot.title.trim() || "Untitled lot");
          setStepNotice(scheduleLotConflictPersistBlocked(titles));
          wizardGoToRef.current(1);
          return null;
        }
      }
      const token = staleEdit?.expectedUpdatedAt();
      const r = await adminUpdateSaleResultAction(
        saleId,
        token ? { ...api.data, expectedUpdatedAt: token } : api.data,
      );
      if (!r.ok && isStaleEditCode(r.errorCode) && staleEdit) {
        const at = r.meta?.currentUpdatedAt;
        staleEdit.markStale({ currentUpdatedAt: typeof at === "string" ? at : undefined });
        return null;
      }
      if (!r.ok) {
        showSaveFailure(r);
        return null;
      }
      setStepNotice(saleSavedMessage(opts?.savedNoticeStep ?? "lots"));
      if (opts?.nextStep) {
        router.replace(saleSetupHref(saleId, opts.nextStep));
      } else {
        router.refresh();
      }
      return saleId;
    },
    [
      form,
      lots,
      router,
      saleId,
      savedTimeZone,
      setSaleId,
      setShowFirstSaveNudge,
      setStepNotice,
      showSaveFailure,
      showValidationErrors,
      staleEdit,
      wizardDraftEntityId,
      wizardGoToRef,
    ],
  );

  const handlePublish = useCallback(
    async (currentSaleId: string): Promise<SalePublishOutcome> => {
      if (form.formState.isDirty) {
        const id = await persistSale({ savedNoticeStep: "review" });
        // The save's errors are on the form, so the dialog closes to show them.
        if (!id) return { ok: false, message: null };
      }
      const r = await adminPublishSaleResultAction(currentSaleId);
      if (!r.ok) {
        // Kept in the publish dialog, which stays open so the person can fix it or cancel.
        return { ok: false, message: formatSaleSetupActionError(r) };
      }
      notify.success("Sale published");
      router.push(`/admin/sales/${currentSaleId}`);
      return { ok: true };
    },
    [form.formState.isDirty, persistSale, router],
  );

  return { persistSale, handlePublish, saveDraftSuccessMessage };
}

export type UseSaleSetupSubmitReturn = ReturnType<typeof useSaleSetupSubmit>;
