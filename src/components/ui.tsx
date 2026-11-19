import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { message, useApp } from '../state/AppState';
import { DragScroll } from './DragScroll';

export function Label({ children, muted = false, size = 14, bold = false, color }: { children: React.ReactNode; muted?: boolean; size?: number; bold?: boolean; color?: string }) {
  const { colors } = useApp();
  return <Text style={{ color: color ?? (muted ? colors.muted : colors.text), fontSize: size, fontWeight: bold ? '700' : '400' }}>{children}</Text>;
}
export function Card({ children }: { children: React.ReactNode }) { const { colors } = useApp(); return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>{children}</View>; }
export function Row({ children }: { children: React.ReactNode }) { return <View style={styles.row}>{children}</View>; }
export function Button({ title, onPress, danger = false, disabled = false, small = false }: { title: string; onPress: () => void; danger?: boolean; disabled?: boolean; small?: boolean }) {
  const { colors } = useApp();
  return <Pressable accessibilityRole="button" accessibilityLabel={title} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, { borderColor: danger ? colors.expense : colors.accent, opacity: disabled ? 0.4 : pressed ? 0.6 : 1, paddingHorizontal: small ? 10 : 14 }]}><Label bold color={danger ? colors.expense : colors.accent}>{title}</Label></Pressable>;
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { colors } = useApp();
  return <View style={{ gap: 5 }}><Label muted>{label}</Label><TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} {...props} style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }, props.style]} /></View>;
}
export function Choice({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const { colors, locked } = useApp();
  const [open, setOpen] = useState(false);
  return <View style={{ gap: 5 }}><Label muted>{label}</Label><Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={[styles.input, { borderColor: colors.border, backgroundColor: colors.background }]}><Label>{options.find(o => o.value === value)?.label ?? 'Choose...'}</Label></Pressable>
    <Modal visible={open && !locked} animationType="slide" onRequestClose={() => setOpen(false)}><SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><ScrollView contentContainerStyle={styles.screen}><Row><Label bold size={20}>{label}</Label><Button title="Close" onPress={() => setOpen(false)} /></Row>{options.map(option => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: option.value === value }} onPress={() => { onChange(option.value); setOpen(false); }} style={[styles.choice, { backgroundColor: option.value === value ? colors.surface : colors.background, borderColor: colors.border }]}><Label bold={option.value === value}>{option.label}</Label></Pressable>)}{!options.length && <Label muted>No options yet. Add one in Settings or Accounts.</Label>}</ScrollView></SafeAreaView></Modal>
  </View>;
}
export function Screen({ title, children, action, scrollEnabled = true }: { title: string; children: React.ReactNode; action?: React.ReactNode; scrollEnabled?: boolean }) {
  const { colors } = useApp();
  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}><DragScroll scrollEnabled={scrollEnabled} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.screen}><Row><Label bold size={24}>{title}</Label>{action}</Row>{children}</DragScroll></SafeAreaView>;
}
export function Sheet({ title, visible, onClose, children }: { title: string; visible: boolean; onClose: () => void; children: React.ReactNode }) {
  const { colors, locked } = useApp();
  return <Modal visible={visible && !locked} animationType="slide" onRequestClose={onClose}><SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.screen}><Row><Label bold size={22}>{title}</Label><Button title="Close" onPress={onClose} /></Row>{children}</ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>;
}
export function ErrorText({ error }: { error: string | null }) { const { colors } = useApp(); return error ? <Text accessibilityRole="alert" style={{ color: colors.expense, paddingVertical: 8 }}>{error}</Text> : null; }
export function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const run = async (action: () => Promise<void>) => { setError(null); setPending(true); try { await action(); } catch (e) { setError(message(e)); } finally { setPending(false); } };
  return { error, setError, pending, run };
}
export function Loading() { return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><ActivityIndicator size="large" /></View>; }
export const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 36, gap: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  card: { padding: 14, borderRadius: 12, borderWidth: 1, gap: 10 },
  button: { minHeight: 44, paddingVertical: 10, borderWidth: 1, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 8, padding: 12, minHeight: 46, fontSize: 16 },
  choice: { padding: 16, minHeight: 48, borderBottomWidth: 1 },
});
