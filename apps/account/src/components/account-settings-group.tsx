import type { SettingsGroupVm } from "@/server/domain/account-settings.vm";
import { SettingsGroup } from "@auction/ui/lax";
import { ListCardRow } from "./account-ui";
import { withProductNames } from "./product-name";

/** A settings group from its view model: each row a whole-row link, product names in plain type. */
export function AccountSettingsGroup({ group }: { group: SettingsGroupVm }) {
  return (
    <SettingsGroup
      id={`group-${group.id}`}
      label={group.label}
      {...(group.footer ? { footer: withProductNames(group.footer) } : {})}
    >
      {group.rows.map((row) => (
        <ListCardRow
          key={row.href}
          title={row.title}
          {...(row.subtitle ? { subtitle: row.subtitle } : {})}
          href={row.href}
        />
      ))}
    </SettingsGroup>
  );
}
