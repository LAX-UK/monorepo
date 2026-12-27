import { PageNotFound } from "@/components/not-found/page-not-found";
import { MAIN_ID } from "@auction/ui/lax/skip-link";

/**
 * The 404 for a `notFound()` no nearer boundary catches. It renders in the root layout, without
 * the public site's header, so it brings its own main landmark and starts at the top.
 */
export default function NotFound() {
  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <PageNotFound kind="page" belowSiteHeader={false} />
    </main>
  );
}
