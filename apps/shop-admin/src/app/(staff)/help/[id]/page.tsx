import { HelpArticleEditorPage } from "@/components/help/help-article-editor-page";
import { RecordTrailProvider } from "@/components/records/record-trail.client";
import { isUuid } from "@/lib/editorial-entity-forms";
import { loadRecordTrail } from "@/server/application/load-record-trail";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Edit question" };

export default async function EditHelpQuestionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const trail = await loadRecordTrail("question", id, searchParams);
  return (
    <RecordTrailProvider trail={trail}>
      <HelpArticleEditorPage id={id} categoryId={null} />
    </RecordTrailProvider>
  );
}
