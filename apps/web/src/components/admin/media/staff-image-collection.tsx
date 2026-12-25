"use client";

import { MediaImage } from "@/components/ui/media-image";
import { type UploadGalleryItem, useUploadGallery } from "@/lib/forms/image/use-upload-gallery";
import {
  type CatalogImageUploadKind,
  catalogImageAccept,
  getCatalogImagePolicy,
} from "@/lib/upload/upload-policies.client";
import {
  Field,
  FileDropzone,
  MediaGrid,
  TextInput,
  UploadQueue,
  type UploadQueueItem,
} from "@auction/staff-ui";
import { useMemo } from "react";

export type StaffImageEntry = { key: string; alt?: string };

type Props = {
  kind: CatalogImageUploadKind;
  value: readonly StaffImageEntry[];
  onChange: (next: StaffImageEntry[]) => void;
  /** What one image is called, in lower case: "photo", "cover image". */
  noun: string;
  /** The first image's role, shown on it: "Cover". */
  primaryLabel?: string;
  /** The drop area's action: "Upload photos". */
  uploadLabel: string;
  maxFiles?: number;
  disabled?: boolean;
  /** Each image gets an alt text field under it. */
  withAlt?: boolean;
  /** Signed preview URLs for keys that cannot be shown directly. */
  previewUrlByKey?: Record<string, string>;
};

function toQueueItem(item: UploadGalleryItem): UploadQueueItem | null {
  if (item.status === "done") return null;
  return {
    id: item.id,
    name: item.fileName,
    status:
      item.status === "error" ? "error" : item.status === "validating" ? "processing" : "uploading",
    ...(item.progress !== undefined ? { progress: item.progress } : {}),
    ...(item.status === "error" && item.message ? { error: item.message } : {}),
    ...(item.retryable === false ? { retryable: false } : {}),
  };
}

function sizeLimit(kind: CatalogImageUploadKind): string {
  return `${Math.round(getCatalogImagePolicy(kind).maxBytes / 1024 / 1024)} MB`;
}

/** Places left once the files already placed are counted. */
function remainingSlots(maxFiles: number, placed: number): number {
  return Math.max(0, maxFiles - placed);
}

/**
 * How many more files the field can take right now: the places left, less the files already on
 * their way. The picker lock and the hint both read this one number.
 */
export function freeSlots(maxFiles: number, placed: number, inFlight: number): number {
  return Math.max(0, remainingSlots(maxFiles, placed) - inFlight);
}

/** The drop area's hint, from the same free-slot count the picker lock uses. */
export function imageCollectionHint({
  maxFiles,
  placed,
  inFlight,
  formats,
  sizeLimit,
}: {
  maxFiles: number;
  placed: number;
  inFlight: number;
  formats: string;
  sizeLimit: string;
}): string {
  const remaining = remainingSlots(maxFiles, placed);
  const free = freeSlots(maxFiles, placed, inFlight);
  if (remaining === 0) {
    return maxFiles === 1
      ? "Remove the image to upload another."
      : `${maxFiles} is the most. Remove one to add another.`;
  }
  if (free === 0) return "Uploading…";
  if (placed === 0) {
    return maxFiles === 1
      ? `${formats}, up to ${sizeLimit}.`
      : `${formats}, up to ${sizeLimit} each. Up to ${free} ${free === 1 ? "file" : "files"}.`;
  }
  return `${formats}, up to ${sizeLimit} each. ${free} more can be added.`;
}

/**
 * An ordered set of uploaded images on the kit: drop or browse to add, each file's progress and
 * any failure with a retry, then tiles to reorder (drag, arrow keys or the tile's menu) and
 * remove. The first image is the primary one. Optional alt text sits under each tile.
 */
export function StaffImageCollection({
  kind,
  value,
  onChange,
  noun,
  primaryLabel,
  uploadLabel,
  maxFiles = 20,
  disabled = false,
  withAlt = false,
  previewUrlByKey = {},
}: Props) {
  const keys = useMemo(() => value.map((entry) => entry.key), [value]);
  const { items, uploadFiles, retry, dismiss } = useUploadGallery({
    kind,
    value: keys,
    maxFiles,
    onChange: (nextKeys) => {
      const existing = new Map(value.map((entry) => [entry.key, entry]));
      onChange(nextKeys.map((key) => existing.get(key) ?? { key, alt: "" }));
    },
  });

  // The same file can appear twice; its position among equals keeps tile ids stable.
  const tiles = useMemo(() => {
    const seen = new Map<string, number>();
    return value.map((entry) => {
      const n = seen.get(entry.key) ?? 0;
      seen.set(entry.key, n + 1);
      return { ...entry, id: `${entry.key}::${n}` };
    });
  }, [value]);

  const queue = items.map(toQueueItem).filter((item): item is UploadQueueItem => item !== null);
  // Files still uploading will take places too, so they count against the limit: a one-image
  // field cannot start a second file while the first is on its way.
  const inFlight = items.filter(
    (item) => item.status === "uploading" || item.status === "validating",
  ).length;
  const free = freeSlots(maxFiles, value.length, inFlight);
  const hint = imageCollectionHint({
    maxFiles,
    placed: value.length,
    inFlight,
    formats: getCatalogImagePolicy(kind).accept.includes("video")
      ? "Images or video"
      : "JPEG, PNG or WebP",
    sizeLimit: sizeLimit(kind),
  });

  return (
    <div className="flex flex-col gap-3">
      {tiles.length > 0 ? (
        <MediaGrid
          items={tiles}
          noun={noun}
          {...(primaryLabel ? { primaryLabel } : {})}
          disabled={disabled}
          renderPreview={(tile, index) => (
            <MediaImage
              src={previewUrlByKey[tile.key] ?? tile.key}
              alt={tile.alt?.trim() || `${noun} ${index + 1}`}
              label={`${noun} ${index + 1}`}
              imgClassName="size-full object-cover"
              sizes="240px"
            />
          )}
          {...(withAlt
            ? {
                renderDetails: (tile: (typeof tiles)[number], index: number) => (
                  <Field label="Alt text" optional disabled={disabled}>
                    <TextInput
                      size="sm"
                      aria-label={`Alt text for ${noun} ${index + 1}`}
                      value={tile.alt ?? ""}
                      maxLength={500}
                      disabled={disabled}
                      onChange={(event) =>
                        onChange(
                          value.map((entry, i) =>
                            i === index ? { ...entry, alt: event.target.value } : entry,
                          ),
                        )
                      }
                    />
                  </Field>
                ),
              }
            : {})}
          onMove={(from, to) => {
            const next = [...value];
            const [moved] = next.splice(from, 1);
            if (!moved) return;
            next.splice(to, 0, moved);
            onChange(next);
          }}
          onRemove={(index) => onChange(value.filter((_, i) => i !== index))}
        />
      ) : null}
      {queue.length > 0 ? (
        <UploadQueue
          items={queue}
          disabled={disabled || free === 0}
          onRetry={(id) => void retry(id)}
          onDismiss={dismiss}
        />
      ) : null}
      <FileDropzone
        label={uploadLabel}
        accept={catalogImageAccept(kind)}
        multiple={maxFiles > 1}
        disabled={disabled || free === 0}
        compact={tiles.length > 0}
        hint={hint}
        onFiles={(files) => void uploadFiles(files)}
      />
    </div>
  );
}
