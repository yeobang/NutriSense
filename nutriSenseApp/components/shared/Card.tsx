import React from 'react';
import { View, ViewStyle, StyleSheet } from 'react-native';
import { Colors, BorderRadius, Shadows } from '@/constants/theme';

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  variant?: 'default' | 'elevated' | 'outlined' | 'filled' | 'soft' | 'floating';
  padding?: number;
  testID?: string;
}

export function Card({ children, style, variant = 'default', padding = 16, testID }: CardProps) {
  return (
    <View
      testID={testID}
      style={[
        styles.base,
        variant === 'elevated' && styles.elevated,
        variant === 'outlined' && styles.outlined,
        variant === 'filled' && styles.filled,
        variant === 'soft' && styles.soft,
        variant === 'floating' && styles.floating,
        { padding },
        style as ViewStyle,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    ...(Shadows.medium as object),
  },
  elevated: {
    ...(Shadows.large as object),
  },
  outlined: {
    borderWidth: 1,
    borderColor: Colors.border,
    shadowOpacity: 0,
    elevation: 0,
  },
  filled: {
    backgroundColor: Colors.primaryMuted,
    shadowOpacity: 0,
    elevation: 0,
  },
  // 'soft' = subtle muted card; no shadow, gentle background.
  soft: {
    backgroundColor: Colors.surfaceMuted,
    shadowOpacity: 0,
    elevation: 0,
  },
  // 'floating' = elevated + brighter, used for emphasis cards.
  floating: {
    backgroundColor: Colors.surface,
    ...(Shadows.large as object),
  },
});
