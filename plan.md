# Money Manager Visualizer Plan

## Status

Implemented and validated. The agreed plan was committed as `1ab605a` before implementation.

## Current scope

- Build a React app using TanStack Router and shadcn UI.
- Provide an Excel (.xlsx or .xls) upload input and one table with exactly three data rows:

| Type | Total (INR) |
| --- | --- |
| Income | Total income across all accounts |
| Investment | Net movement across configured investment accounts |
| Expense | Total expenses across all accounts |

- Calculate totals over the entire uploaded file.
- A successful replacement upload recalculates the table; no merging.
- Keep only the import, account configuration, validation, and calculations needed for this table. All other previously discussed features are outside the current scope; TanStack Charts is deferred because this version has no charts.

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

## Implementation checklist

- [x] Confirm XLS layout, account classification, and calculation rules.
- [x] Reduce scope to the three-row totals table.
- [x] Scaffold the minimal React app with TanStack Router and shadcn UI.
- [x] Create the account-config template at `src/config/accounts.json`.
- [x] Implement XLS parsing, account validation, and totals calculations.
- [x] Add the upload input, error display, and three-row table.
- [x] Verify calculations, transfer handling, and import errors with focused tests.
- [x] Run type checking, linting, and the production build.

## Running the app

1. Run `npm install` after cloning, then `npm run dev`.
2. Edit `src/config/accounts.json`, adding exact account names to `investmentAccounts` or `defaultAccounts`. Both lists intentionally start empty. Include transfer destinations; do not list an account twice.
3. Save the config and upload the Excel file in the app. For a production deployment, rebuild after changing the config.

## Import boundaries

- Accept `.xlsx` and `.xls` files containing exactly one nonempty sheet with the supplied header layout.
- Support `Income`, `Expense`, and `Transfer-Out`; other transaction types produce explicit errors.
- Use nonnegative INR amounts with at most two decimal places, accumulated as integer paise.
- Failed imports leave the prior successful totals intact.
- Imported data is kept in memory only and clears on refresh. Browser persistence is outside the reduced scope.

## Validation completed

- Unit/component tests cover calculations, transfers, fixed columns, invalid data, account errors, and replacement uploads in XLS and XLSX formats.
- Chromium browser tests cover real XLSX/XLS uploads, unknown accounts, all three totals, replacement behavior, refresh, and mobile layout.
- TypeScript build and lint passed; production build passed with a non-blocking bundle-size warning from the spreadsheet parser.
- Browser checks use generated Excel fixtures; the user's full export has not been supplied.
