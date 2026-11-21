# Money Manager Visualizer Plan

## Status

The four-row summary with percentage-of-income values, date filtering, and browser-local persistence are implemented and validated.

## Current scope

- Build a React app using TanStack Router and shadcn UI.
- Desktop layout: summary on the left and a right-side panel with date selectors and Prev/Next on top, followed by file upload and saved-data controls. On smaller screens, the panel stacks above the summary.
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
- The Month control starts with the latest month in the uploaded file. Startup, reload, clearing data, and successful replacement uploads select Year and the current calendar year, even if that year has no transactions.
- A successful replacement upload recalculates the table; no merging.
- Persist the original workbook and filename in localStorage; restore and revalidate it against the current account config on reload. Date filters reset to the current calendar year.
- Provide a Clear saved data action affecting only this app's saved workbook. Report restore/save/clear failures explicitly; failed imports or storage writes preserve the prior successful dataset.
- Keep the import, account configuration, validation, date selection, browser persistence, and calculations needed for this table. Other previously discussed features are outside the current scope; TanStack Charts is deferred because this version has no charts.

## Account configuration

- Create a project config file with `investmentAccounts` and `defaultAccounts` lists.
- The user will edit the file to supply exact account names when importing their XLS.
- Default accounts are regular, non-investment accounts.
- Validate both source accounts and transfer destination accounts against the config.
- Show a UI error listing every unlisted account; do not silently classify unknown accounts.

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

## Implementation checklist

- [x] Confirm XLS layout, account classification, and calculation rules.
- [x] Reduce scope to the three-row totals table.
- [x] Scaffold the minimal React app with TanStack Router and shadcn UI.
- [x] Create the account-config template at `src/config/accounts.json`.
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

## Running the app

1. Run `npm install` after cloning, then `npm run dev`.
2. Edit `src/config/accounts.json`, adding exact account names to `investmentAccounts` or `defaultAccounts`. Both lists intentionally start empty. Include transfer destinations; do not list an account twice.
3. Save the config and upload the Excel file in the app. For a production deployment, rebuild after changing the config.
4. Use Date range at the top of the side panel to select All dates, Month, Year, or Custom range. Empty periods show zero totals; invalid or incomplete ranges show an error instead of totals.
   Use Prev/Next to move to the adjacent month, year, or equal-length custom window.
5. Successful uploads are saved automatically in this browser. Reloading restores the workbook using the current account config and resets date selection to Year and the current calendar year. Use Clear saved data to remove it.

## Import boundaries

- Accept `.xlsx` and `.xls` files containing exactly one nonempty sheet with the supplied header layout.
- Support `Income`, `Expense`, and `Transfer-Out`; other transaction types produce explicit errors.
- Use nonnegative INR amounts with at most two decimal places, accumulated as integer paise.
- Accept calendar dates as DD-MM-YYYY with optional HH:mm:ss, or numeric Excel date cells with the workbook's 1900/1904 date system. Invalid dates reject the import with row-specific errors.
- Failed imports leave the prior successful totals intact.
- Save the original Excel bytes as base64 plus the filename in one versioned localStorage entry. Keep browser storage private to this app's origin; no backend upload.
- Files exceeding available localStorage space produce an error rather than silently falling back to memory-only storage.

## Validation completed

- 51 unit/component tests cover calculations, transfers, date filtering and navigation, current-year defaults, year rollover, leap days, custom-window lengths, disabled navigation, import validation, surplus, percentages, zero-income periods, saved-data restoration, corrupt storage, blocked storage, quota errors, and clearing only this app's saved data.
- 4 Chromium browser tests cover real XLSX/XLS uploads, account errors, all four totals and percentages, date selection and Prev/Next navigation, persistent replacement behavior, reload, clearing saved data, current-config revalidation, right-side panel placement, selectors above upload, and mobile stacking.
- TypeScript build and lint passed; production build passed with a non-blocking bundle-size warning from the spreadsheet parser.
- Browser checks use generated Excel fixtures; the user's full export has not been supplied.
