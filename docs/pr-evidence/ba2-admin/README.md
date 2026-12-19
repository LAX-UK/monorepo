# BA2: impersonation bar, settlement, paddle change and buyer-agent limit, screenshots

Fixture data only (a made-up entity "Harbour Ltd", agents "Sam Agent" and "Robin Agent",
`example.test` addresses); no real people. Files are named `<screen>-<width>-<theme>.png`, at 1440
(full page) and 375 (phone viewport), light and dark. Rendered from a throwaway page that mounted the
real components with stand-in data; the page is not part of this PR.

| Screen | What it shows |
| --- | --- |
| `impersonation-bar-*` | The bar over a client page: solid red `NoticeBanner`, "Impersonating Harbour Ltd · Session ends in …", "View as client" link, "End now" button. On a phone the text sits over the buttons and the bar is taller (`--impersonation-banner-height`). |
| `settlement-preview-error-*` | Settlement workspace after choosing a legal entity whose preview fails to load (danger notice, role alert). |
| `paddle-change-errors-*` | Change paddle with "12" typed: message under the field, field focused. |
| `buyer-agent-limit-*` | Authorise a buyer agent with a bid limit of £12,345.50 typed (shown as "12,345.50") and no agent chosen: error summary plus inline error. |

Not captured: the "End now" confirmation dialog and the settlement confirm dialog (unchanged
components).

## Files
- `buyer-agent-limit-1440-dark.png`
- `buyer-agent-limit-1440-light.png`
- `buyer-agent-limit-375-dark.png`
- `buyer-agent-limit-375-light.png`
- `impersonation-bar-1440-dark.png`
- `impersonation-bar-1440-light.png`
- `impersonation-bar-375-dark.png`
- `impersonation-bar-375-light.png`
- `paddle-change-errors-1440-dark.png`
- `paddle-change-errors-1440-light.png`
- `paddle-change-errors-375-dark.png`
- `paddle-change-errors-375-light.png`
- `settlement-preview-error-1440-dark.png`
- `settlement-preview-error-1440-light.png`
- `settlement-preview-error-375-dark.png`
- `settlement-preview-error-375-light.png`
