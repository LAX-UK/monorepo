"use client";

import { REPLY_COPY } from "@/lib/admin/enquiries/enquiry-reply-copy";
import type { ReplyPreview } from "@/lib/admin/enquiries/enquiry-reply-preview";
import type { EnquiryReplySegment } from "@auction/domain";
import { Fragment } from "react";

/** Lines with their breaks kept; a link shows underlined but is not a link: this is read only. */
function Lines({ lines }: { lines: EnquiryReplySegment[][] }) {
  return (
    <>
      {lines.map((line, index) => (
        // The lines never reorder: they are rendered once from fixed text.
        // biome-ignore lint/suspicious/noArrayIndexKey: static, ordered lines
        <Fragment key={index}>
          {index > 0 ? <br /> : null}
          {line.map((part, at) =>
            part.kind === "link" ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: static, ordered parts
              <span key={at} className="underline">
                {part.url}
              </span>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: static, ordered parts
              <Fragment key={at}>{part.text}</Fragment>
            ),
          )}
        </Fragment>
      ))}
    </>
  );
}

/**
 * The email body as the client will read it: greeting, the staff text, the signature and the quote
 * of their last message. Read only, built by the email's own rules.
 */
export function ReplyPreviewPanel({
  id,
  preview,
  subject,
}: {
  id: string;
  preview: ReplyPreview;
  subject: string;
}) {
  return (
    <section
      id={id}
      aria-label={REPLY_COPY.previewTitle}
      data-reply-preview
      className="flex flex-col gap-3 rounded-staff-md border border-staff-line bg-staff-sunken px-4 py-3 text-staff-md leading-[22px] text-staff-fg"
    >
      <p className="text-staff-sm text-staff-muted">
        <span className="font-medium text-staff-fg">{REPLY_COPY.previewSubject}</span> {subject}
      </p>
      <p>{preview.greeting}</p>
      <p className="break-words">
        <Lines lines={preview.body} />
      </p>
      <p>
        {preview.signature[0]}
        <br />
        {preview.signature[1]}
      </p>
      {preview.quote ? (
        <div className="border-t border-staff-line pt-3">
          <p className="mb-1.5 text-staff-sm text-staff-muted">{preview.quote.intro}</p>
          <p className="break-words border-l-[3px] border-staff-line-strong pl-3 text-staff-sm text-staff-muted">
            <Lines lines={preview.quote.text} />
          </p>
        </div>
      ) : null}
      <p className="text-staff-xs text-staff-muted">{REPLY_COPY.previewNote}</p>
    </section>
  );
}
