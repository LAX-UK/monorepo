"use client";

import { useAdminAction } from "@/components/use-admin-action.client";
import {
  deleteHelpArticle,
  deleteHelpCategory,
  reorderHelpArticles,
  reorderHelpCategories,
  setHelpArticlePublication,
  setHelpCategoryPublication,
} from "@/server/application/admin-help-actions.server";
import { movedOrder } from "@/server/domain/help-list.vm";
import { ConfirmActionDialog } from "@auction/staff-ui";

export type HelpSubject = {
  kind: "question" | "category";
  id: string;
  title: string;
};

const noun = (kind: HelpSubject["kind"]) => (kind === "question" ? "question" : "category");

function publicationCopy(subject: HelpSubject, publish: boolean): string {
  if (subject.kind === "question") {
    return publish
      ? "The question and its answer appear in the Help centre on lax.art straight away, while its category is published."
      : "The question stops showing in the Help centre on lax.art. You can publish it again later.";
  }
  return publish
    ? "The category and its published questions appear in the Help centre on lax.art straight away."
    : "The category and all of its questions stop showing in the Help centre on lax.art. You can publish it again later.";
}

/** Publish or unpublish a question or a category, saying what changes on lax.art. */
export function HelpPublicationDialog({
  subject,
  publish,
  onClose,
}: {
  subject: HelpSubject;
  publish: boolean;
  onClose: () => void;
}) {
  const action = useAdminAction();
  const label = noun(subject.kind);
  return (
    <>
      <ConfirmActionDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={`${publish ? "Publish" : "Unpublish"} “${subject.title}”?`}
        description={publicationCopy(subject, publish)}
        confirmLabel={`${publish ? "Publish" : "Unpublish"} ${label}`}
        loading={action.pending}
        onConfirm={async () => {
          const ok = await action.run(
            () =>
              subject.kind === "question"
                ? setHelpArticlePublication({
                    id: subject.id,
                    published: publish,
                    idempotencyKey: action.idempotencyKey,
                  })
                : setHelpCategoryPublication({
                    id: subject.id,
                    published: publish,
                    idempotencyKey: action.idempotencyKey,
                  }),
            publish ? `Published “${subject.title}” on lax.art` : `Unpublished “${subject.title}”`,
            `${publish ? "publish" : "unpublish"} this ${label}`,
          );
          if (ok) onClose();
        }}
      >
        {action.error}
      </ConfirmActionDialog>
      {action.stepUpDialog}
    </>
  );
}

/** Delete a question, or an empty category. Neither can be restored. */
export function HelpDeleteDialog({
  subject,
  onClose,
  onDeleted,
}: {
  subject: HelpSubject;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const action = useAdminAction();
  const label = noun(subject.kind);
  return (
    <>
      <ConfirmActionDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={`Delete “${subject.title}”?`}
        description={
          subject.kind === "question"
            ? "The question and its answer are removed from lax.art and cannot be restored. Unpublish it instead if you may want it back."
            : "The category is removed and cannot be restored. It has no questions, so nothing else changes on lax.art."
        }
        confirmLabel={`Delete ${label}`}
        tone="danger"
        loading={action.pending}
        onConfirm={async () => {
          const ok = await action.run(
            () =>
              subject.kind === "question"
                ? deleteHelpArticle({ id: subject.id, idempotencyKey: action.idempotencyKey })
                : deleteHelpCategory({ id: subject.id, idempotencyKey: action.idempotencyKey }),
            `Deleted “${subject.title}”`,
            `delete this ${label}`,
          );
          if (ok) {
            onDeleted?.();
            onClose();
          }
        }}
      >
        {action.error}
      </ConfirmActionDialog>
      {action.stepUpDialog}
    </>
  );
}

/**
 * Moves one row a place up or down in the order lax.art shows. The whole new order is sent. A
 * move has no dialog to hold a refusal, so `error` is a danger notice for the list's `notice`
 * slot, kept until the next move; one that needs a recent sign-in opens "Confirm it's you".
 */
export function useHelpReorder(input: {
  ids: readonly string[];
  /** The category whose questions are being ordered; omit to order the categories. */
  categoryId?: string | null;
}) {
  const action = useAdminAction();
  const move = async (id: string, direction: "up" | "down") => {
    const order = movedOrder(input.ids, id, direction);
    if (!order || action.pending) return;
    const categoryId = input.categoryId;
    // Each move is its own request: a refused move followed by a different one must not share a key.
    const idempotencyKey = crypto.randomUUID();
    await action.run(
      () =>
        categoryId
          ? reorderHelpArticles({ categoryId, ids: order, idempotencyKey })
          : reorderHelpCategories({ ids: order, idempotencyKey }),
      `${categoryId ? "Question" : "Category"} moved ${direction}`,
      categoryId ? "reorder these questions" : "reorder the categories",
    );
  };
  return {
    move,
    pending: action.pending,
    error: action.error,
    stepUpDialog: action.stepUpDialog,
  };
}
