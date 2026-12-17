/** Plain values behind `FileDropzone` (no "use client"), so server code can re-check files. */

export type FileRejection = {
  file: File;
  reason: "type" | "size" | "count";
};

/** Whether a file matches an input-style `accept` list. An empty list accepts everything. */
export function fileMatchesAccept(file: File, accept: string | undefined): boolean {
  const rules = (accept ?? "")
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean);
  if (rules.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return rules.some((rule) => {
    if (rule.startsWith(".")) return name.endsWith(rule);
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1));
    return type === rule;
  });
}

/** "10 MB", "512 KB": the limit in words, for the caller's hint and the rejection message. */
export function formatFileLimit(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${Number((bytes / (1024 * 1024)).toFixed(1))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Sorts files into those that pass the limits and those that do not. */
export function checkFiles(
  files: readonly File[],
  limits: {
    accept?: string | undefined;
    maxSize?: number | undefined;
    maxFiles?: number | undefined;
  },
): { accepted: File[]; rejected: FileRejection[] } {
  const accepted: File[] = [];
  const rejected: FileRejection[] = [];
  for (const file of files) {
    if (!fileMatchesAccept(file, limits.accept)) rejected.push({ file, reason: "type" });
    else if (limits.maxSize !== undefined && file.size > limits.maxSize)
      rejected.push({ file, reason: "size" });
    else if (limits.maxFiles !== undefined && accepted.length >= limits.maxFiles)
      rejected.push({ file, reason: "count" });
    else accepted.push(file);
  }
  return { accepted, rejected };
}
