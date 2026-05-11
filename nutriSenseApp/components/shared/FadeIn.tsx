/**
 * FadeIn — entry animation primitive.
 *
 * Default: fade from 0 → 1 with a 4px upward translate, eased on Motion.out.
 * `index` staggers children when they share a parent (each child waits
 * `index * stagger` ms before starting).
 *
 * Use this instead of bare Animated.View + useEffect because:
 *  1) the timing curve / duration come from Motion tokens (no raw numbers)
 *  2) translate distance is consistent across the app
 *  3) staggering is opt-in via prop, not bespoke per screen
 */
import React, { useEffect } from 'react';
import { Easing } from 'react-native-reanimated';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { Motion } from '@/constants/theme';

interface FadeInProps {
  /** 0-based child index — multiplied by `stagger` for the delay. */
  index?: number;
  /** Per-step stagger (ms). Default: instant motion step (120ms). */
  stagger?: number;
  /** Override total reveal duration. Default: Motion.duration.base (300ms). */
  duration?: number;
  /** Vertical translate distance in dp. Default 4. Negative = comes from below. */
  translateY?: number;
  style?: React.ComponentProps<typeof Animated.View>['style'];
  children: React.ReactNode;
}

export function FadeIn({
  index = 0,
  stagger = Motion.duration.instant,
  duration = Motion.duration.base,
  translateY = 4,
  style,
  children,
}: FadeInProps) {
  const opacity = useSharedValue(0);
  const offset = useSharedValue(translateY);

  useEffect(() => {
    const delay = index * stagger;
    const config = {
      duration,
      easing: Easing.bezier(...Motion.easing.out),
    };
    opacity.value = withDelay(delay, withTiming(1, config));
    offset.value = withDelay(delay, withTiming(0, config));
  }, [index, stagger, duration, opacity, offset]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: offset.value }],
  }));

  return <Animated.View style={[animatedStyle, style]}>{children}</Animated.View>;
}
