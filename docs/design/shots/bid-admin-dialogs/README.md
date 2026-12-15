# Bid admin dialogs and forms: before and after

Screenshots for the pull request "Bid admin dialogs and forms on the staff kit".

- `before/` is `main` at `47995404`, `after/` is the pull request branch.
- 1440 and 375 px wide, light and dark (`-light` / `-dark` in the file name).
- Each dialog is shown after submitting it empty or invalid, so the error summary (or, for a one-field
  form, the inline error only) is visible. `kpi-toggle` is the catalogue KPI period toggle and
  `mobile-summary` the catalogue list summary.
- The dialogs are rendered by a throwaway page under `next dev` with example data only; nothing is saved.
