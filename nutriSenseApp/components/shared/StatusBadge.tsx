import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Typography } from '@/constants/theme';

type Tone = 'keep' | 'reduce' | 'warning' | 'info';

interface StatusBadgeProps {
  label: string;
  tone?: Tone;
  size?: 'sm' | 'md';
  icon?: React.ComponentProps<typeof Ionicons>['name'];
}

const toneStyles: Record<Tone, { bg: string; fg: string }> = {
  keep: { bg: Colors.successLight, fg: Colors.success },
  reduce: { bg: Colors.errorLight, fg: Colors.error },
  warning: { bg: Colors.warningLight, fg: Colors.warning },
  info: { bg: Colors.accentLight, fg: Colors.primary },
};

export function StatusBadge({ label, tone = 'info', size = 'md', icon }: StatusBadgeProps) {
  const palette = toneStyles[tone];
  const isSmall = size === 'sm';

  return (
    <View style={[styles.badge, isSmall && styles.badgeSmall, { backgroundColor: palette.bg }]}>
      {icon ? <Ionicons name={icon} size={isSmall ? 12 : 14} color={palette.fg} /> : null}
      <Text style={[styles.label, isSmall && styles.labelSmall, { color: palette.fg }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeSmall: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  label: {
    ...Typography.labelMedium,
  },
  labelSmall: {
    ...Typography.labelSmall,
  },
});
