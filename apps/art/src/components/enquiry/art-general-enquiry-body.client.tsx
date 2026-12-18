"use client";

import { ArtEnquiryConfirmation } from "@/components/enquiry/art-enquiry-confirmation";
import { ArtEnquiryForm } from "@/components/enquiry/art-enquiry-form.client";
import type { ArtViewerState } from "@/lib/art-viewer-state";
import { toArtEnquiryContact } from "@/lib/enquiry/art-enquiry-contact";
import { buildEnquiryConfirmation } from "@/lib/enquiry/enquiry-confirmation.vm";
import {
  ART_GENERAL_ENQUIRY_TOPICS,
  type ArtGeneralEnquiryTopic,
} from "@/lib/enquiry/general-enquiry-topics";
import type { ArtGeneralEnquiryState } from "@/lib/enquiry/submit-general-enquiry";
import { Label } from "@auction/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@auction/ui/components/select";
import { Notice } from "@auction/ui/lax/notice";
import type { RefObject } from "react";

const MESSAGE_MAX_LENGTH = 4000;

type Props = {
  state: ArtGeneralEnquiryState;
  formAction: (formData: FormData) => void;
  pending: boolean;
  /** Who is enquiring; their contact and what they are offered after sending come from it. */
  viewer: ArtViewerState;
  topic: ArtGeneralEnquiryTopic;
  onTopicChange: (topic: ArtGeneralEnquiryTopic) => void;
  topicId: string;
  contextLabel: string | null;
  sentRef: RefObject<HTMLOutputElement | null>;
  onClose: () => void;
};

/** The general enquiry sheet's contents; loaded when the sheet first opens. */
export function ArtGeneralEnquiryBody({
  state,
  formAction,
  pending,
  viewer,
  topic,
  onTopicChange,
  topicId,
  contextLabel,
  sentRef,
  onClose,
}: Props) {
  const contact = toArtEnquiryContact(viewer);
  const viewerKind = viewer.kind === "authenticated" ? "authenticated" : "guest";
  const topicError = state.status === "invalid" ? state.fieldErrors.topic : undefined;
  return state.status === "sent" ? (
    <div data-testid="art-general-enquire-sent">
      <ArtEnquiryConfirmation
        ref={sentRef}
        vm={buildEnquiryConfirmation({ viewer: { kind: viewerKind }, subject: topic })}
        email={state.email}
        reference={state.reference}
        onClose={onClose}
      />
    </div>
  ) : (
    <div className="flex flex-col gap-6">
      <p className="text-base leading-6 text-on-surface">
        {contextLabel
          ? `Tell us what you would like to know about ${contextLabel}. The gallery team replies within one working day.`
          : "Tell us what you would like to know. The gallery team replies within one working day."}
      </p>
      <ArtEnquiryForm
        action={formAction}
        pending={pending}
        contact={contact}
        serverErrors={state.status === "invalid" ? state.fieldErrors : {}}
        messageRequired
        messageMaxLength={MESSAGE_MAX_LENGTH}
        leading={
          <div className="flex flex-col gap-1">
            <Label htmlFor={topicId} className="text-sm font-normal text-on-surface-variant">
              Topic
            </Label>
            <Select
              name="topic"
              value={topic}
              onValueChange={(value) => onTopicChange(value as ArtGeneralEnquiryTopic)}
            >
              <SelectTrigger
                id={topicId}
                variant="underline"
                className="min-h-11"
                aria-invalid={topicError ? true : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ART_GENERAL_ENQUIRY_TOPICS.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {topicError ? <p className="text-xs text-error">{topicError}</p> : null}
          </div>
        }
        notice={
          state.status === "error" ? <Notice tone="danger" alert title={state.message} /> : null
        }
      />
    </div>
  );
}
