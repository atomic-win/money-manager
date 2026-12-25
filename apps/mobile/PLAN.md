# Money Manager plan

## Status and delivery

The initial implementation was committed as b21932e. The Account Group extension plan
was committed as 8242239 and implementation was authorized on November 19, 2026.
Follow the confirmed scope below. Any further clarification should be one question
at a time, preferably with objective choices.

Deliver one complete Android APK after all agreed features are implemented. The milestones
below organize development internally; they are not intermediate APK deliveries.
The original repository was linked to Expo. For portal builds from the monorepo,
connect the money-manager repository and set the app root to `apps/mobile`.
Do not initiate CLI/cloud builds; the initially started build was canceled at the user's request.

## Product and project

- Build an offline money manager inspired by https://www.realbyteapps.com/.
- Use original styling and assets; the confirmed scope below takes precedence over the reference.
- Continue the existing Expo and React Native project; Android only, English only.
- Display name: Money Manager.
- Android package: com.atomicwin.moneymanager.
- Expo owner: atomic-win. Preserve the existing linked EAS project and APK build profile.
- Planning branch: plan/money-manager.
- Keep financial data on the phone; no cloud sync or server-side financial storage.

## Confirmed requirements

### Navigation and appearance

- Four bottom tabs: Transactions, Accounts, Reports, Settings.
- Open on Transactions, showing the current month's transactions across accounts, grouped by date.
- An account opens its own date-grouped transaction list.
- Compact, information-dense interface inspired by the reference's general layout.
- Light and dark themes; follow the device theme by default.
- No calendar view or dedicated transaction search/filter controls.
- Contextual category drill-down from reports is supported despite the exclusion of general filters.

### Accounts and assets

- Multiple accounts, each with its own balance and currency.
- Types: cash, bank accounts, credit cards, digital wallets, investments/other assets.
- Credit cards track spending, amount owed, credit limits, statement cycles, and payment due dates.
- Credit-card repayments are transfers, not additional expenses.
- Show card due dates inside the app; do not send notifications.
- Investments/other assets use manually updated total valuations with dated history.
- No quantities, purchase lots, sales tracking, or investment gain calculations.
- Allow dated balance adjustments that do not count as income or expenses.

### Transactions, categories, and tags

- Manual transaction entry and import through the documented JSON format.
- Income and expenses use one category/subcategory per transaction; no category splits.
- Provide starter income/expense categories and customizable categories/subcategories.
- Text notes only; no receipt or photo attachments.
- Every transaction must have exactly one tag, including imported transactions.
- Start with a General tag; allow creating, renaming, and archiving tags.
- Transfers move money between accounts and are excluded from income/expense totals.
- Refunds link to their original expense and reduce spending in that expense's category.
- Allow partial and multiple refunds, capped in total at the original expense amount.
- Reduce spending in the month the refund is received, not the original expense month.

### Currency and exchange rates

- Ask for the reporting currency during first-time setup; keep it fixed afterward in this version.
- Use that currency for combined income/expense reports and net worth.
- Each foreign-currency transaction requires explicit entry of its reporting conversion rate.
- Never prefill or reuse the last rate for a new transaction. Same-currency transactions need no rate.
- Save the transaction's rate so later rate changes do not rewrite historical income/expense amounts.
- For a cross-currency transfer, enter the source amount and source-to-destination rate;
  calculate the destination amount. Require the rate explicitly each time.
- Transfer conversion rates and conversions to the reporting currency are distinct concepts.
- Value current foreign-currency balances using the latest manually entered rates.
- Allow updating current valuation rates without adding a transaction; this does not enable
  rate prefilling on transaction forms.

### Reports and drill-down

- Category spending, income versus expenses over time, tag-based views, account balance history,
  and net worth across accounts.
