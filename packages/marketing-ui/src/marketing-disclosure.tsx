import type { ReactNode } from "react";

/**
 * A native `details` with its `summary`, no script (docs/design/motion-coverage.md, MC3). A closed
 * panel stays in the page HTML, page search opens it, and the kit's motion.css fades it in
 * (`data-slot="disclosure"`). The caller draws the summary's content and the panel's body, so each
 * product keeps its own look; the two class names carry that look. Members of a group that share a
 * `name` open one at a time.
 */
export function MarketingDisclosure({
  summary,
  children,
  name,
  className,
  summaryClassName,
}: {
  summary: ReactNode;
  children: ReactNode;
  name?: string;
  className?: string;
  summaryClassName?: string;
}) {
  return (
    <details data-slot="disclosure" className={className} {...(name ? { name } : {})}>
      <summary
        className={`list-none marker:content-none [&::-webkit-details-marker]:hidden ${summaryClassName ?? ""}`}
      >
        {summary}
      </summary>
      {children}
    </details>
  );
}
