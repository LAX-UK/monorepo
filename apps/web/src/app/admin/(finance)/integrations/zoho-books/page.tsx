import { BooksConnectionCard } from "@/components/admin/finance/books-connection-card";
import { StaffBreadcrumbs } from "@/components/admin/staff/staff-breadcrumbs";
import {
  connectBooksAction,
  disconnectBooksAction,
} from "@/lib/actions/admin/admin-books-connection";
import { booksCallbackNotice } from "@/lib/admin/finance/books-callback-error";
import { loadBooksManagementCardModel } from "@/lib/admin/finance/load-books-connection";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { Notice, PageHeader } from "@auction/staff-ui";
import type { Metadata } from "next";

const DESCRIPTION =
  "Link each company to its Zoho Books organisation. Its invoices, payments and credit notes go to the one connected here.";

export const metadata: Metadata = metadataForPrivate("Zoho Books", DESCRIPTION);

/**
 * Finance › Zoho Books: the one place either company's Books connection is made or
 * removed, and where a stored connection that belongs to no company is cleared. It holds no
 * accounting documents or money; those are on Finance › Accounting, one company per staff app.
 */
export default async function AdminZohoBooksPage({
  searchParams,
}: {
  searchParams: Promise<{ books?: string | string[] }>;
}) {
  const sp = await searchParams;
  const model = await loadBooksManagementCardModel();
  const notice = booksCallbackNotice(typeof sp.books === "string" ? sp.books : undefined);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        breadcrumbs={
          <StaffBreadcrumbs
            items={[{ label: "Finance", href: "/admin/finance" }, { label: "Zoho Books" }]}
          />
        }
        title="Zoho Books"
        description={DESCRIPTION}
      />
      {notice ? (
        <Notice tone={notice.tone === "success" ? "success" : "danger"} title={notice.text} />
      ) : null}
      <BooksConnectionCard
        model={model}
        connectAction={connectBooksAction}
        disconnectAction={disconnectBooksAction}
      />
    </div>
  );
}