- Income, expense, and tag-based views offer Sum, Average, and EMA modes.
- Tag-based income/expense calculations exclude transfers, just like category-based totals.
- Balance history and net worth remain point-in-time views, not sums or EMA of transactions.
- Clicking a category scopes the report to that category and shows its transactions.
- Preserve the selected context when drilling down; label the scope and period clearly.

#### Sum and arithmetic average

- Monthly, annual, and custom date ranges, with previous/next navigation.
- Monthly/annual navigation moves one calendar month/year.
- Custom navigation moves to an adjacent, non-overlapping range of the same inclusive day count.
- Sum uses the actual amounts within the selected dates.
- Arithmetic average uses monthly totals, never the number of individual transactions.
- Count months with no transactions as zero after tracking starts; do not skip gaps.
- Include current unfinished periods using actual totals so far, without projections.
- For a custom range, divide its total by the number of calendar months touched. Count each
  partial month once; do not prorate the denominator by days.
- Example: January 15 through March 10 uses only amounts within those dates, divided by 3.

#### Exponential moving average (EMA)

EMA is the agreed weighted-average calculation:

```text
ema_first = first_recorded_month_total
ema_next = ema_previous + alpha * (monthly_total - ema_previous)
annualized_display = 12 * monthly_ema
```

- Always use monthly totals in chronological order.
- One shared alpha setting, adjustable in report settings, default 0.2.
- Monthly period selector only, with previous/next month navigation; no annual/custom EMA period.
- Calculate through the selected month's end, including history before that month's start.
- For the current month, use actual data so far.
- Initialize from the first recorded month's total, not zero.
- Include subsequent empty months as zero so the EMA decays through inactivity.
- A Monthly / Annualized toggle changes displayed amounts only. Annualized is exactly 12 times
  the EMA at the same selected month; it does not change the selected month, data, or alpha.
- There is no separate annual alpha, no yearly-total EMA, and no separate year selector in EMA mode.
- Clearly distinguish annualized display from actual year-to-date income/expenses.

### JSON export/import

- One documented app format; export and import the same format.
- Include all financial records: accounts, transactions, categories, tags and their assignments,
  exchange rates, and asset valuations, including credit-card data and linked refunds/transfers.
- Import replaces all existing financial records with the contents of the JSON file.
- Warn that existing financial data will be replaced and require explicit confirmation before
  applying the import. No merge mode or per-record conflict resolution.
- If a record of the same type and ID differs between existing and imported data, include
  details of the first conflict in that warning: record type/ID, differing fields, and their
  existing and imported values. This is informational, not a merge or per-record choice.
- Confirmation always replaces all existing financial records, not just the conflicting record.
  Show the replacement warning even when no conflicts are found.
- Preserve relationship IDs, transaction rates, dates, and required tags through a round trip.
- JSON import/export is the data-portability feature; no separate backup/restore feature or CSV.

### App access

- Optional biometric lock with device PIN/password fallback.
- Do not require an app-specific PIN or cloud login as part of this feature.

## Account Group extension

- Status: implemented locally following authorization on November 19, 2026.
- Groups are custom, user-created, and independent of account type.
- Every account must belong to exactly one group.
- Fresh setups create a General group. The app is pre-release: skip old JSON compatibility
  and existing local-data migration, superseding the earlier migration requirement.
- Include groups, account assignments, group order, and within-group account order in the
  new JSON format. Reject incompatible formats without replacing existing data.
- Do not silently erase incompatible local data; show an explicit incompatibility message.
- Show always-expanded group sections on the Accounts page, with accounts listed beneath
  each group; no collapse controls.
- Show one combined net balance per group in the reporting currency, using current
  manually entered exchange rates and the existing asset/liability balance rules.
