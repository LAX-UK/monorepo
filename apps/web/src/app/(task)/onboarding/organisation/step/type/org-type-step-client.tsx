"use client";

import { postOrgOnboardingStepCompleteAction } from "@/app/(task)/onboarding/organisation/onboarding-actions";
import { orgOnboardingStepHref } from "@/lib/legal-entity/org-onboarding-resume";
import { orgSubkindDescription } from "@/lib/legal-entity/org-onboarding-subkind-descriptions";
import { Button } from "@auction/ui/lax/button";
import { FieldError } from "@auction/ui/lax/field";
import { Notice } from "@auction/ui/lax/notice";
import { RadioGroup } from "@auction/ui/lax/radio-group";
import { RadioOption } from "@auction/ui/lax/radio-option";
import type { PublicOrganisationSubkind } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

const CHOICE_ERROR_ID = "org-type-error";

type SubkindOption = { value: PublicOrganisationSubkind; label: string };

type Props = {
  subkinds: SubkindOption[];
  entityId?: string;
  fresh: boolean;
  initialSubkind?: PublicOrganisationSubkind;
  subkindLocked?: boolean;
  loadFailed?: boolean;
};

export function OrgTypeStepClient({
  subkinds,
  entityId,
  fresh,
  initialSubkind,
  subkindLocked = false,
  loadFailed = false,
}: Props) {
  const router = useRouter();
  const [subkind, setSubkind] = useState<PublicOrganisationSubkind | "">(initialSubkind ?? "");
  const [error, setError] = useState<string | null>(null);
  const [choiceError, setChoiceError] = useState<string | null>(null);
  const [choiceErrorKey, setChoiceErrorKey] = useState(0);
  const groupRef = useRef<HTMLDivElement | null>(null);
  const [pending, startTransition] = useTransition();

  const queryOpts = {
    ...(entityId ? { entityId } : {}),
    ...(fresh ? { fresh: true } : {}),
  };

  // One field, so the message sits on the group only; focus follows each failed submit.
  useEffect(() => {
    if (choiceErrorKey > 0) groupRef.current?.focus();
  }, [choiceErrorKey]);

  const onContinue = () => {
    setError(null);
    setChoiceError(null);
    if (!subkind) {
      setChoiceError("Please choose an organisation type.");
      setChoiceErrorKey((k) => k + 1);
      return;
    }
    startTransition(async () => {
      if (entityId) {
        const res = await postOrgOnboardingStepCompleteAction(entityId, "type");
        if (!res.ok) {
          setError(res.error ?? "Could not save this step.");
          return;
        }
        router.push(orgOnboardingStepHref("details", queryOpts));
        return;
      }
      router.push(
        orgOnboardingStepHref("details", {
          ...queryOpts,
          subkind,
        }),
      );
    });
  };

  if (loadFailed) {
    return (
      <div className="space-y-6 px-4">
        <OrgTypeStepHeader />
        <Notice tone="danger" alert title="Could not load organisation types">
          Refresh the page to try again. If the problem continues, contact support.
        </Notice>
      </div>
    );
  }

  if (subkinds.length === 0) {
    return (
      <div className="space-y-6 px-4">
        <OrgTypeStepHeader />
        <Notice title="No organisation types available">
          We could not load the list of organisation types. Refresh the page or try again later.
        </Notice>
      </div>
    );
  }

  return (
    <div className="space-y-6 px-4">
      <OrgTypeStepHeader />
      {subkindLocked && initialSubkind ? (
        <p className="text-sm text-on-surface-variant">
          Your organisation type is set and cannot be changed. Continue to the next step when ready.
        </p>
      ) : null}
      <RadioGroup
        ref={groupRef}
        aria-labelledby="org-type-heading"
        invalid={Boolean(choiceError)}
        {...(choiceError ? { "aria-describedby": CHOICE_ERROR_ID } : {})}
        value={subkind}
        onValueChange={(v) => {
          if (subkindLocked) return;
          setChoiceError(null);
          setSubkind(v as PublicOrganisationSubkind);
        }}
      >
        {subkinds.map((s) => (
          <RadioOption
            key={s.value}
            id={`sk-${s.value}`}
            value={s.value}
            label={s.label}
            description={orgSubkindDescription(s.value)}
            disabled={subkindLocked && s.value !== initialSubkind}
          />
        ))}
      </RadioGroup>
      {choiceError ? <FieldError id={CHOICE_ERROR_ID}>{choiceError}</FieldError> : null}
      {error ? <Notice tone="danger" alert title={error} /> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="primary" size="lg" disabled={pending} onClick={onContinue}>
          {pending ? "Saving…" : "Continue"}
        </Button>
      </div>
    </div>
  );
}

function OrgTypeStepHeader() {
  return (
    <div className="space-y-2">
      <h2 id="org-type-heading" className="text-xl font-semibold">
        Organisation type
      </h2>
      <p className="text-sm text-on-surface-variant">
        Choose the category that best describes your organisation. This determines document
        requirements for your application.
      </p>
    </div>
  );
}
