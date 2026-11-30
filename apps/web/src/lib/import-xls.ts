import { read, utils } from 'xlsx'
import { parseTransactionDateTime } from './dates'

export interface AccountConfig {
  investmentAccounts: string[]
  defaultAccounts: string[]
}

export interface ExpenseCategoryConfig {
  categoryTypes: Record<string, string[]>
}

export interface ImportSummary {
  incomePaise: number
  investmentPaise: number
  expensePaise: number
  surplusPaise: number
  transactionCount: number
}

export interface DatedAmounts {
  date: string
  incomePaise: number
  investmentPaise: number
  expensePaise: number
  expenseCategoryType?: string
  expenseDetails?: ExpenseDetails
}

export interface ExpenseDetails {
  rowNumber: number
  category: string
  subcategory: string
  dateTime: string
  account: string
  note: string
  tag: string
  description: string
  originalAmount: string
  currency: string
}

export interface ImportResult {
  summary: ImportSummary
  transactions: DatedAmounts[]
}

export class ImportError extends Error {
  readonly issues: string[]

  constructor(issues: string[]) {
    super('The file could not be imported.')
    this.name = 'ImportError'
    this.issues = issues
  }
}

const headers = [
  'Date', 'Account', 'Category', 'Subcategory', 'Note', 'INR',
  'Income/Expense', 'Tag', 'Description', 'Amount', 'Currency', 'Account',
]

function configuredAccounts(config: AccountConfig) {
  const accounts = new Set<string>()
  const issues: string[] = []

  for (const key of ['investmentAccounts', 'defaultAccounts'] as const) {
    if (!Array.isArray(config[key])) {
      issues.push(`Config: ${key} must be a list of account names.`)
      continue
    }
    for (const name of config[key]) {
      if (typeof name !== 'string' || !name.trim() || name !== name.trim()) {
        issues.push(`Config: ${key} contains an invalid name. Use nonempty names without surrounding spaces.`)
      } else if (accounts.has(name)) {
        issues.push(`Config: "${name}" is listed more than once. Each account must belong to exactly one list.`)
      } else {
        accounts.add(name)
      }
    }
  }

  if (issues.length) throw new ImportError(issues)
  return { accounts, investments: new Set(config.investmentAccounts) }
}

function amountInPaise(value: unknown): number | undefined {
  if (typeof value === 'string') {
    const text = value.trim()
    // Accept ungrouped, international, and Indian digit grouping, but not malformed commas.
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(text)) {
      return undefined
    }
    value = Number(text.replaceAll(',', ''))
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined
  }
  const paise = Math.round(value * 100)
  if (!Number.isSafeInteger(paise) || Math.abs(value * 100 - paise) > 0.000001) {
    return undefined
  }
  return paise
}

const isBlank = (value: unknown) => value == null || (typeof value === 'string' && !value.trim())
const textCell = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const displayCell = (value: unknown) => value == null ? '' : String(value)

function configuredCategoryTypes(config: ExpenseCategoryConfig): Map<string, string> {
  if (typeof config.categoryTypes !== 'object' || config.categoryTypes === null || Array.isArray(config.categoryTypes)) {
    throw new ImportError(['Config: categoryTypes must map category type names to lists of expense categories.'])
  }
  const categoryTypes = new Map<string, string>()
  const issues: string[] = []
  for (const [type, categories] of Object.entries(config.categoryTypes)) {
    if (!type.trim() || type !== type.trim()) {
      issues.push('Config: category type names must be nonempty and have no surrounding spaces.')
    }
    if (!Array.isArray(categories)) {
      issues.push(`Config: category type "${type}" must contain a list of expense category names.`)
      continue
    }
    for (const category of categories) {
      if (typeof category !== 'string' || !category.trim() || category !== category.trim()) {
        issues.push(`Config: "${type}" contains an invalid expense category. Use nonempty names without surrounding spaces.`)
      } else if (categoryTypes.has(category)) {
        issues.push(`Config: expense category "${category}" is listed more than once. Each category must belong to exactly one type.`)
      } else {
        categoryTypes.set(category, type)
      }
    }
  }
  if (issues.length) throw new ImportError(issues)
  return categoryTypes
}

