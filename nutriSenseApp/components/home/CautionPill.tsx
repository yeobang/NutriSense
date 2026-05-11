/**
 * CautionPill — one caution_signal row.
 *
 * Renders inside a horizontal carousel under the hero. Each pill carries
 * one specific finding ("HRV가 평소보다 27% 낮습니다") with severity color
 * coding. Tapping opens the bottom-sheet drilldown (delegated via onPress).
 *
 * No prescriptive language, no fake numbers — content is formatted by the
 * caller. We just lay out the pill.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { PressableScale } from '@/components/shared/PressableScale';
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
    <PressableScale onPress={onPress}>
      <View style={[styles.card, { backgroundColor: bg }]}>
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
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 260,
    minHeight: 88,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.innerCard,
    gap: 6,
    ...(Elevation.soft as object),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { ...Type.body14, fontWeight: '700', flex: 1 },
  body: { ...Type.body14 },
});