- Groups affect the Accounts page only; do not add group-scoped reports.
- Allow a persistent, user-defined group order.
- Reorder groups by dragging and dropping group headings.
- Allow deleting a group only when it is empty; require moving its accounts elsewhere first.
- General is an ordinary group: allow renaming it and deleting it when empty.
- Require explicit group selection when creating an account; do not preselect a group.
- Provide a Manage groups action on the Accounts page for creating, renaming, and deleting groups.
- Allow persistent drag-and-drop ordering of accounts within each group.
- Move accounts between groups through Edit account only; no cross-group dragging.
- Display empty groups with a zero balance and a No accounts message.
- Require unique, nonempty group names, ignoring capitalization and surrounding spaces.
- Append new groups to the group order. Append new or moved accounts to the destination
  group's account order; preserve the relative order of other accounts.

### Account Group implementation steps

1. Extend the financial schema with stable group IDs, names, ordered groups, required account
   group assignments, and within-group account ordering. Version the new format explicitly.
   Seed General on fresh setup only. Reject incompatible stored/exported data without deleting it.
2. Add group management from Accounts: create, rename, and delete empty groups. Enforce trimmed,
   case-insensitive name uniqueness. If no groups remain, require creating one before saving an account.
3. Add required group selection to account creation and editing. Moving an account changes only
   its membership/order, not its ID, currency, transactions, balances, or report history.
4. Render always-expanded sections and reporting-currency group net balances. Reuse existing
   valuation/liability rules; show a missing-rate error rather than a misleading partial total.
   Keep the overall net worth and existing account detail navigation unchanged.
5. Add drag-and-drop group-heading and within-group account ordering with persistent saves.
   Dragging a group moves its full section. Account dragging cannot move it to another group.
   Preserve scroll and tap behavior, expose accessible labels, and surface failed saves explicitly.
6. Include groups, memberships, and both ordering levels in JSON round trips. Validate group
   references and order integrity before replacing data. Extend the existing first-conflict warning
   to group records, account memberships, and ordering changes; retain full replacement semantics.
7. Run focused regressions, lint, typecheck, and Android bundle compilation. Leave APK builds to
   the user's linked Expo portal workflow; verify drag gestures on Android when an APK is available.

### Account Group acceptance criteria

- Fresh setup has General; every saved/imported account references exactly one existing group.
- New accounts have no preselected group; missing selection prevents saving.
- Group names cannot be empty or duplicate after trimming and case normalization.
- General can be renamed/deleted like other groups. Populated groups cannot be deleted;
  deleting an empty group does not alter any financial records.
- Empty groups remain visible with zero balance and No accounts; no collapse controls exist.
- New groups append last; new/moved accounts append last within their destination group.
- Dragging headings or accounts preserves the appropriate order after restart and JSON round trip.
- Cross-group account dragging is disabled; Edit account is the only way to change membership.
- Group totals include liabilities and dated asset values correctly, using existing current-rate rules.
  Missing rates remain explicit; grouping/reordering does not change overall net worth or reports.
- JSON import warns about the first differing matching group/account record or ordering change,
  requires full-replacement confirmation, and rejects invalid memberships/old formats atomically.
- Existing incompatible local data is reported, not silently migrated or erased.
- No group reports, report filters, or other unrelated features are added.

### Account Group implementation notes

- Financial document format is version 2. Groups store id/name/order; accounts store a
  required groupId and per-group order. Orders are contiguous zero-based positions.
- Older financial documents are rejected without writes. The SQLite document-table structure
  remains unchanged; no legacy financial-data migration or automatic reset is performed.
- Group totals reuse the full ledger and existing net-worth conversion logic, including
  transfers with source accounts outside the displayed group.
- Native drag handles support heading/account moves, edge auto-scroll, cancellation, and
  accessible move-up/down actions. Account drops are constrained to their current group.
- No dependencies or native build configuration were added for the drag interactions.
- Android-device gesture verification remains pending the user's Expo portal APK build.

## Explicitly out of scope

- iOS/web releases and additional interface languages.
- Cloud sync, separate backup/restore, CSV, bank-format adapters, and column-mapping screens.
- Budgets, budget rollover/reports, recurring transactions, automatic SMS detection.
- Receipt photos, calendar view, general transaction search/filtering, split transactions.
- Dedicated loan/debt account types and detailed investment holdings/gain calculations.
- Payment notifications, automatic exchange-rate fetching, and transaction-rate prefilling.
- Separate annual EMA calculation/rate. Annualized EMA is display-only.

