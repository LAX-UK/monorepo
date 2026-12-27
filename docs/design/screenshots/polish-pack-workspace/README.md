# Polish pack, workspace

Real components over made-up data (sample names only), drawn in Chromium at 1440 x 900 and
375 x 812, light and dark, named `{screen}-{width}-{theme}.png`. `harness/run.mjs` bundles the real
components with esbuild, compiles each app's `globals.css` with Tailwind 4 and measures the layout.

```
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/web^...'
CHROMIUM_PATH=<chromium binary> node docs/design/screenshots/polish-pack-workspace/harness/run.mjs
CHROMIUM_PATH=<chromium binary> node docs/design/screenshots/polish-pack-workspace/harness/run.mjs --app account
```

- `watching-ended`: Watching with open lots first, then the Ended group and the Clear ended button.
- `watching-cleared`: the same list once Clear ended has run (only the open lots are left).
- `watching-personal-switcher`: the phone bar with the account button and the Ended group.
- `team-members-empty`: Team, Members tab with nobody on it: the empty state and its Invite action.
- `team-phone-header`: the phone bar of an organisation account on a nested Team page.
- `account-security`: lax account Security with the Set badge (success tone) beside Not set.

At 375 the harness fails if the account button touches the page title or the tab bar, in the page
or scrolled with the title in the bar, or if the page scrolls sideways. None of the shots does.
