import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';
import { AuthProvider } from '@/contexts/AuthContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ScanContextProvider } from '@/contexts/ScanContext';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  return (
    // GestureHandlerRootView is REQUIRED at the root before any Gesture
    // Handler / Reanimated Gesture API can mount. Without it, components
    // that use GestureDetector (PressableScale on the home tab, drag
    // sheets, swipe rows) throw a "GestureDetector must be used as a
    // descendant of GestureHandlerRootView" render error. flex: 1 makes
    // it fill the screen the same way the bare Stack used to.
    //
    // AuthProvider must wrap LanguageProvider (and all other providers) so that
    // useAuth() is available anywhere in the tree. It bootstraps the Supabase
    // session from AsyncStorage on mount and listens for auth state changes.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <LanguageProvider>
          <ScanContextProvider>
            <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ headerShown: false }} />
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
            <Stack.Screen name="profile-setup" options={{ headerShown: false }} />
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="front-scan"
              options={{
                headerShown: false,
                presentation: 'modal',
                animation: 'slide_from_bottom',
              }}
            />
            <Stack.Screen
              name="ocr-review"
              options={{
                headerShown: false,
                presentation: 'modal',
                animation: 'slide_from_bottom',
              }}
            />
            <Stack.Screen
              name="result-summary"
              options={{
                headerShown: false,
                animation: 'slide_from_right',
              }}
            />
            <Stack.Screen
              name="nutrient-detail"
              options={{
                headerShown: false,
                animation: 'slide_from_right',
              }}
            />
            <Stack.Screen
              name="add-supplement"
              options={{
                headerShown: false,
                presentation: 'modal',
                animation: 'slide_from_bottom',
              }}
            />
            </Stack>
            <StatusBar style="auto" />
          </ScanContextProvider>
        </LanguageProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}
