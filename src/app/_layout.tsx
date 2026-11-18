import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../state/AppState';
import { Button, Card, Choice, ErrorText, Label, Loading, Screen, useAction } from '../components/ui';
import { createData, currencies } from '../core/model';

function AppContent() {
  const { data, ready, error, locked, authenticating, dark, colors, replace, unlock } = useApp();
  const [currency, setCurrency] = useState('');
  const action = useAction();
  if (!ready) return <Loading />;
  if (error) return <Screen title="Unable to open data"><ErrorText error={error} /><Label>Your saved data has not been replaced. Close and reopen the app, or install a compatible update.</Label></Screen>;
  if (!data) return <Screen title="Money Manager"><Card><Label bold size={20}>Your money. On your phone.</Label><Label muted>Choose your reporting currency. It stays fixed for this version; accounts can use different currencies.</Label><Choice label="Reporting currency" value={currency} options={currencies.map(c => ({ value: c, label: c }))} onChange={setCurrency} /><ErrorText error={action.error} /><Button title="Get started" disabled={!currency || action.pending} onPress={() => { void action.run(() => replace(createData(currency))); }} /></Card></Screen>;
  return <View style={{ flex: 1, backgroundColor: colors.background }}><StatusBar style={dark ? 'light' : 'dark'} /><View style={{ flex: 1, opacity: locked ? 0 : 1 }} pointerEvents={locked ? 'none' : 'auto'} importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}><Stack screenOptions={{ headerShown: false }}><Stack.Screen name="(tabs)" /></Stack></View>{locked && <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.background, justifyContent: 'center', padding: 24 }}><Card><Label bold size={24}>Money Manager is locked</Label><Label muted>Use your biometrics or device credentials to continue.</Label><ErrorText error={action.error} /><Button title={authenticating ? 'Unlocking...' : 'Unlock'} disabled={authenticating} onPress={() => { void action.run(unlock); }} /></Card></View>}</View>;
}
export default function RootLayout() { return <SafeAreaProvider><AppProvider><AppContent /></AppProvider></SafeAreaProvider>; }
