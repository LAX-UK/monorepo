"use client";

import { StaffSingleImage } from "@/components/admin/media/staff-single-image";
import { FocalKeepEditor } from "@/components/admin/sale-cover/focal-keep-editor";
import { measurePicture } from "@/components/admin/sale-cover/measure-picture";
import {
  type PageCoverDraft,
  type PageCoverErrors,
  type PageCoverField,
  type PictureUploadStart,
  descriptionRequired,
  draftWithPicture,
  lotIdFromEntry,
  pictureUploadStart,
  validateDraft,
} from "@/lib/admin/page-covers/page-cover-form";
import { LOOK_NAME } from "@/lib/admin/page-covers/page-cover-pages";
import type { CreditLotFound } from "@/lib/admin/page-covers/page-covers.actions";
import { useCreditLotCheck } from "@/lib/admin/page-covers/use-credit-lot-check";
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
  TextArea,
  TextInput,
} from "@auction/staff-ui";
import { PAGE_COVER_ALT_MAX_LENGTH, type PageCoverLook } from "@auction/types";
import { useReadOnlyView } from "@auction/ui/lax/field";
import { Check } from "lucide-react";
import { type Dispatch, type ReactNode, type SetStateAction, useId, useRef, useState } from "react";

type Props = {
  /** The page's name, for the picture's accessible name. */
  pageLabel: string;
  draft: PageCoverDraft;
  /** Like a state setter, so a change that lands after a wait builds on the draft as it is then. */
  onChange: Dispatch<SetStateAction<PageCoverDraft>>;
  /** Errors the server gave back for fields the form could not check itself. */
  serverErrors: PageCoverErrors;
  /** Errors from the last attempt to save, shown inline and in the summary. */
  attempted: boolean;
  failedSubmits: number;
  disabled: boolean;
  formId: string;
  onSubmit: () => void;
};

const LOOKS: readonly { value: PageCoverLook; description: string }[] = [
  {
    value: "photo",
    description: "The picture fills the band, cropped around its focal point.",
  },
  {
    value: "object",
    description: "The whole picture beside the title, never cropped. Suits a single object.",
  },
];

/** "Lot 12 · Untitled (Blue) · Winter sale": the lot as staff know it. */
function creditLotLabel(lot: CreditLotFound): string {
  return [lot.lotNumber === null ? "Lot" : `Lot ${lot.lotNumber}`, lot.title, lot.saleName]
    .filter(Boolean)
    .join(" · ");
}

