import { PageNotFound } from "@/components/not-found/page-not-found";
import { MAIN_ID } from "@auction/ui/lax/skip-link";

/** The 404 under the focused task pages: the family not-found page, with Sign in first. */
export default function TaskNotFound() {
  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <PageNotFound kind="task" belowSiteHeader={false} />
    </main>
  );
}
