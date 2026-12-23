import { DATA_EXPORT_ROUTE } from "@/server/domain/data-export-routes";
import { ButtonLink } from "@auction/ui/lax";
import { CARD, CARD_PADDING, CARD_TITLE } from "./account-ui";

/**
 * A prompt on the deletion page, not a gate: a copy of the data can no longer be prepared once
 * the account is gone, so the person is pointed to it, and deletion goes on as it was.
 */
export function DownloadBeforeDeletePrompt() {
  return (
    <section
      aria-labelledby="download-before-delete-heading"
      className={`${CARD} ${CARD_PADDING} flex flex-col gap-3`}
    >
      <div className="flex flex-col gap-1">
        <h2 id="download-before-delete-heading" className={CARD_TITLE}>
          Before you go
        </h2>
        <p className="text-sm text-on-surface-variant">
          You may want a copy of your data first. Once your account is deleted we can't prepare one.
        </p>
      </div>
      <ButtonLink href={DATA_EXPORT_ROUTE} variant="secondary" className="w-full sm:w-fit">
        Download your data
      </ButtonLink>
    </section>
  );
}
