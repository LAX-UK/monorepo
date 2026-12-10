"use client";

import { StaffSingleImage } from "@/components/admin/media/staff-single-image";
import { FocalKeepEditor } from "@/components/admin/sale-cover/focal-keep-editor";
import { measurePicture } from "@/components/admin/sale-cover/measure-picture";
import {
  type PageCoverDraft,
  type PageCoverErrors,
  type PageCoverField,
  draftWithPicture,
  validateDraft,
} from "@/lib/admin/page-covers/page-cover-form";
import { PAGE_COVER_PHOTO_MIN_WIDTH, pageCoverPictureIssue } from "@auction/domain";
import {
  ChoiceFieldset,
  ChoiceRow,
  Field,
  FormErrorSummary,
  Notice,
  StaffButton,
  StaffRadio,
  StaffRadioGroup,
  TextInput,
} from "@auction/staff-ui";
import type { PageCoverLook } from "@auction/types";
import { useId, useState } from "react";

type Props = {
  /** The page's name, for the picture's accessible name. */
  pageLabel: string;
  draft: PageCoverDraft;
  onChange: (draft: PageCoverDraft) => void;
  /** Errors the server gave back for fields the form could not check itself. */
  serverErrors: PageCoverErrors;
  /** Errors from the last attempt to save, shown inline and in the summary. */
  attempted: boolean;
  failedSubmits: number;
  disabled: boolean;
  formId: string;
  onSubmit: () => void;
};

const LOOKS: readonly { value: PageCoverLook; label: string; description: string }[] = [
  {
    value: "photo",
    label: "Photo cover",
    description: "The picture fills the band, cropped around its focal point.",
  },
  {
    value: "object",
    label: "Object cover",
    description: "The whole picture beside the title, never cropped. Suits a single object.",
  },
];

/**
 * The form that chooses a page's cover: the picture, where its subject sits and what stays in
 * frame on a phone, the look, and the lot to credit. A picture under 2000px wide gets a warning
 * that offers the object look. With two or more fields, errors show in a summary and inline.
 */
export function PageCoverEditor({
  pageLabel,
  draft,
  onChange,
  serverErrors,
  attempted,
  failedSubmits,
  disabled,
  formId,
  onSubmit,
}: Props) {
  const ids = useId();
  const fieldIds: Record<PageCoverField, string> = {
    picture: `${ids}-picture`,
    creditLot: `${ids}-credit-lot`,
  };
  const [measuring, setMeasuring] = useState(false);

  const checked = attempted ? validateDraft(draft) : {};
  const errors: PageCoverErrors = { ...serverErrors, ...checked };
  const summary = (Object.keys(errors) as PageCoverField[]).flatMap((field) =>
    errors[field] ? [{ fieldId: fieldIds[field], message: errors[field] as string }] : [],
  );
  const issue = draft.size ? pageCoverPictureIssue(draft.look, draft.size.width) : null;

  const choosePicture = async (key: string | null) => {
    if (!key) {
      onChange({
        ...draft,
        imageKey: null,
        size: null,
        focal: { x: 0.5, y: 0.5 },
        phoneCrop: undefined,
      });
      return;
    }
    setMeasuring(true);
    try {
      onChange(draftWithPicture(draft, key, await measurePicture(key)));
    } finally {
      setMeasuring(false);
    }
  };

  return (
    <form
      id={formId}
      noValidate
      aria-label={`${pageLabel} page picture`}
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <FormErrorSummary errors={summary} focusKey={failedSubmits} />

      <Field
        label="Picture"
        description={`Upload a picture at least ${PAGE_COVER_PHOTO_MIN_WIDTH}px wide for a photo cover.`}
        error={errors.picture}
        disabled={disabled}
      >
        <div id={fieldIds.picture} tabIndex={-1} className="staff-focus rounded-staff-sm">
          <StaffSingleImage
            kind="sale_cover"
            value={draft.imageKey}
            onChange={(key) => void choosePicture(key)}
            noun="cover picture"
            disabled={disabled || measuring}
          />
        </div>
      </Field>

      {draft.imageKey ? (
        <div className="flex flex-col gap-2">
          <p className="text-staff-sm font-medium text-staff-fg">Framing</p>
          <p className="text-staff-sm text-staff-muted">
            Set the focal point on the subject. The keep area is the part of the picture that stays
            in frame on a phone.
          </p>
          <FocalKeepEditor
            pictureKey={draft.imageKey}
            size={draft.size}
            focal={draft.focal}
            keep={draft.phoneCrop}
            onFocalChange={(focal) => onChange({ ...draft, focal })}
            onKeepChange={(phoneCrop) => onChange({ ...draft, phoneCrop })}
            label={`${pageLabel} cover picture`}
            disabled={disabled}
          />
        </div>
      ) : null}

      <ChoiceFieldset legend="Look" disabled={disabled}>
        <StaffRadioGroup
          value={draft.look}
          disabled={disabled}
          onValueChange={(look) => onChange({ ...draft, look: look as PageCoverLook })}
        >
          {LOOKS.map((look) => (
            <ChoiceRow
              key={look.value}
              htmlFor={`${ids}-look-${look.value}`}
              label={look.label}
              description={look.description}
              disabled={disabled}
              control={<StaffRadio id={`${ids}-look-${look.value}`} value={look.value} />}
            />
          ))}
        </StaffRadioGroup>
      </ChoiceFieldset>

      {issue ? (
        <Notice
          tone="warning"
          title="This picture is narrow for a photo cover"
          actions={
            <StaffButton
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => onChange({ ...draft, look: "object" })}
            >
              Use the object cover
            </StaffButton>
          }
        >
          It is {issue.width}px wide, and a photo cover looks sharpest from{" "}
          {PAGE_COVER_PHOTO_MIN_WIDTH}px. The object cover shows it whole instead, or you can choose
          a wider picture.
        </Notice>
      ) : null}

      <Field
        label="Credit lot"
        id={fieldIds.creditLot}
        optional
        description="If the picture is a sold lot, paste its ID from the lot's admin address. The cover then credits the lot and its price."
        error={errors.creditLot}
        disabled={disabled}
      >
        <TextInput
          value={draft.creditLotId}
          autoComplete="off"
          spellCheck={false}
          placeholder="For example 6f1c1c34-6f1c-4c34-8f1c-6f1c1c346f1c"
          onChange={(event) => onChange({ ...draft, creditLotId: event.target.value })}
        />
      </Field>
    </form>
  );
}
