import type { DeletionPageVm } from "@/server/domain/account-deletion.vm";
import { ButtonLink, Notice } from "@auction/ui/lax";
import { ListCard } from "@auction/ui/lax";
import { ListCardRow, SECTION_TITLE } from "./account-ui";
import { CancelDeletionButton } from "./cancel-deletion-button.client";
import { DeleteAccountForm } from "./delete-account-form.client";
import { withProductNames } from "./product-name";

type DeleteAccountSectionProps = {
  vm: DeletionPageVm;
  /** This page: where to retry, and where to return after signing in again. */
  pagePath: string;
};

function TryAgain({ pagePath, children }: { pagePath: string; children: string }) {
  return (
    <ButtonLink href={pagePath} variant="secondary">
      {children}
    </ButtonLink>
  );
}

/**
 * The body of Delete your account, one view per kind of answer. Nothing here decides whether
 * deletion is allowed: that is Identity's answer, shaped by buildDeletionPageVm.
 */
export function DeleteAccountSection({ vm, pagePath }: DeleteAccountSectionProps) {
  switch (vm.kind) {
    case "unavailable":
      return (
        <Notice
          tone="danger"
          alert
          titleAs="h2"
          title="We can't check your account right now"
          actions={<TryAgain pagePath={pagePath}>Try again</TryAgain>}
        >
          This is a temporary problem on our side and nothing has changed. Try again in a moment.
        </Notice>
      );

    case "requested":
      return (
        <section aria-labelledby="deletion-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h2 id="deletion-heading" className={SECTION_TITLE}>
              Your account is scheduled for deletion
            </h2>
            <p className="text-sm text-on-surface-variant">
              You asked for this on {vm.requestedOn}. We'll permanently delete your account on{" "}
              {vm.deleteOn}. Until then you can cancel and keep everything as it is.
            </p>
          </div>
          <CancelDeletionButton />
        </section>
      );

    case "held":
      return (
        <section aria-labelledby="deletion-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h2 id="deletion-heading" className={SECTION_TITLE}>
              {vm.title}
            </h2>
            <p className="text-sm text-on-surface-variant">
              You asked for this on {vm.requestedOn}. {vm.basis}
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-medium text-on-surface-variant">{vm.reasonsIntro}</h3>
            <ListCard>
              {vm.reasons.map((reason) => (
                <ListCardRow
                  key={reason.code}
                  title={reason.message}
                  {...(reason.href ? { href: reason.href } : {})}
                />
              ))}
            </ListCard>
          </div>
          <p className="text-sm text-on-surface-variant">
            {vm.recheck} {vm.resolution}
          </p>
          <CancelDeletionButton />
        </section>
      );

    case "blocked":
      return (
        <section aria-labelledby="deletion-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h2 id="deletion-heading" className={SECTION_TITLE}>
              You can't delete your account yet
            </h2>
            <p className="text-sm text-on-surface-variant">
              Sort these out first, then come back to this page.
            </p>
          </div>
          {vm.groups.map((group) => (
            <div key={group.product} className="flex flex-col gap-3">
              <h3 className="text-sm font-medium text-on-surface-variant">
                {withProductNames(group.label)}
              </h3>
              <ListCard>
                {group.blockers.map((blocker) => (
                  <ListCardRow
                    key={blocker.code}
                    title={blocker.message}
                    {...(blocker.href ? { href: blocker.href } : {})}
                  />
                ))}
              </ListCard>
            </div>
          ))}
          {vm.unreachable.length > 0 ? (
            <Notice
              tone="warning"
              titleAs="h2"
              title="We couldn't check everything"
              actions={<TryAgain pagePath={pagePath}>Check again</TryAgain>}
            >
              We couldn't check {withProductNames(vm.unreachable.join(" or "))} just now, so there
              may be more to sort out. Try again in a moment.
            </Notice>
          ) : (
            <TryAgain pagePath={pagePath}>Check again</TryAgain>
          )}
        </section>
      );

    case "check_failed":
      return (
        <Notice
          tone="warning"
          titleAs="h2"
          title="We couldn't finish checking your account"
          actions={<TryAgain pagePath={pagePath}>Try again</TryAgain>}
        >
          We couldn't check {withProductNames(vm.unreachable.join(" or "))} just now. We can't
          delete your account until we can, so nothing has changed. Try again in a moment.
        </Notice>
      );

    case "eligible":
      return (
        <section aria-labelledby="deletion-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h2 id="deletion-heading" className={SECTION_TITLE}>
              Delete your lax account
            </h2>
            <p className="text-sm text-on-surface-variant">
              Nothing is in the way of deleting your account. Here's what happens next.
            </p>
          </div>
          <DeleteAccountForm
            phrase={vm.phrase}
            consequences={vm.consequences}
            returnTo={pagePath}
          />
        </section>
      );
  }
}
