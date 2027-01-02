"use client";

import {
  clearStepUpReauth,
  recentStepUpReauth,
  startStepUpReauth,
} from "@/components/step-up-reauth.client";
import { useListNavigation } from "@/components/use-list-navigation.client";
import {
  bookTodayAccountingDocument,
  releaseAccountingDocument,
  tryAgainAccountingDocument,
} from "@/server/application/admin-accounting-actions.server";
import type { AdminMutationResult } from "@/server/application/admin-mutation-result";
import { accountingHref } from "@/server/domain/accounting.vm";
import { legalEntityFor } from "@auction/branding";
import { STAFF_STEP_UP_REQUIRED } from "@auction/identity-contracts/staff-step-up";
import { toast, useStaffStepUp } from "@auction/staff-ui";
import {
  type AccountingActionResult,
  AccountingQueueList,
  type AccountingQueueListProps,
} from "@auction/staff-ui/finance";
import { usePathname, useRouter } from "next/navigation";

type Props = Omit<AccountingQueueListProps, "ports" | "listKey" | "companyName">;

/** The shared list's answer shape from a server action's: a stale sign-in keeps its code. */
export function toAccountingActionResult<T>(
  result: AdminMutationResult<T>,
): AccountingActionResult<T> {
  if (result.ok) return { ok: true, data: result.data };
  if (result.kind === "step_up_required") {
    return {
      ok: false,
      error: STAFF_STEP_UP_REQUIRED,
      errorCode: STAFF_STEP_UP_REQUIRED,
      status: 403,
    };
  }
  if (result.kind === "unauthorized" || result.kind === "csrf") {
    return { ok: false, error: "Your session has ended. Sign in again to continue.", status: 401 };
  }
  if (result.kind === "forbidden") {
    return { ok: false, error: "You do not have permission to do this.", status: 403 };
  }
  return {
    ok: false,
    error: "message" in result ? result.message : "The action did not go through.",
    ...(result.kind === "conflict" && result.code ? { errorCode: result.code } : {}),
  };
}

const notifier = {
  success: (message: string) => {
    toast.success(message);
  },
  error: (message: string) => {
    toast.error(message);
  },
};

/** LAX Admin's Finance › Accounting: the shared queue screen on LAX Admin's actions and sign-in. */
export function AccountingQueueScreen(props: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const navigation = useListNavigation();
  const stepUp = useStaffStepUp({
    onReauthenticate: () => startStepUpReauth(pathname),
    alreadyReauthenticated: recentStepUpReauth,
  });
  const run =
    <I, T>(action: (input: I) => Promise<AdminMutationResult<T>>) =>
    async (input: I) => {
      const result = toAccountingActionResult(await action(input));
      if (result.ok) clearStepUpReauth();
      return result;
    };
  return (
    <AccountingQueueList
      {...props}
      listKey="lax-admin.accounting"
      companyName={legalEntityFor("shop").name}
      ports={{
        href: accountingHref,
        navigation,
        actions: {
          tryAgain: run(tryAgainAccountingDocument),
          release: run(releaseAccountingDocument),
          bookToday: run(bookTodayAccountingDocument),
        },
        stepUp,
        notify: notifier,
        refresh: router.refresh,
      }}
    />
  );
}
