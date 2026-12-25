# Web app plan

## Status

The overview and complete expense drill-down hierarchy are implemented, including
individual subcategory transactions. Google/Firebase login, account-scoped browser
storage, and the Firestore-backed current-user API consumer are also implemented.

This document preserves the detailed workbook requirements and implementation
history from the former root `plan.md`. See the [root plan](../../PLAN.md) for
cross-app architecture and the [backend plan](../backend/PLAN.md) for profile storage.

## Authentication and profile integration

- Google sign-in gates dashboard routes; local development uses simulated Firebase Auth login.
- Workbooks and filters are isolated in browser storage by Firebase UID. Signing out clears visible account state without deleting that account's saved data.
- The API connection check calls `GET /api/users/me` with a current Firebase ID token and validates `userId`, `email`, `name`, `preferredCurrency`, and `preferredLocale` as strings. `userId` must be a UUIDv7.
- Profile types and runtime validation restrict currency to `USD` / `INR` and locale to `en-US` / `en-IN`. The backend exposes PATCH updates; no preference editor UI is currently in scope.
- The API owns Firestore user-profile persistence; the browser does not read or write Firestore directly.
- Use relative API URLs in production and previews. Local Vite development retains the emulator API origin and optional development override.
- Profile preferences default to `USD` and `en-US` for new users. They do not currently change the INR-based workbook calculations or formatting below.
- No further frontend feature is currently agreed. Record newly agreed scope here before extending behavior.

## Current scope

- Build a React app using TanStack Router and shadcn UI.
- Desktop layout: summary on the left and a right-side panel with date selectors and Prev/Next on top, followed by file upload and saved-data controls. On smaller screens, the panel stacks above the summary.
- The generic Filters section includes an EMA toggle, available only for Month and Year, with an adjustable constant decay rate defaulting to 0.2. EMA is off by default and switches off for All dates/Custom range. Otherwise its setting is remembered.
- Provide an Excel (.xlsx or .xls) upload input and one table with exactly four data rows:

| Type | Total (INR) | % of income |
| --- | --- | --- |
| Income | Total income across all accounts | Income / Income x 100 |
| Investment | Net movement across configured investment accounts | Investment / Income x 100 |
| Expense | Total expenses across all accounts | Expense / Income x 100 |
| Surplus | Income minus Expense minus Investment | Surplus / Income x 100 |

