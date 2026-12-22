import { cpSync } from 'node:fs'

for (const name of ['accounts', 'expense-categories']) {
  cpSync(`src/config/${name}.example.json`, `src/config/${name}.json`, { force: false })
}