/** The result of checking the entered lot, under the field's guidance. */
function CreditLotStatus({ found = false, children }: { found?: boolean; children: ReactNode }) {
  return (
    <output
      className={`mt-1 flex items-center gap-1.5 ${found ? "font-medium text-staff-fg" : ""}`}
    >
      {found ? <Check aria-hidden className="size-3.5 shrink-0 text-staff-success-fg" /> : null}
      {children}
    </output>
  );
}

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
    alt: `${ids}-alt`,
  };
  const [measuring, setMeasuring] = useState(false);
  // The form as it was when the latest upload began, read when that picture arrives.
  const draftNow = useRef(draft);
  draftNow.current = draft;
  const uploadStart = useRef<PictureUploadStart | null>(null);

  // A read-only view still names the lot the cover credits, so it never shows a bare ID.
  const readOnlyView = useReadOnlyView();
  const creditLot = useCreditLotCheck(draft.creditLotId, !disabled);
  const checked = attempted ? validateDraft(draft) : {};
  const summarised: PageCoverErrors = { ...serverErrors, ...checked };
  // A lot the check refuses is told on the field as soon as it is entered; the summary is for a save.
  const errors: PageCoverErrors = {
    ...(creditLot.state === "refused" ? { creditLot: creditLot.error } : {}),
    ...summarised,
  };
  const summary = (Object.keys(summarised) as PageCoverField[]).flatMap((field) =>
    summarised[field] ? [{ fieldId: fieldIds[field], message: summarised[field] as string }] : [],
  );
  const creditLotStatus =
    creditLot.state === "checking" ? (
      <CreditLotStatus>Checking the lot…</CreditLotStatus>
    ) : creditLot.state === "found" ? (
      <CreditLotStatus found>{creditLotLabel(creditLot.lot)}</CreditLotStatus>
    ) : null;
  const creditLotNote =
    readOnlyView && !creditLotStatus ? undefined : (
      <>
        {readOnlyView
          ? null
          : "If the picture is a sold lot, paste its ID or its admin address. The cover then credits the lot and what it sold for."}
        {creditLotStatus}
      </>
    );
  const issue = draft.size ? pageCoverPictureIssue(draft.look, draft.size.width) : null;

  const choosePicture = async (key: string | null) => {
    if (!key) {
      onChange((current) => ({
        ...current,
        imageKey: null,
        size: null,
        focal: { x: 0.5, y: 0.5 },
        phoneCrop: undefined,
      }));
      return;
    }
    const start = uploadStart.current ?? pictureUploadStart(draftNow.current);
    uploadStart.current = null;
    setMeasuring(true);
    try {
      const size = await measurePicture(key);
      onChange((current) => draftWithPicture(current, key, size, start));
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

      {readOnlyView ? (
        // The framing preview below already shows the picture; a view has nothing to upload.
        draft.imageKey ? null : (
          <p className="text-staff-sm text-staff-muted">No picture chosen.</p>
        )
      ) : (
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
              onUploadStart={() => {
                uploadStart.current = pictureUploadStart(draftNow.current);
              }}
              disabled={disabled || measuring}
            />
          </div>
        </Field>
      )}

      {draft.imageKey ? (
        <div className="flex flex-col gap-2">
          <p className="text-staff-sm font-medium text-staff-fg">Framing</p>
          {readOnlyView ? null : (
            <p className="text-staff-sm text-staff-muted">
              Set the focal point on the subject. The keep area is the part of the picture that
              stays in frame on a phone.
            </p>
          )}
          <FocalKeepEditor
            pictureKey={draft.imageKey}
            size={draft.size}
            focal={draft.focal}
            keep={draft.phoneCrop}
            onFocalChange={(focal) => onChange({ ...draft, focal })}
            onKeepChange={(phoneCrop) => onChange({ ...draft, phoneCrop })}
            label={`${pageLabel} cover picture`}
            disabled={disabled || readOnlyView}
          />
        </div>
      ) : null}

      {readOnlyView ? (
        <div className="flex flex-col gap-1">
          <p className="text-staff-sm font-medium text-staff-fg">Look</p>
          <p className="text-staff-sm text-staff-fg">{LOOK_NAME[draft.look]}</p>
        </div>
      ) : (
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
                label={LOOK_NAME[look.value]}
                description={look.description}
                disabled={disabled}
                control={<StaffRadio id={`${ids}-look-${look.value}`} value={look.value} />}
              />
            ))}
          </StaffRadioGroup>
        </ChoiceFieldset>
      )}

      {issue ? (
        <Notice
          tone="warning"
          title="This picture is narrow for a photo cover"
          actions={
            <StaffButton
              edits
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
          {PAGE_COVER_PHOTO_MIN_WIDTH}px.
          {readOnlyView
            ? null
            : " The object cover shows it whole instead, or you can choose a wider picture."}
        </Notice>
      ) : null}

      <Field
        label="Credit lot"
        id={fieldIds.creditLot}
        optional
        description={creditLotNote}
        error={errors.creditLot}
        disabled={disabled}
      >
        <TextInput
          value={draft.creditLotId}
          autoComplete="off"
          spellCheck={false}
          placeholder="Lot ID"
          onChange={(event) =>
            onChange({ ...draft, creditLotId: lotIdFromEntry(event.target.value) })
          }
        />
      </Field>

      <Field
        label="Picture description"
        id={fieldIds.alt}
        optional={!descriptionRequired(draft)}
        description={
          readOnlyView
            ? "Read aloud for people who cannot see the picture."
            : "Read aloud for people who cannot see the picture. An object cover with no credit lot needs one."
        }
        error={errors.alt}
        disabled={disabled}
      >
        <TextArea
          value={draft.alt}
          rows={2}
          maxLength={PAGE_COVER_ALT_MAX_LENGTH}
          onChange={(event) => onChange({ ...draft, alt: event.target.value })}
        />
      </Field>
    </form>
  );
}
