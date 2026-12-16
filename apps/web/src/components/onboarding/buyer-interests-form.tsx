"use client";

import { INITIAL_BUYER_INTERESTS_ACTION_STATE } from "@/app/(task)/onboarding/interests/action-state";
import { completeBuyerInterests } from "@/app/(task)/onboarding/interests/actions";
import { trackBuyerInterestsSubmission } from "@/components/onboarding/buyer-onboarding-analytics";
import { onboardingActions } from "@/components/onboarding/buyer-onboarding-shell";
import { MediaImage } from "@/components/ui/media-image";
import type { FullBuyerOnboardingSource } from "@/lib/kyc/buyer-onboarding";
import { BUYER_INTERESTS } from "@/lib/onboarding/buyer-interest-manifest";
import { notify } from "@/lib/ui/notify";
import { reconcileBuyerInterestSelection } from "@auction/domain";
import { Button } from "@auction/ui/lax/button";
import { Checkbox } from "@auction/ui/lax/checkbox";
import { NoticeLive } from "@auction/ui/lax/notice-live";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

type Props = {
  next: string;
  source: FullBuyerOnboardingSource;
  categoryIdBySlug: Readonly<Record<string, string>>;
  initialCategoryIds: readonly string[];
};

function BuyerInterestActions({
  selectedCount,
}: {
  selectedCount: number;
}) {
  const { pending } = useFormStatus();

  return (
    <div className={onboardingActions}>
      <Button type="submit" name="skip" value="1" variant="ghost" size="lg" disabled={pending}>
        Skip personalization
      </Button>
      <Button
        type="submit"
        variant="primary"
        size="lg"
        loading={pending}
        className="w-full sm:w-auto"
      >
        {pending ? "Saving…" : "Continue"}
      </Button>
      <span className="sr-only" aria-live="polite">
        {pending ? "Saving your interests" : ""}
        {selectedCount > 0 ? `${selectedCount} selected` : ""}
      </span>
    </div>
  );
}

export function BuyerInterestsForm({ next, source, categoryIdBySlug, initialCategoryIds }: Props) {
  const { replace } = useRouter();
  const [selected, setSelected] = useState(
    () =>
      new Set(
        reconcileBuyerInterestSelection({
          selectedIds: initialCategoryIds,
          availableCatalogIds: Object.values(categoryIdBySlug),
        }).selectedAvailableIds,
      ),
  );
  const [actionState, formAction] = useActionState(
    completeBuyerInterests,
    INITIAL_BUYER_INTERESTS_ACTION_STATE,
  );

  useEffect(() => {
    if (!actionState.error) return;
    notify.error("Couldn’t save your interests", {
      id: "buyer-interests-save-failed",
      description: actionState.error,
    });
  }, [actionState.error]);

  useEffect(() => {
    if (!actionState.redirectTo || !actionState.submission) return;
    trackBuyerInterestsSubmission(actionState.submission);
    replace(actionState.redirectTo);
  }, [actionState.redirectTo, actionState.submission, replace]);

  return (
    <form action={formAction} className="flex w-full flex-col gap-8 sm:gap-10">
      <input type="hidden" name="next" value={next} />
      <input type="hidden" name="source" value={source} />
      {[...selected].map((categoryId) => (
        <input key={categoryId} type="hidden" name="categoryId" value={categoryId} />
      ))}
      <fieldset className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
        <legend className="sr-only">Choose your areas of interest</legend>
        {BUYER_INTERESTS.map((interest, index) => {
          const categoryId = categoryIdBySlug[interest.categorySlug];
          if (!categoryId) return null;
          const checked = selected.has(categoryId);
          const controlId = `buyer-interest-${interest.key}`;
          return (
            <label
              key={interest.key}
              htmlFor={controlId}
              // lax-card: the kit's card hover (packages/ui/src/lax/hover-press.css) lifts an
              // unchecked card 1px and zooms its picture; the border and shadow change at once.
              className={`lax-card relative flex h-[190px] cursor-pointer flex-col overflow-hidden rounded-xl border bg-lax-surface text-lax-fg shadow-sm transition-colors duration-[var(--lax-motion-hover)] ease-[var(--lax-ease-out)] motion-reduce:transition-none sm:h-[clamp(170px,23vh,239px)] ${
                checked
                  ? "border-lax-ink shadow-md ring-2 ring-lax-ink ring-offset-2 ring-offset-lax-surface"
                  : "lax-card-lift border-lax-line-strong/40 hover:border-lax-line-strong hover:shadow-md"
              }`}
            >
              <Checkbox
                id={controlId}
                className="sr-only"
                checked={checked}
                aria-label={interest.label}
                onCheckedChange={() =>
                  setSelected((current) => {
                    const updated = new Set(current);
                    if (updated.has(categoryId)) updated.delete(categoryId);
                    else updated.add(categoryId);
                    return updated;
                  })
                }
              />
              <div className="relative min-h-0 flex-1 overflow-hidden bg-lax-sunken">
                <MediaImage
                  src={interest.image}
                  alt=""
                  label={interest.label}
                  sizes="(min-width: 1024px) 232px, (min-width: 640px) 46vw, 44vw"
                  className="h-full"
                  imgClassName="lax-card-zoom"
                  priority={index === 0}
                />
              </div>
              <span className="flex h-[62px] shrink-0 items-center justify-center px-2 text-center text-base font-semibold leading-[26px] sm:text-lg">
                {interest.label}
              </span>
              <span
                aria-hidden
                className={`absolute right-2.5 top-2.5 flex size-6 items-center justify-center border transition-colors ${
                  checked
                    ? "border-lax-ink bg-lax-ink text-lax-on-ink shadow-sm"
                    : "border-lax-thumb bg-lax-scrim/30 shadow-sm backdrop-blur-[2px]"
                }`}
              >
                {checked ? <Check className="size-4" /> : null}
              </span>
            </label>
          );
        })}
      </fieldset>
      <NoticeLive assertive className="sr-only">
        {actionState.error}
      </NoticeLive>
      <BuyerInterestActions selectedCount={selected.size} />
    </form>
  );
}
