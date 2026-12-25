import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState as NativeAppState, useColorScheme } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { defaultPreferences, ensure, parseData } from '../core/model';
import type { FinancialData, Preferences } from '../core/model';
import { load, saveFinancial, savePreferences } from '../data/storage';

const light = { background: '#f3f5f8', surface: '#ffffff', text: '#172339', muted: '#58687c', border: '#d8dfe8', accent: '#2459b8', income: '#13764d', expense: '#bd3345' };
const dark = { background: '#10151e', surface: '#1b2431', text: '#edf2fa', muted: '#a4b2c7', border: '#354253', accent: '#8ab4ff', income: '#6ed4a6', expense: '#ff8b99' };
type Context = {
  data: FinancialData | null; preferences: Preferences; colors: typeof light; dark: boolean;
  ready: boolean; error: string | null; locked: boolean; authenticating: boolean; busy: boolean;
  update: (edit: (data: FinancialData) => FinancialData) => Promise<void>;
  replace: (data: FinancialData) => Promise<void>;
  setPreferences: (preferences: Preferences) => Promise<void>;
  unlock: () => Promise<void>; setLock: (enabled: boolean) => Promise<void>;
};
const AppContext = createContext<Context | null>(null);
export function message(error: unknown) { return error instanceof Error ? error.message : String(error); }
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<FinancialData | null>(null);
  const [preferences, setPrefs] = useState(defaultPreferences);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [authenticating, setAuthenticating] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = useRef<FinancialData | null>(null);
  const writing = useRef(false);
  const authInProgress = useRef(false);
  const prefsRef = useRef(preferences);
  const scheme = useColorScheme();
  const isDark = preferences.theme === 'dark' || (preferences.theme === 'system' && scheme === 'dark');
  useEffect(() => {
    load().then(result => {
      current.current = result.data; setData(result.data); setPrefs(result.preferences);
      prefsRef.current = result.preferences; setLocked(result.preferences.lock); setReady(true);
    }).catch(e => { setError(message(e)); setReady(true); });
  }, []);
  useEffect(() => {
    const subscription = NativeAppState.addEventListener('change', state => {
      if (state !== 'active' && prefsRef.current.lock && !authInProgress.current) setLocked(true);
    });
    return () => subscription.remove();
  }, []);
  const persist = useCallback(async (next: FinancialData) => {
    ensure(!writing.current, 'Another save is in progress. Please try again.');
    writing.current = true; setBusy(true);
    try { const validated = parseData(next); await saveFinancial(validated); current.current = validated; setData(validated); }
    finally { writing.current = false; setBusy(false); }
  }, []);
  const update = useCallback(async (edit: (data: FinancialData) => FinancialData) => {
    ensure(current.current, 'Complete first-time setup.');
    await persist(edit(current.current));
  }, [persist]);
  const setPreferences = useCallback(async (next: Preferences) => {
    ensure(next.alpha > 0 && next.alpha <= 1, 'Alpha must be greater than 0 and at most 1.');
    await savePreferences(next); prefsRef.current = next; setPrefs(next);
  }, []);
  const authenticate = useCallback(async () => {
    ensure(!authInProgress.current, 'Authentication is already in progress.');
    authInProgress.current = true; setAuthenticating(true);
    try {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Money Manager', disableDeviceFallback: false, fallbackLabel: 'Use device credentials', cancelLabel: 'Cancel' });
      ensure(result.success, result.success ? '' : `Unlock unsuccessful: ${result.error.replaceAll('_', ' ')}. You can try again.`);
    } finally { authInProgress.current = false; setAuthenticating(false); }
  }, []);
  const unlock = useCallback(async () => { await authenticate(); setLocked(false); }, [authenticate]);
  const setLock = useCallback(async (enabled: boolean) => {
    if (enabled) ensure(await LocalAuthentication.getEnrolledLevelAsync() !== LocalAuthentication.SecurityLevel.NONE, 'Set up a device PIN, password, or biometric credential in Android settings first.');
    await authenticate(); await setPreferences({ ...prefsRef.current, lock: enabled }); setLocked(false);
  }, [authenticate, setPreferences]);
  return <AppContext.Provider value={{ data, preferences, colors: isDark ? dark : light, dark: isDark, ready, error, locked, authenticating, busy, update, replace: persist, setPreferences, unlock, setLock }}>{children}</AppContext.Provider>;
}
export function useApp() { const context = useContext(AppContext); if (!context) throw new Error('App provider is missing.'); return context; }
