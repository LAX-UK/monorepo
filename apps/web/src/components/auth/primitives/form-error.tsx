import { Notice } from "@auction/ui/lax/notice";

/** A form-level failure from the server, announced at once. */
export function FormBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return <Notice tone="danger" alert aria-live="assertive" title={message} />;
}
