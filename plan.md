# Money Manager Visualizer Plan

## Status

Scope reduced to a single totals table. Implementation has not started.

## Current scope

- Build a React app using TanStack Router and shadcn UI.
- Provide an XLS upload input and one table with exactly three data rows:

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

## XLS format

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
- [ ] Scaffold the minimal React app with TanStack Router and shadcn UI.
- [ ] Create the account-config template.
- [ ] Implement XLS parsing, account validation, and totals calculations.
- [ ] Add the upload input, error display, and three-row table.
- [ ] Verify calculations, transfer handling, and import errors with focused tests.
- [ ] Run type checking, linting, and the production build.