- Calculate totals for a calendar Year (January-December, defaulting to the browser's current year), All dates, a selected Month, or a Custom date range.
- Custom date endpoints are inclusive; date filtering uses the spreadsheet's calendar dates without timezone conversion.
- Prev/Next move by one month or one calendar year, or by the inclusive number of days in a Custom range without overlap. Disable navigation for All dates, missing data, invalid ranges, and unsupported calendar boundaries (years 0001-9999). Empty periods remain navigable.
- Without saved filters, default to Year/current year and initialize the other date controls from the first uploaded workbook. Remember the complete selection across reloads and replacement uploads, including past-year selections.
- A successful replacement upload recalculates the table; no merging.
- Persist the original workbook and filename in localStorage; restore and revalidate it against the current account config on reload. Persist filters in a separate versioned localStorage entry.
- Store mode, month, year, custom start/end dates, EMA enabled state, and decay rate. Report invalid/unreadable saved filters before using defaults; failed filter writes retain the previous settings.
- Add an optional, persisted Data start date. Include transactions on that date and later before applying date windows or calculating summaries, charts, drill-downs, transaction lists, and EMA. Blank means no cutoff.
- The cutoff never deletes stored workbook contents or bypasses import/config validation. Clearing it restores access to the original history. Existing saved filters without this field migrate to a blank cutoff.
- Clear saved data removes the workbook only and preserves saved filters, as requested.
- Provide a Clear saved data action affecting only this app's saved workbook. Report restore/save/clear failures explicitly; failed imports or storage writes preserve the prior successful dataset.
- Add a TanStack Charts line chart below the table for Income, Investment, Expense, and Surplus.
- The chart spans the first through last included month in the workbook, with one point per calendar month, including zero-transaction months. The global Data start date limits its history; the selected Month/Year/Custom date window does not crop it.
- Without EMA, Year mode plots trailing 12-month rolling sums; Month, Custom, and All dates plot monthly totals. Early rolling points use the available imported history.
- With EMA, chart points show monthly EMA or 12 x monthly EMA in Year mode, using the configured decay rate. Future EMA months are unavailable, not projected.
- Grouped tooltips show each series as value (% of that point's income), using the plotted monthly/rolling/EMA values. Show N/A for percentages when that income is zero.

## Account configuration

- Create a project config file with `investmentAccounts` and `defaultAccounts` lists.
- The user will edit the file to supply exact account names when importing their XLS.
- Default accounts are regular, non-investment accounts.
- Validate both source accounts and transfer destination accounts against the config.
- Show a UI error listing every unlisted account; do not silently classify unknown accounts.

## Expense breakdown

- Expense-type, category, and subcategory tables sort by the current INR value descending, including EMA. Ties sort alphabetically and unavailable values sort last. Chart/legend order stays unchanged, and transaction lists remain newest first.

- Clicking Expense on the overview opens `/expenses` with one row and chart series per category type present in the imported expenses.
- Define category types as keys and lists of exact expense Category names as values in `src/config/expense-categories.json` under `categoryTypes`. The config contains the user's Needs example for them to extend.
- Reject categories listed more than once, within a type or across types; reject scalar values instead of category lists.
- Require mappings for Expense rows only, including expenses from investment accounts. Income categories and transfer destinations do not require expense mappings.
- Reject imports/restores with an explicit UI list of unlisted expense categories, just like unlisted accounts.
- Share imported data, date selection, EMA state, and decay rate across pages; navigation must not reset them.
- Show type totals and percentages of total income. Reuse the monthly/rolling/EMA chart rules, with income from all accounts as the percentage denominator.
- Preserve a common full-workbook timeline for every type, including zero observations before a type's first expense, so EMA matches the overall expense calculation.
- Navigation continues from category types to a type's categories, then a category's subcategories, then an individual subcategory page.
- Breadcrumbs show Overview > Expenses > Type > Category > Subcategory as applicable, with linked ancestors, visual separators, and the current page marked as non-clickable text. Names containing slashes remain single labels; blank subcategories display Unspecified.
- Each level has matching totals, percentages of total income, and the existing full-history chart behavior. Filters and EMA settings remain shared.
- Group blank subcategories under Unspecified and provide a separate, unambiguous subcategory link.
- The individual subcategory page lists its actual transactions below the chart for the selected date range, newest first. EMA does not change or expand this list.
- Transaction columns: date/time, account, note, amount in INR, tag, description, and original amount/currency. Preserve duplicate rows.

Example category mapping (replace these names with the categories in your export):

```json
{
  "categoryTypes": {
    "Needs": ["Groceries", "Rent"],
    "Wants": ["Dining"]
  }
}
```

## Excel format

The user clarified that their export is `.xlsx`; retain `.xls` compatibility.

Use the fixed column layout supplied by the user, preserving duplicate header positions:

```text
Date | Account | Category | Subcategory | Note | INR | Income/Expense | Tag | Description | Amount | Currency | Account
```

Example supplied:

```text
21-11-2026 10:45:25 | Amazon Pay | Rewards | Amazon Pay | | 50 | Income | | | 50.0 | INR | 50
```

- Use the INR column for every total.
- Use the first Account column for the account name, not the final numeric Account column.
- Expense and Transfer-Out amounts are positive; transaction type determines direction.
- For Transfer-Out rows, Account is the source and Category is the destination account.
- Parse uploads locally and report invalid data explicitly rather than silently skipping it.

## Calculation rules

- Income: sum Income rows across all accounts, including investment accounts.
- Expense: sum Expense rows across all accounts, including investment accounts.
- Exclude transfers from income and expense totals.
- Investment: for configured investment accounts, Income adds and Expense subtracts.
- Transfer-Out subtracts from investment total when the source is an investment account and adds when the destination is an investment account.
- Transfers between two investment accounts cancel out in the combined investment total.
- Investment means net movement in the uploaded file, not an opening balance or market valuation.
- The investment row is not a mutually exclusive category; investment-account income and expenses also contribute to their respective rows.
- Surplus = Income - Expense - Investment for the selected period. Preserve negative values; negative investment movement increases surplus.
- Percentage of income = row total / income x 100 for the selected period, shown to two decimal places. Show N/A for every row when income is zero. Preserve negative percentages and values above 100%.

## EMA rules

- EMA means exponential moving average of calendar-month totals across the imported history, not a rolling simple average.
- Formula: EMA = alpha x current month's total + (1 - alpha) x previous EMA. The user chooses alpha, greater than 0 and at most 1; default 0.2.
- Seed EMA with the first included month's total after the optional Data start date. Count subsequent months without transactions as zero.
- Month mode shows EMA through the selected month. Year mode shows 12 x monthly EMA through December for past years or the current month for the current year.
- Future months and years show EMA as unavailable. Periods before the first imported month also have no EMA.
- Smooth income, expenses, and investment net movement; derive surplus from those values. Percentages use EMA income while enabled.
- Retain precision throughout calculation and annualization; round only the displayed currency/percentages. The stored workbook remains unchanged.

## Implementation checklist

- [x] Confirm XLS layout, account classification, and calculation rules.
- [x] Reduce scope to the three-row totals table.
- [x] Scaffold the minimal React app with TanStack Router and shadcn UI.
- [x] Track generic account and category templates and initialize missing Git-ignored local mappings without overwriting user edits.
- [x] Implement XLS parsing, account validation, and totals calculations.
- [x] Add the upload input, error display, and three-row table.
- [x] Verify calculations, transfer handling, and import errors with focused tests.
- [x] Run type checking, linting, and the production build.
- [x] Parse and validate transaction dates, retaining dated amounts for filtering.
- [x] Add All dates, Month, Year, and Custom range controls to the three-row summary.
- [x] Validate date boundaries, empty periods, invalid ranges, and existing import behavior.
- [x] Add and validate the Surplus row using the existing date filters and integer-paise calculations.
- [x] Save and restore successful uploads in localStorage, with explicit errors and a clear-data action.
- [x] Verify reload, replacement, config revalidation, corrupt data, and storage-failure behavior.
- [x] Add and validate the percentage-of-income column, including zero-income periods and signed percentages.
- [x] Default to Year and the current calendar year; verify missing-year data and reload behavior.
- [x] Add and validate Prev/Next date-window navigation, including year rollover, custom windows, and disabled states.
- [x] Move selectors and file upload into the right-side panel and verify desktop/mobile placement.
- [x] Add EMA calculations, toggle, decay-rate input, and unavailable/error states.
- [x] Verify monthly and annual EMA, missing months, historical/current cutoffs, and original totals with EMA off.
- [x] Build shared monthly aggregation and chart series, reusing the existing EMA calculations.
- [x] Add the responsive full-history chart, legend, and value/percentage tooltips below the table.
- [x] Verify rolling windows, EMA consistency, full-history extent, tooltips, and existing behavior.
- [x] Add expense-category mapping validation and retained category types.
- [x] Share dashboard state and summary/chart rendering between overview and `/expenses`.
- [x] Validate category grouping, percentages, EMA, navigation, config errors, and saved-file revalidation.
- [x] Retain expense metadata and share date-window filtering for the transaction list.
- [x] Add linked category/subcategory pages, breadcrumbs, charts, and individual subcategory transactions.
- [x] Verify drill-down isolation, Unspecified groups, encoded names, filtering, persistence, and original behavior.
- [x] Persist and restore all filters across reloads and uploads, preserving them when the workbook is cleared.
- [x] Validate saved-filter schema, storage failures, and the updated persistence behavior.
- [x] Add and persist the inclusive global Data start date without discarding original data.
- [x] Verify the cutoff across summaries, charts, EMA, drill-down transactions, reloads, and legacy saved filters.
- [x] Show complete breadcrumbs with separators, linked ancestors, and exactly one non-clickable current-page marker.

## Running the app

1. Follow the [root local development guide](../../README.md#local-development) to install dependencies, configure the web environment, and start emulators, Go, and Vite. Sign in with Google (simulated locally). Paths below are relative to `apps/web`.
2. Edit `src/config/accounts.json`, adding exact account names to `investmentAccounts` or `defaultAccounts`. Include transfer destinations; do not list an account twice. In `src/config/expense-categories.json`, list expense categories under their type names. Extend or replace the provided Needs example to match the export, without listing a category twice.
3. Save the config and upload the Excel file in the app. For a production deployment, rebuild after changing the config.
4. Use Date range at the top of the side panel to select All dates, Month, Year, or Custom range. Empty periods show zero totals; invalid or incomplete ranges show an error instead of totals.
   Use Prev/Next to move to the adjacent month, year, or equal-length custom window.
5. Successful uploads and filter selections are saved automatically in this browser. Reloading restores the workbook using the current config and keeps your last filters. New uploads also preserve filters. Clear saved data removes only the workbook, not the saved filters.
6. In Month or Year mode, enable EMA and adjust Decay rate to view smoothed values. Annual EMA is 12 times the monthly EMA at the applicable reference month. The summary identifies the reference month used.
7. The chart shows workbook history on or after the optional Data start date, with monthly points. Year mode without EMA uses trailing 12-month sums; other non-EMA modes use monthly totals. Hover, tap, or focus the chart and use arrow keys for value (% of income).
8. Click Expense, then a category type, category, and subcategory to drill down. Each level has its own page, totals, chart, and navigation links. Filters and EMA settings carry over.
9. On an individual subcategory page, the transaction list below the chart shows actual entries in the selected date range, newest first, regardless of EMA. Blank subcategories use Unspecified; all transaction fields and duplicate rows are retained.
10. Use Data start date at the top of Filters to exclude all earlier transactions from analysis, including EMA history. The boundary date is included. Clear the field to consider the whole workbook again; the original file is never changed.

## Import boundaries

- Accept `.xlsx` and `.xls` files containing exactly one nonempty sheet with the supplied header layout.
- Support `Income`, `Expense`, and `Transfer-Out`; other transaction types produce explicit errors.
- Use nonnegative INR amounts with at most two decimal places, accumulated as integer paise.
- Accept calendar dates as DD-MM-YYYY with optional HH:mm:ss, or numeric Excel date cells with the workbook's 1900/1904 date system. Invalid dates reject the import with row-specific errors.
- Failed imports leave the prior successful totals intact.
- Save the original Excel bytes as base64 plus the filename in one versioned localStorage entry. Keep browser storage private to this app's origin; no backend upload.
- Files exceeding available localStorage space produce an error rather than silently falling back to memory-only storage.

## Historical validation

The following records the original workbook-dashboard milestone, not current
suite counts or a claim that checks ran for subsequent documentation changes.
Use the commands in [README.md](README.md) to validate new work.

- 90 unit/component tests cover existing workflows plus inclusive global cutoff totals, EMA re-seeding, legacy saved filters, and descending subcategory ordering across date, EMA, and data-start changes.
- 11 Chromium browser tests cover existing workflows plus cutoff effects on chart points and drill-down transactions, inclusion of the boundary date, reload persistence, and restoring excluded history.
- TypeScript build and lint passed; production build passed with a non-blocking bundle-size warning from the spreadsheet parser.
- Browser checks use generated Excel fixtures; the user's full export has not been supplied.
