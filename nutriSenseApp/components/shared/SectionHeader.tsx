import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing, Typography } from '@/constants/theme';

interface SectionHeaderProps {
  section?: string;
  title: string;
  subtitle?: string;
}

export function SectionHeader({ section, title, subtitle }: SectionHeaderProps) {
  return (
    <View style={styles.container}>
      {section ? <Text style={styles.section}>{section}</Text> : null}
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  section: {
    ...Typography.labelMedium,
    color: Colors.primary,
    paddingTop: 2,
  },
  copy: {
    flex: 1,
    gap: Spacing.xs,
  },
  title: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
  },
  subtitle: {
    ...Typography.bodySmall,
    color: Colors.textSecondary,
    lineHeight: 18,
  },
});
