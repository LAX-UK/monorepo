import { PageNotFound } from "@/components/not-found/page-not-found";

/**
 * The 404 for a `notFound()` no nearer boundary catches. It renders in the root layout, without
 * the public site's header, so it brings its own main landmark and starts at the top.
 */
export default function NotFound() {
  return (
    <main id="main-content">
      <PageNotFound kind="page" belowSiteHeader={false} />
    </main>
  );
}
