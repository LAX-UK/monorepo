import { PageNotFound } from "@/components/not-found/page-not-found";

/** The 404 under the focused task pages: the family not-found page, with Sign in first. */
export default function TaskNotFound() {
  return (
    <main id="main-content">
      <PageNotFound kind="task" belowSiteHeader={false} />
    </main>
  );
}
