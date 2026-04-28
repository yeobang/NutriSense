import React from 'react';
import { BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import * as Haptics from 'expo-haptics';
import { Platform, Pressable } from 'react-native';

export function HapticTab(props: BottomTabBarButtonProps) {
  // BottomTabBarButtonProps and Pressable's prop union differ on ref / children
  // shape; cast keeps the spread without us re-deriving the full prop type.
  const pressableProps = props as unknown as React.ComponentProps<typeof Pressable>;
  return (
    <Pressable
      {...pressableProps}
      onPressIn={(event) => {
        if (Platform.OS === 'ios') {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        pressableProps.onPressIn?.(event);
      }}
    />
  );
}