## Proposed implementation design

These are engineering constraints for implementing the agreed behavior, not additional features.
Select exact compatible packages and schemas only after authorization and inspection of the
installed Expo version and its matching documentation.

- Use Expo Router for navigation, as required by the repository instructions.
- Use a persistent local database with explicit migrations and atomic writes for related records.
- Separate persisted data, money/report calculations, and screen components so calculations can
  be tested without rendering the UI.
- Use precise currency-aware amount/rate representations and explicit rounding; avoid accumulating
  monetary error through binary floating-point operations.
- Maintain stable IDs and relationships for accounts, categories/subcategories, tags, transactions,
  transfer pairs, refunds, balance adjustments, rates, valuations, and credit-card configuration.
- Persist reporting-currency configuration, theme choice, and EMA settings locally. Include enough
  currency/schema metadata in JSON to interpret exported amounts correctly.
- Derive balances and reports consistently from the ledger/valuation model rather than maintaining
  independent, conflicting totals. Treat credit-card debt as a liability in net worth.
- Keep updates to both sides of transfers atomic. Preserve required tags and historical references
  when tags/categories are renamed or archived.
- Validate JSON structure, supported schema version, IDs, rates, currencies, and relationships
  before writing; reject duplicate IDs within the file.
- Compare validated imported records against existing records of the same type and ID to
  identify the first differing record for the warning. Do not treat identical records as conflicts
  or stop validation of the rest of the file when the first conflict is found.
- Apply confirmed replacement imports atomically. Cancellation, invalid data, or an import failure
  must leave existing data intact. Never silently discard incompatible data.
- Clearly show missing conversion rates rather than silently defaulting to 1 or omitting balances.
- Use accessible labels, readable contrast in both themes, and Android-appropriate touch targets
  without compromising the agreed compact layout.

## Internal implementation milestones

### 1. Application foundation and local data

- Establish routing, four tabs, theme support, local persistence, and migrations.
- Add first-run reporting-currency choice, starter categories, and General tag.
- Define precise amounts, dates, relationships, and versioned JSON schema boundaries.
- Acceptance: setup persists across restarts; reporting currency remains fixed; all four tabs
  open correctly and follow the device theme.

### 2. Accounts and transaction ledger

- Build account management, manual income/expense entry, category/subcategory and tag management.
- Build monthly Transactions home and per-account date-grouped lists with notes and required tags.
- Add transfers, explicit foreign-currency rates, refunds, and dated balance adjustments.
- Acceptance: records persist; balances reconcile; transfers/adjustments do not inflate spending;
  every transaction has one tag; refund limits and reporting dates are enforced.

### 3. Credit cards, assets, and current valuations

- Implement credit-card limits, statement cycles, due dates, debt display, and transfer repayments.
- Implement dated manual asset valuations and independent manual current exchange rates.
- Acceptance: repayments are not double-counted, liabilities reduce net worth, asset valuations
  are not treated as income, and new valuation rates do not alter historical transaction amounts.

### 4. Reports and calculations

- Add income, expense, category, tag, balance-history, and net-worth report views.
- Implement period controls, category drill-down, sum, monthly arithmetic average, and EMA.
- Add shared alpha settings and the display-only Monthly / Annualized toggle.
- Acceptance: aggregation modes and period rules match the specifications above; category and
  tag views use the same calculation engine; scoped reports and transaction lists reconcile.

### 5. JSON portability

- Implement full financial-record export and documented, validated JSON import.
- Add a replacement warning, explicit confirmation, and atomic replacement of financial records.
- Include the first existing-versus-imported record conflict and its field differences in the
  warning when one exists; retain replace-only behavior.
