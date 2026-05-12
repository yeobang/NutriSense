/**
 * CautionPill — one caution_signal row.
 *
 * Renders inside a horizontal carousel under the hero. Each pill carries
 * one specific finding ("HRV가 27% 낮습니다") with severity color coding.
 * Tap fires `onPress` — the home tab routes to an Alert with the long-form
 * explanation.
 *
 * Tap handling note (2026-05-12): we deliberately use React Native's
 * built-in Pressable here, NOT the shared PressableScale (Gesture Handler).
 * Inside a horizontal ScrollView, Gesture Handler's tap detector races the
 * scroll gesture and on some iOS builds that race crashed the app — user
 * report. Pressable bubbles cleanly via the standard responder system and
 * never fights the parent scroller.
 *
 * No prescriptive language, no fake numbers — content is formatted by the
 * caller. We just lay out the pill.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Colors, Elevation, Radius, Spacing, Type } from '@/constants/theme';

type Severity = 'info' | 'caution' | 'high';

const SEVERITY_BG: Record<Severity, string> = {
  info: '#F1F2F0',
  caution: '#FCEFE0',
  high: '#FEE4E4',
};
const SEVERITY_FG: Record<Severity, string> = {
  info: Colors.textPrimary,
  caution: '#7A3D04',
  high: '#7A0B0B',
};
const SEVERITY_ICON: Record<Severity, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle-outline',
  caution: 'alert-circle-outline',
  high: 'warning-outline',
};

interface CautionPillProps {
  severity: Severity;
  /** Short headline — one line max. */
  title: string;
  /** Optional one-line detail. */
  body?: string;
  onPress?: () => void;
}

export function CautionPill({ severity, title, body, onPress }: CautionPillProps) {
  const bg = SEVERITY_BG[severity];
  const fg = SEVERITY_FG[severity];
  const icon = SEVERITY_ICON[severity];

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: 'rgba(0,0,0,0.06)' }}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: bg },
        pressed && styles.cardPressed,
      ]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={title}
    >
      <View style={styles.row}>
        <Ionicons name={icon} size={16} color={fg} />
        <Text style={[styles.title, { color: fg }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {body ? (
        <Text style={[styles.body, { color: fg, opacity: 0.85 }]} numberOfLines={2}>
          {body}
        </Text>
      ) : null}
      {onPress ? (
        <View style={styles.hintRow}>
          <Text style={[styles.hint, { color: fg, opacity: 0.65 }]}>
            자세히 보기
          </Text>
          <Ionicons name="chevron-forward" size={11} color={fg} style={{ opacity: 0.65 }} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 260,
    minHeight: 96,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.innerCard,
    gap: 6,
    ...(Elevation.soft as object),
  },
  cardPressed: { opacity: 0.78 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { ...Type.body14, fontWeight: '700', flex: 1 },
  body: { ...Type.body14 },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 'auto',
  },
  hint: { ...Type.caption11, fontWeight: '600' },
});
