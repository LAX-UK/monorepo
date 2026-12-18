"use client";

import { useArtPageViewer } from "@/components/viewer/art-page-viewer.client";
import type { ArtEnquiryContact } from "@/lib/artwork/artwork-detail-page.composer";
import { sendArtGeneralEnquiry } from "@/lib/enquiry/art-general-enquiry-actions.server";
import type {
  ArtGeneralEnquiryState,
  ArtGeneralEnquiryTopic,
} from "@/lib/enquiry/submit-general-enquiry";
import { MarketingSideSheet } from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { Button } from "@auction/ui/lax/button";
import { Skeleton } from "@auction/ui/lax/skeleton";
import dynamic from "next/dynamic";
import { type ReactNode, useActionState, useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * The sheet's contents load when it first opens: the header carries this component on every page,
 * and the form, the topic select and the confirmation are only needed once someone enquires.
 */
const loadArtGeneralEnquiryBody = () =>
  import("@/components/enquiry/art-general-enquiry-body.client").then(
    (mod) => mod.ArtGeneralEnquiryBody,
  );

/** Starts loading the sheet's contents ahead of the click (pointer over, keyboard focus). */
export function preloadArtGeneralEnquiryBody() {
  return loadArtGeneralEnquiryBody();
}

/** The body at its final size while it loads: intro, the topic, name, email, message and send. */
function ArtGeneralEnquiryBodyLoading() {
  return (
    <div className="flex flex-col gap-6" data-testid="art-general-enquire-loading">
      <output aria-live="polite" className="sr-only">
        Loading enquiry form
      </output>
      <div className="flex flex-col gap-2">
        <Skeleton className="block h-4 w-full" />
        <Skeleton className="block h-4 w-3/4" />
      </div>
      <Skeleton className="block h-11 w-full" />
      <Skeleton className="block h-11 w-full" />
      <Skeleton className="block h-11 w-full" />
      <Skeleton className="block h-32 w-full" />
      <Skeleton className="block h-12 w-40" />
    </div>
  );
}

const ArtGeneralEnquiryBody = dynamic(loadArtGeneralEnquiryBody, {
  loading: () => <ArtGeneralEnquiryBodyLoading />,
});

/** Handlers that warm the chunk when someone reaches for the trigger. */
export const ART_GENERAL_ENQUIRY_PRELOAD_PROPS = {
  onPointerEnter: () => void preloadArtGeneralEnquiryBody(),
  onFocus: () => void preloadArtGeneralEnquiryBody(),
  onTouchStart: () => void preloadArtGeneralEnquiryBody(),
};

const INITIAL: ArtGeneralEnquiryState = { status: "idle" };

type Props = {
  defaultTopic?: ArtGeneralEnquiryTopic;
  contextSlug?: string | null;
  contextLabel?: string | null;
  /** Prefill for signed-in visitors; guests start empty. */
  /** Signed-in visitors are offered their Enquiries after sending; guests an account. */
  viewerKind: "authenticated" | "guest";
  contact: ArtEnquiryContact;
  triggerLabel?: string;
  /** The trigger button style; a page's one primary action keeps the default. */
  triggerVariant?: "primary" | "secondary";
  /** Extra trigger classes, e.g. full width beside the primary action. */
  triggerClassName?: string;
  /** Replaces the default button, e.g. with the header's text-sized "Enquire" control. */
  renderTrigger?: (
    open: () => void,
    preloadProps: typeof ART_GENERAL_ENQUIRY_PRELOAD_PROPS,
  ) => ReactNode;
};

/**
 * On a prerendered page the props describe a guest; once the browser has read a signed-in visitor
 * their details are prefilled as on any other page.
 */
function usePageViewerContact(contact: ArtEnquiryContact, viewerKind: Props["viewerKind"]) {
  const viewer = useArtPageViewer()?.viewer;
  if (!viewer) return { contact, viewerKind };
  if (viewer.kind !== "authenticated") return { contact, viewerKind: "guest" as const };
  return {
    contact: {
      name: viewer.displayName ?? "",
      email: viewer.email ?? "",
      phone: viewer.verifiedPhone ?? "",
      signOutHref: viewer.logoutHref,
    },
    viewerKind: "authenticated" as const,
  };
}

/** Figma 614:12257 (desktop panel), 533:9469 (mobile sheet), 616:12737 (sent). */
export function ArtGeneralEnquirySheet({
  defaultTopic = "general",
  contextSlug = null,
  contextLabel = null,
  contact: contactProp,
  triggerLabel = "Send a message",
  triggerVariant = "primary",
  triggerClassName,
  viewerKind: viewerKindProp,
  renderTrigger,
}: Props) {
  const { contact, viewerKind } = usePageViewerContact(contactProp, viewerKindProp);
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState<ArtGeneralEnquiryTopic>(defaultTopic);
  const action = useMemo(() => sendArtGeneralEnquiry.bind(null, contextSlug), [contextSlug]);
  const [state, formAction, pending] = useActionState(action, INITIAL);
  const topicId = useId();
  const sentRef = useRef<HTMLOutputElement>(null);
  const sent = state.status === "sent";

  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);

  return (
    <>
      {renderTrigger ? (
        renderTrigger(() => setOpen(true), ART_GENERAL_ENQUIRY_PRELOAD_PROPS)
      ) : (
        <Button
          variant={triggerVariant}
          size="lg"
          className={cn("w-fit", triggerClassName)}
          type="button"
          onClick={() => setOpen(true)}
          {...ART_GENERAL_ENQUIRY_PRELOAD_PROPS}
          data-testid="art-general-enquire-trigger"
        >
          {triggerLabel}
        </Button>
      )}
      <MarketingSideSheet open={open} onOpenChange={setOpen} title="Send an enquiry">
        {open ? (
          <ArtGeneralEnquiryBody
            state={state}
            formAction={formAction}
            pending={pending}
            contact={contact}
            viewerKind={viewerKind}
            topic={topic}
            onTopicChange={setTopic}
            topicId={topicId}
            contextLabel={contextLabel}
            sentRef={sentRef}
            onClose={() => setOpen(false)}
          />
        ) : null}
      </MarketingSideSheet>
    </>
  );
}
