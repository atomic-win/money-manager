import * as SQLite from 'expo-sqlite';
import { defaultPreferences, ensure, parseData } from '../core/model';
import type { FinancialData, Preferences } from '../core/model';

let database: Promise<SQLite.SQLiteDatabase> | undefined;
async function open() {
  const db = await SQLite.openDatabaseAsync('money-manager.db');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  ensure((version?.user_version ?? 0) <= 1, 'Database version is newer than this app. Update the app before continuing.');
  if (!version?.user_version) {
    await db.withExclusiveTransactionAsync(async tx => {
      await tx.execAsync('CREATE TABLE IF NOT EXISTS documents (key TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL); PRAGMA user_version = 1;');
    });
  }
  return db;
}
function db() { database ??= open(); return database; }
export async function load() {
  const connection = await db();
  const financial = await connection.getFirstAsync<{ payload: string }>('SELECT payload FROM documents WHERE key = ?', 'financial');
  const settings = await connection.getFirstAsync<{ payload: string }>('SELECT payload FROM documents WHERE key = ?', 'preferences');
  let preferences = defaultPreferences;
  if (settings) {
    const raw: unknown = JSON.parse(settings.payload);
    ensure(typeof raw === 'object' && raw !== null && 'theme' in raw && ['system', 'light', 'dark'].includes(String(raw.theme)) && 'alpha' in raw && typeof raw.alpha === 'number' && raw.alpha > 0 && raw.alpha <= 1 && 'lock' in raw && typeof raw.lock === 'boolean', 'Stored preferences are invalid.');
    preferences = { theme: raw.theme as Preferences['theme'], alpha: raw.alpha, lock: raw.lock };
  }
  return { data: financial ? parseData(JSON.parse(financial.payload)) : null, preferences };
}
export async function saveFinancial(data: FinancialData) {
  const validated = parseData(data);
  const connection = await db();
  // The financial document is a single atomic ledger snapshot, including linked records.
  await connection.withExclusiveTransactionAsync(async tx => {
    await tx.runAsync('INSERT INTO documents (key, payload) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload', 'financial', JSON.stringify(validated));
  });
}
export async function savePreferences(preferences: Preferences) {
  const connection = await db();
  await connection.runAsync('INSERT INTO documents (key, payload) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload', 'preferences', JSON.stringify(preferences));
}
