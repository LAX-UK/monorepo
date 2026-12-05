import type { ActionResult } from "@/lib/forms/form-result";

export type BulkTypedConfirmConfig = {
  title: string;
  description: string;
  actionLabel: string;
  confirmationPhrase: (selectedCount: number) => string;
};

export type BulkReasonPromptConfig = {
  title: string;
  description: string;
  fieldLabel: string;
  /** What the reason is used for, under the field label: "Sent to each seller as written." */
  fieldDescription?: string;
  placeholder: string;
  actionLabel: string;
  minLength?: number;
  maxLength?: number;
};

export type BulkOperationRunOptions = {
  confirmationPhrase?: string;
  reason?: string;
};

/** Which of the selected rows an operation will act on, and why it leaves the others out. */
export type BulkReach = {
  /** The ids the operation runs on, in the order they were selected. */
  run: string[];
  /** Each row it skips, by name, with the reason as it reads after the name: "runs on ATG". */
  skipped: Array<{ name: string; reason: string }>;
};

export type BulkOperation = {
  id: string;
  label: string;
  /** The label with its reach ("Delete 2 of 3"), where the full one would not fit the bar. */
  reachLabel?: string;
  confirm?: string;
  typedConfirm?: BulkTypedConfirmConfig;
  reasonPrompt?: BulkReasonPromptConfig;
  destructive?: boolean;
  /**
   * Names the rows the operation leaves out before it runs: the button reads "Publish 2 of 3" and
   * the confirm lists what is skipped. Without it the operation runs on everything selected.
   */
  reachConfirm?: (run: number, skipped: number) => string;
  reach?: (selectedIds: readonly string[]) => BulkReach;
  run: (ids: string[], options?: BulkOperationRunOptions) => Promise<ActionResult<unknown>>;
};