export function importXls(data: ArrayBuffer, config: AccountConfig, categoryConfig: ExpenseCategoryConfig): ImportResult {
  const { accounts, investments } = configuredAccounts(config)
  const categoryTypes = configuredCategoryTypes(categoryConfig)
  let workbook
  try {
    workbook = read(data, { type: 'array', raw: true })
  } catch (cause) {
    throw new ImportError([
      `Cannot read this spreadsheet. Upload an unencrypted Excel (.xlsx or .xls) export. ${cause instanceof Error ? cause.message : 'The file is unreadable.'}`,
    ])
  }

  const sheets = workbook.SheetNames.flatMap((name) => {
    const sheet = workbook.Sheets[name]
    if (!sheet?.['!ref']) return []
    const rows = utils.sheet_to_json<unknown[]>(sheet, {
      header: 1, defval: null, blankrows: true, raw: true, range: 0,
    })
    return rows.some((row) => row.some((cell) => !isBlank(cell))) ? [{ name, rows }] : []
  })

  const sheet = sheets[0]
  if (sheets.length !== 1 || !sheet) {
    throw new ImportError(['Upload an Excel file with exactly one nonempty transaction sheet.'])
  }
  const headerIndex = sheet.rows.findIndex((row) => row.some((cell) => !isBlank(cell)))
  const header = sheet.rows[headerIndex]
  if (!header || !headers.every((name, index) => textCell(header[index]) === name)
    || header.slice(headers.length).some((cell) => !isBlank(cell))) {
    throw new ImportError([
      `Sheet "${sheet.name}" must start with these columns in this order: ${headers.join(', ')}. Keep both Account columns.`,
    ])
  }

  const issues: string[] = []
  const unlisted = new Set<string>()
  const unlistedCategories = new Set<string>()
  const transactions: DatedAmounts[] = []
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904)

  for (let index = headerIndex + 1; index < sheet.rows.length; index++) {
    const row = sheet.rows[index]
    if (!row || row.every(isBlank)) continue
    const location = `Row ${index + 1}`
    const account = textCell(row[1])
    const type = textCell(row[6])
    const destination = type === 'Transfer-Out' ? textCell(row[2]) : ''
    const paise = amountInPaise(row[5])
    const dateTime = parseTransactionDateTime(row[0], date1904)
    const date = dateTime?.date
    const category = textCell(row[2])
    const expenseCategoryType = type === 'Expense' ? categoryTypes.get(category) : undefined

    if (type === 'Expense') {
      if (!category) issues.push(`${location}: an Expense needs a category in the Category column.`)
      else if (expenseCategoryType === undefined) unlistedCategories.add(category)
    }
    if (!date) issues.push(`${location}: Date must be a valid DD-MM-YYYY date, optionally with HH:mm:ss, or an Excel date cell.`)
    if (!account) issues.push(`${location}: the first Account column must contain an account name.`)
    if (account && !accounts.has(account)) unlisted.add(account)
    if (type === 'Transfer-Out') {
      if (!destination) issues.push(`${location}: a Transfer-Out needs a destination account in Category.`)
      if (destination && !accounts.has(destination)) unlisted.add(destination)
    }
    if (paise === undefined) {
      issues.push(`${location}: INR must be a nonnegative amount with at most two decimal places, within the supported numeric range.`)
    }
    if (type !== 'Income' && type !== 'Expense' && type !== 'Transfer-Out') {
      issues.push(`${location}: unsupported Income/Expense value "${textCell(row[6])}". Use Income, Expense, or Transfer-Out.`)
      continue
    }
    if (paise === undefined || !date || !account || (type === 'Transfer-Out' && !destination)) continue

    const sourceIsInvestment = investments.has(account)
    let investmentPaise = 0
    if (type === 'Income' && sourceIsInvestment) investmentPaise = paise
    if (type === 'Expense' && sourceIsInvestment) investmentPaise = -paise
    if (type === 'Transfer-Out') {
      investmentPaise = (Number(investments.has(destination)) - Number(sourceIsInvestment)) * paise
    }
    transactions.push({
      date,
      incomePaise: type === 'Income' ? paise : 0,
      expensePaise: type === 'Expense' ? paise : 0,
      investmentPaise,
      ...(expenseCategoryType === undefined ? {} : { expenseCategoryType }),
      ...(type === 'Expense' ? {
        expenseDetails: {
          rowNumber: index + 1,
          category,
          subcategory: displayCell(row[3]).trim(),
          dateTime: dateTime?.time ? `${date}T${dateTime.time}` : date,
          account,
          note: displayCell(row[4]),
          tag: displayCell(row[7]),
          description: displayCell(row[8]),
          originalAmount: displayCell(row[9]),
          currency: displayCell(row[10]).trim(),
        },
      } : {}),
    })
  }

  if (unlisted.size) {
    issues.unshift(...[...unlisted].sort().map((name) => `Unlisted account: "${name}". Add it to apps/web/src/config/accounts.json and upload again.`))
  }
  issues.push(...[...unlistedCategories].sort().map((category) =>
    `Unlisted expense category: "${category}". Add it to apps/web/src/config/expense-categories.json and upload again.`))
  if (!transactions.length && !issues.length) issues.push('The spreadsheet contains no transactions.')
  if (issues.length) throw new ImportError(issues)

  return { summary: summarizeTransactions(transactions), transactions }
}

export function summarizeTransactions(transactions: DatedAmounts[]): ImportSummary {
  let income = 0n
  let expense = 0n
  let investment = 0n
  for (const transaction of transactions) {
    income += BigInt(transaction.incomePaise)
    expense += BigInt(transaction.expensePaise)
    investment += BigInt(transaction.investmentPaise)
  }
  const surplus = income - expense - investment
  const limit = BigInt(Number.MAX_SAFE_INTEGER)
  if ([income, expense, investment, surplus].some((amount) => amount > limit || amount < -limit)) {
    throw new ImportError(['The calculated totals exceed the supported numeric range.'])
  }

  return {
    incomePaise: Number(income),
    investmentPaise: Number(investment),
    expensePaise: Number(expense),
    surplusPaise: Number(surplus),
    transactionCount: transactions.length,
  }
}
