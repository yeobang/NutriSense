/**
 * PressableScale — every tappable surface gets a spring scale on press.
 *
 * Wraps a child with a Reanimated press animation so the home tab (and any
 * future surface that opts in) feels alive without bespoke gesture code at
 * each call site.
 *
 * Why Reanimated + Gesture Handler: react-native Pressable's built-in
 * Android ripple / iOS opacity doesn't compose with our visual system —
 * we want the entire card to *physically* respond, not just the touch
 * highlight overlay. Spring + scale is the platform-agnostic answer.
 */
import React from 'react';
import { GestureDetector, Gesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { Motion } from '@/constants/theme';

interface PressableScaleProps {
  onPress?: () => void;
  scaleTo?: number;
  disabled?: boolean;
  /** Forwarded to the wrapper. Use for marginBottom etc. — NOT padding (put that on the child). */
  style?: React.ComponentProps<typeof Animated.View>['style'];
  testID?: string;
  children: React.ReactNode;
}

export function PressableScale({
  onPress,
  scaleTo = 0.97,
  disabled = false,
  style,
  testID,
  children,
}: PressableScaleProps) {
  const scale = useSharedValue(1);

  const tap = Gesture.Tap()
    .enabled(!disabled)
    .maxDuration(700)
    .onBegin(() => {
      scale.value = withSpring(scaleTo, Motion.spring.press);
    })
    .onFinalize(() => {
      scale.value = withSpring(1, Motion.spring.press);
    })
    .onEnd(() => {
      if (onPress) onPress();
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={tap}>
      <Animated.View
        testID={testID}
        style={[animatedStyle, style]}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