- Acceptance: export/import round trips preserve records and relationships; confirmed imports
  replace rather than append to existing data; invalid files, cancelled imports, and failed
  replacements leave existing data intact.

### 6. App lock and integrated UX

- Add optional biometric/device-credential unlocking and verify background/resume behavior.
- Complete compact layouts, theme consistency, and useful validation/empty/error states.
- Acceptance: lock works on the target Android device with credential fallback; cancelling unlock
  does not expose financial screens; core workflows work offline in both themes.

### 7. Final validation and APK delivery

- Run focused automated checks and complete device journeys across all approved features.
- Run repository lint and TypeScript checks; resolve issues introduced by the implementation.
- Keep the existing EAS preview profile ready for a complete signed APK build through the Expo portal.
- The user triggers the portal build after the implementation is committed and pushed.
- Verify installation/update and offline launch on Android once that APK is available.
- Do not publish to Google Play or require a paid developer account.

## Acceptance and regression checks

| Area | Required checks |
| --- | --- |
| Ledger | Create/edit/delete operations preserve balances and references; linked transfers update atomically. |
| Amounts | Currency precision, zero/negative-input rules, rounding, explicit positive rates, no missing-rate fallback. |
| Transfers | Same/cross-currency account balances reconcile; source amount times rate determines destination; no income/expense inflation. |
| Refunds | Partial/multiple refunds cannot exceed the expense; category spending is reduced in the receipt month. |
| Tags | Exactly one tag is enforced in forms and imports; archived tags preserve history; reports include tag-based modes. |
| Currency | New foreign transactions require a fresh rate; later rates do not rewrite saved reporting amounts. |
| Average | Months, not transactions, determine the denominator; zero months count; partial custom months count once. |
| EMA | With monthly totals 100, 0, 200 and alpha 0.2, values are 100, 80, 104; annualized final display is 1248. |
| EMA context | Earlier history is retained; moving the selected month changes the endpoint; annualizing changes amounts only. |
| Periods | Month/year boundaries, leap days, current partial periods, and equal-length adjacent custom ranges. |
| Reports | Category drill-down transactions reconcile with scope; transfers excluded; balances/net worth use point-in-time values. |
| Credit/assets | Card repayments avoid double-counting; liabilities and manual valuations affect net worth correctly. |
| JSON | Round-trip fidelity; replacement warning with first conflict's type/ID and old/new field values; identical records not flagged; confirmation required even without conflicts; full replacement, not merge; duplicate IDs; invalid references; unsupported versions; cancellation/failure preserves existing data. |
| Persistence | Restart, offline use, and migrations preserve data; interrupted operations do not corrupt related records. |
| Lock/UX | Biometric/device credential paths, lock cancellation/resume, both themes, readable compact screens. |

Exact schemas, rounding policies, month-end statement boundary rules, and component/library choices
will be specified during implementation design. If a choice changes the confirmed user-visible
behavior or scope, ask one focused question rather than silently choosing a new requirement.

## Implementation decisions and handoff

- Financial data is a validated, versioned ledger snapshot in SQLite, atomically replaced on save/import.
- Monetary values use integer currency minor units. Decimal rates use exact integer ratios;
  currency conversion rounds to the nearest minor unit, with halves away from zero.
- An asset valuation is its end-of-day total, replacing the balance through that date;
  later transactions adjust the valuation normally.
- Statement/due days beyond month-end clamp to the last day. The due date is the first configured
  due day after statement close. Recorded repayments/refunds reduce the outstanding statement amount.
- Category/tag EMAs use a common history origin within each income/expense metric so their
  amounts reconcile with the overall report, subject to display rounding.
- A manually maintained valuation rate takes precedence over transaction rates on the same date.
- Automated financial checks, lint, typecheck, Expo compatibility checks, and Android bundle
  compilation are available locally. Native installation, biometric behavior, and Android file-sharing
  acceptance still need the APK built through the user's Expo portal workflow.
