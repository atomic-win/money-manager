import React from 'react';
import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { useApp } from '../../state/AppState';

export default function TabLayout() {
  const { colors } = useApp();
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.accent, tabBarInactiveTintColor: colors.muted, tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border } }}>
    {([['index', 'Transactions', 'T'], ['accounts', 'Accounts', 'A'], ['reports', 'Reports', 'R'], ['settings', 'Settings', 'S']] as const).map(([name, title, icon]) => <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 17, fontWeight: '700' }}>{icon}</Text> }} />)}
  </Tabs>;
}
