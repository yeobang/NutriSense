import { useEffect, useRef } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ScanContextProvider } from '@/contexts/ScanContext';
import { registerPushDevice } from '@/lib/push-notifications';

function PushBootstrap() {
  const { session } = useAuth();
  const registeredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!session) return;
    const sessionKey = session.access_token;
    if (registeredFor.current === sessionKey) return;
    registeredFor.current = sessionKey;
    void registerPushDevice(session);
  }, [session]);

  return null;
}

export const unstable_settings = {
  anchor: '(tabs)',
};

// GestureHandlerRootView is REQUIRED at the root for react-native-gesture-handler.
// AuthProvider bootstraps the Supabase session from AsyncStorage on mount.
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
