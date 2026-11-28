"use client";

import { adminAtgSaleLinkAction } from "@/lib/actions/admin-atg";
import { notify } from "@/lib/ui/notify";
import {
  Field,
  FormActions,
  KeyValueList,
  Section,
  StaffButton,
  TextInput,
  UnsavedChangesGuard,
} from "@auction/staff-ui";
import { ATG_SALE_LINK_MAX_LENGTH } from "@auction/types";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Props = {
  saleId: string;
  /** The saved address, or null when none is set. */
  saleLink: string | null;
  canManage: boolean;
};

const TITLE = "LAX Auctions sale link";
const DESCRIPTION =
  "The sale's page on LAX Auctions. The Bid and Register buttons on lax.bid open it, and the White Label home while it is empty.";
const HINT =
  "Copy it from the address bar on the White Label, for example https://auctions.lax.bid/auctions/9846/laxc10004.";

/**
 * Staff enter the sale's page on LAX Auctions, because ATG's API gives no address for it. It can
 * be set in every state, since it matters most once the auction is live.
 */
export function AtgSaleLinkSection({ saleId, saleLink, canManage }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(saleLink ?? "");
  const [failure, setFailure] = useState<string | null>(null);
  const dirty = value.trim() !== (saleLink ?? "");

  function save() {
    setFailure(null);
    startTransition(async () => {
      const result = await adminAtgSaleLinkAction(saleId, value);
      if (!result.ok) {
        setFailure(result.error);
        return;
      }
      notify.success(result.data?.saleLink ? "Sale link saved" : "Sale link cleared");
      router.refresh();
    });
  }

  if (!canManage) {
    return (
      <Section title={TITLE} description={DESCRIPTION}>
        <KeyValueList
          items={[{ label: "Address", value: saleLink ?? "Not set: buttons open the home page" }]}
          columns={1}
        />
      </Section>
    );
  }

  return (
    <Section title={TITLE} description={DESCRIPTION}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty) save();
        }}
      >
        <Field optional label="Address" description={HINT} error={failure ?? undefined}>
          <TextInput
            type="url"
            inputMode="url"
            autoComplete="off"
            maxLength={ATG_SALE_LINK_MAX_LENGTH * 2}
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
