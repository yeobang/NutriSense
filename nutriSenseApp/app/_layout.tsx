import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ScanContextProvider } from '@/contexts/ScanContext';
import { registerPushDevice } from '@/lib/push-notifications';

// Capture fatal JS exceptions and show them as an Alert instead of silently crashing.
// This is a diagnostic aid to see the actual error message on-device in TestFlight.
// Remove once the crash root cause is confirmed.
if (typeof ErrorUtils !== 'undefined') {
  ErrorUtils.setGlobalHandler((error: Error, isFatal?: boolean) => {
    if (isFatal) {
      const msg = `[FATAL] ${error?.message ?? String(error)}\n\n${String(error?.stack ?? '').slice(0, 600)}`;
      // eslint-disable-next-line no-console
      console.error(msg);
      // Show on device so we can read it from a TestFlight build.
      Alert.alert('앱 오류 (진단용)', msg);
    }
  });
}

/**
 * Best-effort push token registration once a session is available (B019).
 *
 * Lives inside AuthProvider so it can read the session, but renders nothing.
 * Per-session ref guards against double registration when the auth context
 * re-renders for an unrelated reason (token refresh).
 */
function PushBootstrap() {
  const { session } = useAuth();
  const registeredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!session) return;
    const sessionKey = session.access_token;
    if (registeredFor.current === sessionKey) return;
    registeredFor.current = sessionKey;
    // Fire-and-forget; failures are swallowed inside registerPushDevice.
    void registerPushDevice(session);
  }, [session]);

  return null;
}

export const unstable_settings = {
  anchor: '(tabs)',
};

// Root layout wrapping order:
//   GestureHandlerRootView → AuthProvider → LanguageProvider → ScanContextProvider → Stack
// GestureHandlerRootView is REQUIRED at the root for react-native-gesture-handler's
// GestureDetector (used by PressableScale on the home tab) to mount without throwing.
// AuthProvider wraps the rest so useAuth() is available everywhere; it bootstraps the
// Supabase session from AsyncStorage on mount and listens for auth state changes.
export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AuthProvider>
        <PushBootstrap />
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
              <Stack.Screen
                name="health-history"
                options={{
                  headerShown: false,
                  animation: 'slide_from_right',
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
