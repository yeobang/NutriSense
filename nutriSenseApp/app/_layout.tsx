import { Stack } from 'expo-router';

// DIAGNOSTIC BUILD 28 — absolute minimum layout, no providers, no gesture handler, no reanimated
// If index.tsx still doesn't show → react-native-screens Stack is broken on iOS 26
// If index.tsx shows → one of the removed providers is the problem
export default function RootLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }} />
  );
}
