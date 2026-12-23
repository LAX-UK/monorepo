"use client";

import { CodeRegistryDialog } from "@/components/from-zoho/code-registry-dialog.client";
import { FROM_ZOHO_TITLE, useQueueFrame } from "@/components/from-zoho/use-queue-frame.client";
import {
  CODE_REGISTRY_ADD_LABEL,
  CODE_REGISTRY_DESCRIPTION,
  CODE_REGISTRY_EMPTY,
  CODE_REGISTRY_KINDS,
  CODE_REGISTRY_KIND_LABEL,
  type CodeRegistryKind,
  type CodeRegistryRow,
  codeRegistryRows,
  searchCodeRegistryRows,
} from "@/server/domain/code-registry.vm";
import { type ZohoQueueQuery, zohoQueueHref } from "@/server/domain/zoho-register.vm";
import type { AdminCodeRegistry, AdminRegisterCounts } from "@auction/shop-contracts";
import {
  CopyableId,
  type DataColumn,
  ListPage,
  PrimaryCell,
  SegmentedControl,
  StaffButton,
  StaffDate,
  TableSearch,
  searchChipLabel,
  useStaffCan,
} from "@auction/staff-ui";
import { Plus } from "@auction/staff-ui/icons";
import { useMemo, useState } from "react";

const MANAGE = "artwork_code_registry.manage";

const codeCell = (row: CodeRegistryRow) => (
  <span className="font-mono text-staff-sm font-medium tabular-nums">{row.code}</span>
);

const addedColumn: DataColumn<CodeRegistryRow> = {
  id: "added",
  header: "Added",
  width: "140px",
  hideBelow: "md",
  mobile: "meta",
  truncate: false,
  cell: (row) => <StaffDate value={row.addedAt} withYear />,
};

const COLUMNS: Record<CodeRegistryKind, DataColumn<CodeRegistryRow>[]> = {
  artists: [
    { id: "code", header: "Code", width: "96px", mobile: "badge", cell: codeCell },
    {
      id: "name",
      header: "Artist",
      mobile: "title",
      cell: (row) => <PrimaryCell>{row.name}</PrimaryCell>,
    },
    {
      id: "zoho",
      header: "Zoho artist",
      width: "220px",
      hideBelow: "lg",
      truncate: false,
      cell: (row) =>
        row.kind === "artists" ? (
          <CopyableId value={row.zohoArtistId} label="Zoho artist ID" />
        ) : null,
    },
    addedColumn,
  ],
  collections: [
    { id: "code", header: "Code", width: "96px", mobile: "badge", cell: codeCell },
    {
      id: "name",
      header: "Collection",
      mobile: "title",
      cell: (row) => (
        <PrimaryCell
          secondary={
            row.kind === "collections" ? `${row.artistName} (${row.artistCode})` : undefined
          }
        >
          {row.name}
        </PrimaryCell>
      ),
    },
    addedColumn,
  ],
  makers: [
    { id: "code", header: "Code", width: "96px", mobile: "badge", cell: codeCell },
    {
      id: "name",
      header: "Maker",
      mobile: "title",
      cell: (row) => <PrimaryCell>{row.name}</PrimaryCell>,
    },
    addedColumn,
  ],
};

/**
 * From Zoho › Codes: LAX's artist, collection and maker code registries (design
 * zoho-catalogue-master 10.2), one at a time. Anyone who can open From Zoho reads them; an
 * Administrator adds a code, with a recent sign-in. There is no edit, rename or remove, and no
 * row actions: a code is fixed once stock codes may be issued under it, so rows open nothing.
 */
export function CodeRegistryList({
  query,
  counts,
  unlinked = 0,
  kind,
  registry,
}: {
  query: ZohoQueueQuery;
  counts: AdminRegisterCounts;
  unlinked?: number;
  kind: CodeRegistryKind;
  registry: AdminCodeRegistry;
}) {
  const { pending, ListLink, navigate, views } = useQueueFrame(query, counts, unlinked);
  const canManage = useStaffCan(MANAGE);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const all = useMemo(() => codeRegistryRows(registry, kind), [registry, kind]);
  const rows = useMemo(() => searchCodeRegistryRows(all, search), [all, search]);
  const searching = search.trim() !== "";
  const empty = CODE_REGISTRY_EMPTY[kind];
  const noun = CODE_REGISTRY_KIND_LABEL[kind].toLowerCase();
  // A collection needs an artist with a code; until there is one, there is nothing to add it to.
  const blocked =
    kind === "collections" && registry.artists.length === 0
      ? "Add an artist code first."
      : kind === "artists" && registry.uncodedArtists.length === 0
        ? "Every artist from Zoho has a code."
        : undefined;

  const addButton = (variant: "primary" | "secondary") => (
    <StaffButton
      variant={variant}
      requires={MANAGE}
      edits
      icon={<Plus aria-hidden />}
      {...(blocked ? { disabledReason: blocked } : {})}
      onClick={() => setAdding(true)}
    >
      {CODE_REGISTRY_ADD_LABEL[kind]}
    </StaffButton>
  );

  return (
    <>
      <ListPage<CodeRegistryRow>
        title={FROM_ZOHO_TITLE}
        description={CODE_REGISTRY_DESCRIPTION}
        Link={ListLink}
        listKey={`from-zoho-codes-${kind}`}
        editRequires={MANAGE}
        primaryAction={addButton("primary")}
        views={views}
        filters={
          <SegmentedControl<CodeRegistryKind>
            label="Registry"
            value={kind}
            options={CODE_REGISTRY_KINDS.map((value) => ({
              value,
              label: CODE_REGISTRY_KIND_LABEL[value],
            }))}
            onValueChange={(next) =>
              navigate(zohoQueueHref(query, { codes: next === "artists" ? null : next }))
            }
          />
        }
        search={
          <TableSearch
            fullWidth
            live
            value={search}
            onSearch={setSearch}
            label={`Search ${noun}`}
            placeholder="Search by code or name"
          />
        }
        activeFilters={
          searching
            ? [{ id: "q", label: searchChipLabel(search), onRemove: () => setSearch("") }]
            : []
        }
        onClearFilters={() => setSearch("")}
        loading={pending}
        filtered={searching}
        resultCount={`${rows.length} ${rows.length === 1 ? noun.replace(/s$/, "") : noun}`}
        empty={{
          illustration: "plinth",
          title: empty.title,
          description: canManage ? empty.canAdd : empty.cannotAdd,
          action: addButton("secondary"),
        }}
        noResults={{ noun }}
        table={{
          label: `${CODE_REGISTRY_KIND_LABEL[kind]} codes`,
          columns: COLUMNS[kind],
          data: rows,
          getRowId: (row) => row.id,
          defaultDensity: "comfortable",
        }}
      />
      {adding ? (
        <CodeRegistryDialog kind={kind} registry={registry} onClose={() => setAdding(false)} />
      ) : null}
    </>
  );
}
