import React from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';
import { Colors, Typography } from '@/constants/theme';

interface NutriLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'default' | 'white' | 'dark';
  showText?: boolean;
  horizontal?: boolean;
}

const sizeMap = {
  sm: 32,
  md: 48,
  lg: 72,
  xl: 100,
};

const textSizeMap = {
  sm: 14,
  md: 18,
  lg: 26,
  xl: 34,
};

export function NutriLogo({ size = 'md', variant = 'default', showText = true, horizontal = false }: NutriLogoProps) {
  const logoSize = sizeMap[size];
  const textSize = textSizeMap[size];

  const textColor = variant === 'white'
    ? Colors.textInverse
    : variant === 'dark'
    ? Colors.primaryDark
    : Colors.primary;

  return (
    <View style={[styles.container, horizontal && styles.horizontal]}>
      <Image
        source={require('@/assets/images/nutrisense_logo.png')}
        style={[styles.logo, { width: logoSize, height: logoSize }, variant === 'white' && styles.whiteLogo]}
        resizeMode="contain"
      />
      {showText && (
        <Text style={[
          styles.text,
          { fontSize: textSize, color: textColor },
          horizontal ? styles.textHorizontal : styles.textVertical,
        ]}>
          NUTRISENSE
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  horizontal: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {},
  whiteLogo: {
    tintColor: '#FFFFFF',
  },
  text: {
    fontWeight: '800',
    letterSpacing: 2,
  },
  textVertical: {
    marginTop: 10,
  },
  textHorizontal: {
    marginLeft: 10,
  },
});
