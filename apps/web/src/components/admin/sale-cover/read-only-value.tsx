import { EmptyValue } from "@auction/staff-ui";

/**
 * For a read-only `TextArea`: grow to the whole value, so a long alt text or subtitle wraps and is
 * read in full instead of being cut off at the box edge. Where `field-sizing` is not supported the
 * box keeps its rows and scrolls.
 */
export const readOnlyTextClass = "min-h-0 field-sizing-content";

/** An empty field in a read-only view: the kit's muted em dash, read as "None". */
export function NoValue() {
  return (
    <p className="text-staff-sm">
      <EmptyValue />
    </p>
  );
}
