# Client page: LAX Auctions joined line and side panel section

Screens of the real `PeopleDetailShell` on fixture data, one per state, as `{state}-{width}-{theme}.png`
(1440 light, 1440 dark, 375 dark, 375 light). Names, emails and dates are made up; recording is drawn as started
Sun 11 Jan.

| State | What it shows |
|---|---|
| `joined` | Joined via LAX Auctions and signed in: header "· via LAX Auctions", first and last sign-in |
| `existing` | Existing account that signed in there: plain Joined line, first and last sign-in |
| `joined-pending` | Joined but not finished: "Not yet", the note, no Last row |
| `none` | Nothing recorded since recording started: empty state |
| `not-started` | Recording not started: no LAX Auctions line or section, even with a record |
| `merged` | Account merged into another (its row is gone): same as `none` |
| `organisation` | Organisation signup persona, member of an organisation: the person's own record, Organisations unchanged |
| `no-access` | Viewer without Clients access: nothing shown |
