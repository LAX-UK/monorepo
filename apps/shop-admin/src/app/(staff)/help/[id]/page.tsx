import { HelpArticleEditorPage } from "@/components/help/help-article-editor-page";
import { RecordLoading } from "@/components/loading/record-loading";
import { isUuid } from "@/lib/editorial-entity-forms";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Edit question" };

export default function EditHelpQuestionPage(props: Parameters<typeof EditHelpQuestionBody>[0]) {
  return (
    <Suspense fallback={<RecordLoading withRail={false} />}>
      <EditHelpQuestionBody {...props} />
    </Suspense>
  );
}

async function EditHelpQuestionBody({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  return <HelpArticleEditorPage id={id} categoryId={null} />;
}
