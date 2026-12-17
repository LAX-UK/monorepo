"use client";

import { Upload } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { type FileRejection, checkFiles, formatFileLimit } from "./file-dropzone-limits.js";
import { FilePickerButton, type FilePickerButtonProps } from "./file-picker-button.js";

export type FileDropzoneProps = {
  /** Called with the files that passed `accept`, `maxSize` and `maxFiles`, from a drop or the button. */
  onFiles: (files: File[]) => void;
  /** Called with the files that did not pass, and why. */
  onReject?: (rejections: FileRejection[]) => void;
  /** Accepted media types and extensions, as for a file input: "application/pdf,.jpg,image/*". */
  accept?: string;
  multiple?: boolean;
  /** Largest file, in bytes. */
  maxSize?: number;
  /** Most files in one choice (only with `multiple`). */
  maxFiles?: number;
  disabled?: boolean;
  /** Why it is off; shown in the button's tooltip and stops drops and the chooser. */
  disabledReason?: string;
  /** A failure from the caller (an upload that did not go through). Wins over a rejection. */
  error?: string;
  /** The drop prompt: "Drop files here". */
  prompt?: React.ReactNode;
  /** The button's label: "Choose files". */
  buttonLabel?: React.ReactNode;
  /** The limits in words: "PDF or JPG, up to 10 MB". Read with the button. */
  hint?: React.ReactNode;
  buttonProps?: Pick<FilePickerButtonProps, "variant" | "size">;
  className?: string;
};

function rejectionMessage(
  rejected: readonly FileRejection[],
  maxSize: number | undefined,
  maxFiles: number | undefined,
): string {
  const first = rejected[0];
  if (!first) return "";
  const more = rejected.length > 1 ? ` and ${rejected.length - 1} more were not added` : "";
  if (first.reason === "size" && maxSize !== undefined)
    return `${first.file.name} is over ${formatFileLimit(maxSize)}${more}`;
  if (first.reason === "count" && maxFiles !== undefined)
    return `Add up to ${maxFiles} ${maxFiles === 1 ? "file" : "files"} at a time`;
  return `${first.file.name} is not a file type we accept${more}`;
}

type DropzoneState = "idle" | "drag-over" | "disabled" | "error";

/**
 * A drop area over `FilePickerButton`. Dragging files onto it adds them; the button inside is the
 * keyboard and screen-reader path (focus it, press Enter or Space), so the area itself takes no
 * focus and has no role. `accept`, `maxSize` and `maxFiles` apply to drops and to the button;
 * files that fail are named in the error line and handed to `onReject`.
 * States on `data-state`: `idle`, `drag-over`, `disabled`, `error`.
 */
export function FileDropzone({
  onFiles,
  onReject,
  accept,
  multiple = false,
  maxSize,
  maxFiles,
  disabled,
  disabledReason,
  error,
  prompt = "Drop files here",
  buttonLabel = "Choose files",
  hint,
  buttonProps,
  className,
}: FileDropzoneProps) {
  const id = React.useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const [dragging, setDragging] = React.useState(false);
  const [rejectedText, setRejectedText] = React.useState("");
  // Bumped on every rejection, so the same message dropped twice is a new node and is read again.
  const [rejectionCount, setRejectionCount] = React.useState(0);
  const blocked = Boolean(disabled) || Boolean(disabledReason);
  // An empty `error` is no error: it must not hide a real rejection.
  const message = error || rejectedText;
  const state: DropzoneState = blocked
    ? "disabled"
    : dragging
      ? "drag-over"
      : message
        ? "error"
        : "idle";
  const limit = multiple ? maxFiles : 1;

  function receive(files: File[]) {
    if (blocked || files.length === 0) return;
    const { accepted, rejected } = checkFiles(files, { accept, maxSize, maxFiles: limit });
    setRejectedText(rejectionMessage(rejected, maxSize, limit));
    if (rejected.length > 0) setRejectionCount((count) => count + 1);
    if (rejected.length > 0) onReject?.(rejected);
    if (accepted.length > 0) onFiles(accepted);
  }

  function hasFiles(event: React.DragEvent) {
    return [...event.dataTransfer.types].includes("Files");
  }

  return (
    <div
      data-file-dropzone=""
      data-state={state}
      className={cn(
        "flex flex-col items-center gap-2 rounded-lax-card border border-dashed px-4 py-6 text-center transition-colors",
        state === "idle" && "border-lax-control-edge bg-lax-surface",
        state === "drag-over" && "border-lax-focus bg-lax-selected border-solid",
        state === "disabled" &&
          "border-lax-disabled-border bg-lax-disabled-bg text-lax-disabled-fg",
        state === "error" && "border-lax-danger bg-lax-surface",
        className,
      )}
      onDragEnter={(event) => {
        if (blocked || !hasFiles(event)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (blocked || !hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        receive([...event.dataTransfer.files]);
      }}
    >
      <Upload
        aria-hidden
        className={cn("size-5", blocked ? "text-lax-disabled-fg" : "text-lax-muted")}
        strokeWidth={1.75}
      />
      <p className={cn("text-lax-14", blocked ? "text-lax-disabled-fg" : "text-lax-fg")}>
        {state === "drag-over" ? "Release to add" : prompt}
      </p>
      <FilePickerButton
        variant="secondary"
        {...buttonProps}
        onFiles={receive}
        {...(accept ? { accept } : {})}
        multiple={multiple}
        {...(disabled ? { disabled } : {})}
        {...(disabledReason ? { disabledReason } : {})}
        aria-describedby={
          [hint ? hintId : "", message ? errorId : ""].filter(Boolean).join(" ") || undefined
        }
      >
        {buttonLabel}
      </FilePickerButton>
      {hint ? (
        <p id={hintId} className="text-lax-12 text-lax-muted">
          {hint}
        </p>
      ) : null}
      {/* Always rendered, so a screen reader hears the text arrive. Empty, it is visually hidden
          (not `display: none`, which drops the region from the accessibility tree) and out of the
          flex gap. */}
      <p
        id={errorId}
        aria-live="polite"
        aria-atomic="true"
        className={cn("text-lax-12 text-lax-danger", message ? "" : "sr-only")}
      >
        {message ? <span key={error ? "error" : rejectionCount}>{message}</span> : null}
      </p>
    </div>
  );
}
