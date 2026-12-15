"use client";

import { adminAtgSaleLinkAction } from "@/lib/actions/admin-atg";
import { saleLinkLockReason } from "@/lib/atg/sale-link-lock";
import { notify } from "@/lib/ui/notify";
import {
  Field,
  FormActions,
  FormErrorSummary,
  InlineTextLink,
  KeyValueList,
  Notice,
  Section,
  StaffButton,
  TextInput,
  UnsavedChangesGuard,
} from "@auction/staff-ui";
import type { AtgSaleSyncView } from "@auction/types";
import { useFormErrors } from "@auction/ui/lax/use-form-errors";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  saleId: string;
  /** The sale's ATG state: the saved address, and whether a link can be set at all. */
  view: Pick<AtgSaleSyncView, "whiteLabelUrl" | "sellingPlatform" | "saleCancelled">;
  canManage: boolean;
};

const TITLE = "lax auctions sale link";
const DESCRIPTION =
  "The sale's page on lax auctions. The Bid and Register buttons on lax bid open it, and the White Label home while it is empty.";
const HINT =
  "Copy it from the address bar on the White Label, for example https://auctions.lax.bid/auctions/9846/laxc10004.";

/** Saves the address, or clears it with null, and refreshes the tab. */
function useSaleLinkSave(saleId: string) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);

  function save(address: string | null) {
    setFailure(null);
    startTransition(async () => {
      const result = await adminAtgSaleLinkAction(saleId, address);
      if (!result.ok) {
        setFailure(result.error);
        return;
      }
      notify.success(result.data?.whiteLabelUrl ? "Sale link saved" : "Sale link cleared");
      router.refresh();
    });
  }
  return { router, pending, failure, setFailure, save };
}

/** The saved address as a link (it opens in the same tab, like the buttons it feeds). */
function SavedAddress({ url }: { url: string | null }) {
  if (!url) return <span>Not set: buttons open the home page</span>;
  return (
    <InlineTextLink href={url} className="break-all">
      {url}
    </InlineTextLink>
  );
}

/**
 * The link cannot be set (a sale lax bid runs, or a cancelled one), but an old link can still be
 * read and cleared.
 */
function LockedLink({
  saleId,
  url,
  reason,
  canManage,
}: {
  saleId: string;
  url: string | null;
  reason: string;
  canManage: boolean;
}) {
  const { pending, failure, save } = useSaleLinkSave(saleId);
  return (
    <Section title={TITLE} description={reason}>
      <KeyValueList items={[{ label: "Address", value: <SavedAddress url={url} /> }]} columns={1} />
      {failure ? <Notice tone="danger" alert title={failure} /> : null}
      {url && canManage ? (
        <FormActions>
          <StaffButton variant="secondary" loading={pending} onClick={() => save(null)}>
            Clear link
          </StaffButton>
        </FormActions>
      ) : null}
    </Section>
  );
}

/**
 * Staff enter the sale's page on lax auctions, because ATG's API gives no address for it. It can
 * be set in every state a lax auctions sale has, since it matters most once the auction is live;
 * on a sale lax bid runs, or a cancelled one, it can only be read or cleared.
 */
export function AtgSaleLinkSection({ saleId, view, canManage }: Props) {
  const whiteLabelUrl = view.whiteLabelUrl;
  const lockReason = saleLinkLockReason(view);
  if (lockReason || !canManage) {
    return (
      <LockedLink
        saleId={saleId}
        url={whiteLabelUrl}
        reason={lockReason ?? DESCRIPTION}
        canManage={canManage}
      />
    );
  }
  return <EditableLink saleId={saleId} whiteLabelUrl={whiteLabelUrl} />;
}

function EditableLink({ saleId, whiteLabelUrl }: { saleId: string; whiteLabelUrl: string | null }) {
  const { router, pending, failure, setFailure, save } = useSaleLinkSave(saleId);
  const [value, setValue] = useState(whiteLabelUrl ?? "");
  const dirty = value.trim() !== (whiteLabelUrl ?? "");
  // One field, so a refusal shows under it and the summary stays empty.
  const { summaryOf } = useFormErrors({ fieldCount: 1 });
  const addressId = useId();

  return (
    <Section title={TITLE} description={DESCRIPTION}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty) save(value.trim() || null);
        }}
      >
        <FormErrorSummary
          errors={summaryOf(failure ? [{ fieldId: addressId, message: failure }] : [])}
        />
        <Field
          id={addressId}
          optional
          label="Address"
          description={HINT}
          error={failure ?? undefined}
        >
          <TextInput
            type="url"
            inputMode="url"
            autoComplete="off"
            maxLength={2048}
            placeholder="https://auctions.lax.bid/auctions/…"
            value={value}
            disabled={pending}
            onChange={(event) => {
              setValue(event.target.value);
              setFailure(null);
            }}
          />
        </Field>
        {dirty ? (
          <FormActions
            start={<span className="text-staff-sm text-staff-muted">Unsaved changes</span>}
          >
            <StaffButton type="submit" variant="primary" loading={pending}>
              {value.trim() === "" ? "Clear link" : "Save link"}
            </StaffButton>
          </FormActions>
        ) : null}
      </form>
      <UnsavedChangesGuard
        dirty={dirty}
        label="the sale link"
        navigate={router.push}
        interceptBack={false}
      />
    </Section>
  );
}
