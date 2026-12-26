"use client";

import { Button } from "@auction/ui/lax/button";
import { DismissibleNotice } from "@auction/ui/lax/dismissible-notice";
import { EmptyState } from "@auction/ui/lax/empty-state";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field, FieldError, ReadOnlyView } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { Notice, type NoticeTone } from "@auction/ui/lax/notice";
import { PageSkeleton, type PageSkeletonVariant } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { KitSection, KitState } from "./kit-frame.js";

const TONES: ReadonlyArray<{ tone: NoticeTone; title: string; detail: string }> = [
  {
    tone: "info",
    title: "Delivery times have changed",
    detail: "Orders now arrive in 3 to 5 days.",
  },
  { tone: "success", title: "Your order is confirmed", detail: "A receipt is on its way." },
  { tone: "warning", title: "One item is low in stock", detail: "Only 2 prints are left." },
  {
    tone: "danger",
    title: "Payment was declined",
    detail: "Check the card details and try again.",
  },
  {
    tone: "inverse",
    title: "You're almost ready",
    detail: "Add your details to enquire about works.",
  },
];

export function SheetNotices() {
  return (
    <KitSection
      id="client-kit-notices"
      title="Notice"
      description="A short message above the work it concerns. Information is calm; success, warning and danger keep their tint; inverse is the one high-emphasis prompt on the call-to-action fill. Announced as a status, or as an alert when the person must act."
    >
      {TONES.map(({ tone, title, detail }) => (
        <KitState key={tone} label={`Tone: ${tone}`}>
          <Notice tone={tone} title={title}>
            {detail}
          </Notice>
        </KitState>
      ))}
      <KitState label="With an action">
        <Notice
          tone="warning"
          title="Your basket has changed"
          actions={<Button variant="secondary">Review basket</Button>}
        >
          Two prices were updated since you last looked.
        </Notice>
      </KitState>
      <KitState label="Alert">
        <Notice tone="danger" alert title="The order could not be placed">
          Nothing was charged. Try again in a moment.
        </Notice>
      </KitState>
      <KitState label="Dismissible">
        <DismissibleNotice tone="success" title="Saved to your list">
          You can find it under saved items.
        </DismissibleNotice>
      </KitState>
    </KitSection>
  );
}

export function SheetFormErrors() {
  return (
    <KitSection
      id="client-kit-form-errors"
      title="ErrorSummary and FieldError"
      description="After a failed submit the summary lists what to fix, one link per field, and the same sentence shows under each field. A field is also shown disabled and as a read-only view."
    >
      <KitState label="Default">
        <Field label="Email address" description="We send the receipt here.">
          <TextInput defaultValue="alex@example.com" />
        </Field>
      </KitState>
      <KitState label="Error">
        <Field label="Postcode" error="Enter a postcode, like SW1A 1AA.">
          <TextInput defaultValue="SW1" />
        </Field>
      </KitState>
      <KitState label="Disabled">
        <Field label="Order number" disabled>
          <TextInput defaultValue="EX-1042" disabled />
        </Field>
      </KitState>
      <KitState label="Read-only">
        <ReadOnlyView>
          <Field label="Delivery name">
            <TextInput defaultValue="Alex Example" readOnly />
          </Field>
        </ReadOnlyView>
      </KitState>
      <KitState label="Field error alone">
        <FieldError>Choose a delivery option.</FieldError>
      </KitState>
      <KitState label="Error summary">
        <ErrorSummary
          errors={[
            { fieldId: "kit-email", message: "Enter an email address." },
            { fieldId: "kit-postcode", message: "Enter a postcode, like SW1A 1AA." },
          ]}
        />
      </KitState>
    </KitSection>
  );
}

const SKELETONS: readonly PageSkeletonVariant[] = ["grid", "table", "detail"];

export function SheetLoading() {
  return (
    <KitSection
      id="client-kit-loading"
      title="Skeleton and PageSkeleton"
      description="What a page looks like while it loads, at the size of what replaces it. One busy status reads the label; the placeholders are hidden from assistive technology."
    >
      <KitState label="Skeleton bars">
        <div className="flex max-w-sm flex-col gap-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      </KitState>
      {SKELETONS.map((variant) => (
        <KitState key={variant} label={`Page skeleton: ${variant}`}>
          <div className="max-h-72 overflow-hidden">
            <PageSkeleton variant={variant} label={`Loading ${variant} page`} />
          </div>
        </KitState>
      ))}
    </KitSection>
  );
}

export function SheetEmptyAndError() {
  return (
    <KitSection
      id="client-kit-empty"
      title="EmptyState"
      description="Nothing here yet, no results and something went wrong, in one wording and drawing set. Inline in a list, or compact in a narrow panel."
    >
      <KitState label="Empty">
        <EmptyState
          illustration="parcel"
          title="No orders yet"
          description="When you place an order it appears here."
          headingLevel="h3"
          actions={<Button variant="primary">Browse prints</Button>}
        />
      </KitState>
      <KitState label="No results">
        <EmptyState
          illustration="search"
          title="No prints match these filters"
          description="Remove a filter or two to see more."
          headingLevel="h3"
          actions={<Button variant="secondary">Clear filters</Button>}
        />
      </KitState>
      <KitState label="Error">
        <EmptyState
          illustration="askew"
          variant="error"
          title="The list did not load"
          description="Check your connection and try again."
          headingLevel="h3"
          actions={<Button variant="secondary">Try again</Button>}
        />
      </KitState>
      <KitState label="Compact">
        <EmptyState illustration="plinth" size="compact" title="No saved items" headingLevel="h3" />
      </KitState>
    </KitSection>
  );
}
