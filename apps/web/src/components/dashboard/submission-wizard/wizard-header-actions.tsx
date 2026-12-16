"use client";

import {
  SUBMISSION_FINISH_LATER_LABEL,
  SUBMISSION_LEAVE_WITHOUT_SAVING_HINT,
  SUBMISSION_LEAVE_WITHOUT_SAVING_LABEL,
} from "@/lib/marketing/sell-flow-copy";
import { Button } from "@auction/ui/lax/button";
import { Dialog } from "@auction/ui/lax/dialog";
import { MoreVertical } from "lucide-react";
import { useState } from "react";

type Props = {
  isSubmitting: boolean;
  /** False on the last step, which has its own "Save and finish later". */
  showFinishLater?: boolean;
  onFinishLater: () => void;
  onLeaveWithoutSaving: () => void;
};

export function WizardHeaderActions({
  isSubmitting,
  showFinishLater = true,
  onFinishLater,
  onLeaveWithoutSaving,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);

  const leaveWithoutSaving = () => {
    setMenuOpen(false);
    onLeaveWithoutSaving();
  };

  return (
    <>
      <div className="hidden shrink-0 items-center gap-2 sm:flex">
        {showFinishLater ? (
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={isSubmitting}
            onClick={onFinishLater}
            data-testid="wizard-finish-later"
          >
            {SUBMISSION_FINISH_LATER_LABEL}
          </Button>
        ) : null}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon-md"
        className="sm:hidden"
        aria-label="More actions"
        aria-haspopup="dialog"
        data-testid="wizard-actions-menu"
        onClick={() => setMenuOpen(true)}
      >
        <MoreVertical className="size-5" aria-hidden />
      </Button>
      <Dialog open={menuOpen} onOpenChange={setMenuOpen} title="More actions">
        <ul className="flex flex-col gap-1">
          <li>
            <Button
              type="button"
              variant="ghost"
              className="w-full justify-start text-lax-muted"
              disabled={isSubmitting}
              onClick={leaveWithoutSaving}
              data-testid="wizard-leave-without-saving"
            >
              {SUBMISSION_LEAVE_WITHOUT_SAVING_LABEL}
            </Button>
            <p className="px-3 pb-2 font-body text-xs text-lax-muted">
              {SUBMISSION_LEAVE_WITHOUT_SAVING_HINT}
            </p>
          </li>
        </ul>
      </Dialog>
    </>
  );
}
