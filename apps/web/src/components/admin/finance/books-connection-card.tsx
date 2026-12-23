"use client";

import {
  BOOKS_INTEGRATION_LABEL,
  BOOKS_NO_PERMISSION_COPY,
  type BooksCardModel,
  type BooksEntityRow,
  type BooksOrphanRow,
} from "@/lib/admin/finance/books-connection.vm";
import {
  ConfirmActionDialog,
  Field,
  type KeyValueItem,
  KeyValueList,
  Notice,
  type OverflowAction,
  OverflowMenu,
  RelativeTime,
  Section,
  StaffButton,
  StatusBadge,
  TextInput,
  TextLink,
  ViewOnlyBadge,
  formatStaffDateTime,
} from "@auction/staff-ui";
import { Unplug } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";

type Props = {
  model: BooksCardModel;
  /** Only where connections can be changed (a card that reports status needs neither). */
  connectAction?: ((formData: FormData) => Promise<void>) | undefined;
  disconnectAction?: ((formData: FormData) => Promise<void>) | undefined;
};

const noAction = async () => {};

const when = (iso: string | null) => (iso ? formatStaffDateTime(iso) : null);

function detailsFor(row: BooksEntityRow): KeyValueItem[] {
  return [
    ...(row.organisationId
      ? [
          { label: "Organisation", value: row.organisationName ?? "Name not recorded" },
          {
            label: "Organisation ID",
            value: row.organisationId,
            copyValue: row.organisationId,
          },
        ]
      : []),
    { label: "Connected by", value: row.connectedBy },
    { label: "Connected", value: when(row.connectedAt) },
    {
      label: "Last refresh",
      value: row.lastRefreshedAt ? <RelativeTime value={row.lastRefreshedAt} /> : null,
    },
  ];
}

/**
 * The connect form: the organisation id to authorise, then Zoho. Sends the person to Zoho, so a
 * stale sign-in is met first (the action asks them to confirm it is them).
 */
function ConnectForm({
  row,
  action,
  reconnect,
}: {
  row: BooksEntityRow;
  action: Props["connectAction"];
  reconnect: boolean;
}) {
  const id = useId();
  if (reconnect) {
    return (
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="entity" value={row.entity} />
        <input type="hidden" name="organizationId" value={row.organisationId ?? ""} />
        <StaffButton type="submit" variant="primary">
          Reconnect Books
        </StaffButton>
        <p className="text-staff-xs text-staff-muted">
          To connect a different organisation, disconnect this one first.
        </p>
      </form>
    );
  }
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="entity" value={row.entity} />
      <div className="w-full max-w-64">
        <Field
          id={id}
          label="Books organisation ID"
          description="Zoho Books › Settings › Organisation profile."
        >
          <TextInput
            name="organizationId"
            inputMode="numeric"
            pattern="[1-9][0-9]{5,20}"
            required
            autoComplete="off"
            defaultValue=""
          />
        </Field>
      </div>
      <StaffButton type="submit" variant="secondary">
        Connect Books
      </StaffButton>
    </form>
  );
}

function EntityRow({
  row,
  canManage,
  configured,
  connectAction = noAction,
  disconnectAction = noAction,
}: { row: BooksEntityRow; canManage: boolean; configured: boolean } & Omit<Props, "model">) {
  const disconnectForm = useRef<HTMLFormElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [disconnecting, startDisconnect] = useTransition();
  const connected = row.state !== "not_connected";
  const overflow: OverflowAction[] =
    canManage && connected
      ? [
          {
            id: "disconnect",
            label: "Disconnect Books",
            icon: Unplug,
            tone: "danger",
            onSelect: () => setConfirming(true),
          },
        ]
      : [];

  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-nowrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h3 className="font-staff text-staff-sm font-semibold text-staff-fg">{row.title}</h3>
          <StatusBadge tone={row.badge.tone}>{row.badge.label}</StatusBadge>
        </div>
        {overflow.length > 0 ? (
          <div className="shrink-0">
            <OverflowMenu actions={overflow} label={`More actions for ${row.title}`} />
          </div>
        ) : null}
      </div>

      {row.problem ? (
        <Notice tone="danger" title={`${row.problem} Reconnect so documents can be sent again.`} />
      ) : null}

      {connected ? <KeyValueList items={detailsFor(row)} columns={2} /> : null}

      {canManage && configured && row.state !== "connected" ? (
        <ConnectForm row={row} action={connectAction} reconnect={connected} />
      ) : null}

      {canManage && connected ? (
        <>
          <form ref={disconnectForm} action={disconnectAction} hidden>
            <input type="hidden" name="organizationId" value={row.organisationId ?? ""} />
          </form>
          <ConfirmActionDialog
            open={confirming}
            onOpenChange={(open) => {
              if (!disconnecting) setConfirming(open);
            }}
            title="Disconnect Books?"
            description={`Documents for ${row.title} stop reaching Books until it is connected again. This removes the saved sign-in only; you can also revoke access in Zoho.`}
            confirmLabel="Disconnect Books"
            cancelLabel="Keep connected"
            tone="danger"
            loading={disconnecting}
            onConfirm={() => startDisconnect(() => disconnectForm.current?.requestSubmit())}
          />
        </>
      ) : null}
    </div>
  );
}

