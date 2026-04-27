import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, ViewStyle } from 'react-native';
import { Colors } from '@/constants/theme';

// ---------------------------------------------------------------------------
// SkeletonLoader — animated shimmer placeholder for loading states.
//
// Use when isLoading is true in useProfile, useSupplementLogs,
// useSupplementCatalog, or any other async data hook.
//
// Design intent:
//   - Matches the layout of the content it replaces (shape-driven)
//   - Subtle shimmer animation (opacity 0.4 → 0.9 → 0.4)
//   - Consistent with the NutriSense color palette
//
// Usage:
//   <SkeletonLoader width={240} height={20} borderRadius={6} />
//   <SkeletonLoader style={{ marginBottom: 8 }} width="100%" height={56} />
//
// Preset compositions:
//   <SkeletonCard />      — full card placeholder (name + 2 lines + badge)
//   <SkeletonListItem />  — row placeholder (icon + 2 lines)
//   <SkeletonBadge />     — small tag placeholder
// ---------------------------------------------------------------------------

interface SkeletonLoaderProps {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export function SkeletonLoader({
  width = '100%',
  height = 16,
  borderRadius = 8,
  style,
}: SkeletonLoaderProps) {
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const shimmer = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.4,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );
    shimmer.start();
    return () => shimmer.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width: width as any,
          height,
          borderRadius,
          backgroundColor: Colors.border,
          opacity,
        },
        style,
      ]}
    />
  );
}

// ---------------------------------------------------------------------------
// Preset compositions
// ---------------------------------------------------------------------------

/** Skeleton for a supplement log card (name + subtitle + classification badge). */
export function SkeletonCard({ style }: { style?: ViewStyle }) {
  return (
    <View style={[styles.card, style]}>
      <View style={styles.cardHeader}>
        <SkeletonLoader width={32} height={32} borderRadius={8} />
        <View style={styles.cardHeaderText}>
          <SkeletonLoader width="60%" height={14} borderRadius={6} />
          <SkeletonLoader width="40%" height={11} borderRadius={5} style={{ marginTop: 6 }} />
        </View>
        <SkeletonLoader width={56} height={24} borderRadius={12} />
      </View>
      <View style={styles.cardBody}>
        <SkeletonLoader width="100%" height={8} borderRadius={4} />
        <SkeletonLoader width="80%" height={8} borderRadius={4} style={{ marginTop: 6 }} />
      </View>
    </View>
  );
}

/** Skeleton for a catalog list item (dot + name + category). */
export function SkeletonListItem({ style }: { style?: ViewStyle }) {
  return (
    <View style={[styles.listItem, style]}>
      <SkeletonLoader width={36} height={36} borderRadius={18} />
      <View style={styles.listItemText}>
        <SkeletonLoader width="55%" height={13} borderRadius={6} />
        <SkeletonLoader width="35%" height={10} borderRadius={5} style={{ marginTop: 5 }} />
      </View>
    </View>
  );
}

/** Skeleton for a small classification badge. */
export function SkeletonBadge({ style }: { style?: ViewStyle }) {
  return <SkeletonLoader width={64} height={22} borderRadius={11} style={style} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    gap: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardHeaderText: {
    flex: 1,
    gap: 0,
  },
  cardBody: {
    gap: 0,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  listItemText: {
    flex: 1,
    gap: 0,
  },
});
