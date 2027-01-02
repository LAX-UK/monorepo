import { EditorialEditorPage } from "@/components/editorial/editorial-editor-page";
import { RecordTrailProvider } from "@/components/records/record-trail.client";
import { EDITORIAL_ENTITIES, parseEditorialEntityKind } from "@/lib/editorial-entities";
import { isUuid } from "@/lib/editorial-entity-forms";
import { loadRecordTrail } from "@/server/application/load-record-trail";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

type Params = Promise<{ kind: string; id: string }>;

const RECORD_KIND = {
  exhibitions: "exhibition",
  stories: "story",
  venues: "venue",
  pages: "page",
} as const;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const kind = parseEditorialEntityKind((await params).kind);
  return { title: kind ? `Edit ${EDITORIAL_ENTITIES[kind].singular}` : "Editorial" };
}

export default async function EditEditorialItemPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { kind: rawKind, id } = await params;
  const kind = parseEditorialEntityKind(rawKind);
  if (!kind || !isUuid(id)) notFound();
  const trail = await loadRecordTrail(RECORD_KIND[kind], id, searchParams);
  return (
    <RecordTrailProvider trail={trail}>
      <EditorialEditorPage kind={kind} id={id} />
    </RecordTrailProvider>
  );
}