/**
 * A stored connection that belongs to no company (or shares one): shown so it can be removed.
 * Nothing is sent to it.
 */
function OrphanRowView({
  orphan,
  canManage,
  disconnectAction = noAction,
}: { orphan: BooksOrphanRow; canManage: boolean } & Pick<Props, "disconnectAction">) {
  const disconnectForm = useRef<HTMLFormElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [disconnecting, startDisconnect] = useTransition();
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-nowrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-staff text-staff-sm font-semibold text-staff-fg">
              {orphan.organisationName ?? "Name not recorded"}
            </h3>
            <StatusBadge tone="warning">Not in use</StatusBadge>
          </div>
          <p className="text-staff-xs text-staff-muted">{orphan.reason}</p>
        </div>
        {canManage ? (
          <StaffButton
            type="button"
            variant="secondary"
            size="sm"
            className="shrink-0"
            onClick={() => setConfirming(true)}
          >
            Disconnect
          </StaffButton>
        ) : null}
      </div>
      <KeyValueList
        columns={2}
        items={[
          {
            label: "Organisation ID",
            value: orphan.organisationId,
            copyValue: orphan.organisationId,
          },
          { label: "Connected by", value: orphan.connectedBy },
          { label: "Connected", value: when(orphan.connectedAt) },
        ]}
      />
      {canManage ? (
        <>
          <form ref={disconnectForm} action={disconnectAction} hidden>
            <input type="hidden" name="organizationId" value={orphan.organisationId} />
          </form>
          <ConfirmActionDialog
            open={confirming}
            onOpenChange={(open) => {
              if (!disconnecting) setConfirming(open);
            }}
            title="Disconnect this organisation?"
            description="This removes its saved sign-in only. You can also revoke access in Zoho."
            confirmLabel="Disconnect"
            cancelLabel="Keep it"
            tone="danger"
            loading={disconnecting}
            onConfirm={() => startDisconnect(() => disconnectForm.current?.requestSubmit())}
          />
        </>
      ) : null}
    </div>
  );
}

/** Where connections are changed, said on a card that only reports status. */
function ManagedElsewhere({ href }: { href: string | null }) {
  return (
    <p className="pt-4 text-staff-sm text-staff-muted">
      {href ? (
        <>
          Connections are managed in <TextLink href={href}>{BOOKS_INTEGRATION_LABEL}</TextLink>.
        </>
      ) : (
        `Connections are managed in ${BOOKS_INTEGRATION_LABEL}, by staff who can manage Books connections.`
      )}
    </p>
  );
}

/**
 * Which Books organisation each company sends to, who connected it, and whether renewing its
 * access still works. Four states: not connected, connected, refresh failing, and no permission
 * (read only, no actions). On Finance › Accounting it lists London Auction Xchange only and reports
 * status; Finance › Integrations › Zoho Books lists both companies and the connections that belong
 * to none, and is where they are connected and disconnected.
 */
export function BooksConnectionCard({ model, connectAction, disconnectAction }: Props) {
  if (model.kind === "unavailable") {
    return (
      <Notice tone="warning" title="Books connection unavailable">
        {model.message}
      </Notice>
    );
  }
  if (model.kind === "no_permission") {
    return (
      <Section
        title="Books connection"
        status={<ViewOnlyBadge />}
        description="Which Zoho Books organisation each company sends to."
      >
        <p className="text-staff-sm text-staff-muted">{BOOKS_NO_PERMISSION_COPY}</p>
      </Section>
    );
  }
  const reportsOnly = model.managedElsewhere !== null;
  return (
    <Section
      title="Books connection"
      status={model.canManage || reportsOnly ? undefined : <ViewOnlyBadge />}
      description={model.description}
      bodyClassName="divide-y divide-staff-line-subtle"
    >
      {model.canManage || reportsOnly ? null : (
        <p className="pb-4 text-staff-sm text-staff-muted">{BOOKS_NO_PERMISSION_COPY}</p>
      )}
      {model.configured || reportsOnly ? null : (
        <div className="pb-4">
          <Notice tone="info" title="Books sign-in is not set up here">
            Ask your platform administrator to configure it for this environment.
          </Notice>
        </div>
      )}
      {model.rows.map((row) => (
        <EntityRow
          key={row.entity}
          row={row}
          canManage={model.canManage}
          configured={model.configured}
          connectAction={connectAction}
          disconnectAction={disconnectAction}
        />
      ))}
      {model.orphans.map((orphan) => (
        <OrphanRowView
          key={orphan.organisationId}
          orphan={orphan}
          canManage={model.canManage}
          disconnectAction={disconnectAction}
        />
      ))}
      {model.managedElsewhere ? <ManagedElsewhere href={model.managedElsewhere.href} /> : null}
    </Section>
  );
}
