import Link from "next/link";

/**
 * Home / Department, for inside a page title. It takes the colour of the title (white on a photo,
 * the page's grey on the mat or plain) and its alignment, which a standalone breadcrumb cannot.
 */
export function DepartmentBreadcrumb({ department }: { department: string }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="m-0 inline-flex list-none flex-wrap items-center gap-1.5 p-0">
        <li>
          <Link href="/" className="rounded-sm underline-offset-4 hover:underline">
            Home
          </Link>
        </li>
        <li aria-hidden>/</li>
        <li aria-current="page">{department}</li>
      </ol>
    </nav>
  );
}
