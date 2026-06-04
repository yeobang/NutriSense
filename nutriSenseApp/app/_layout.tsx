import { useEffect, useRef, Component } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ScanContextProvider } from '@/contexts/ScanContext';
import { registerPushDevice } from '@/lib/push-notifications';

// TEMPORARY DIAGNOSTIC — remove after identifying the black screen error
class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, backgroundColor: '#c00', justifyContent: 'center', padding: 20 }}>
          <ScrollView>
            <Text style={{ color: '#fff', fontSize: 16, fontWeight: 'bold', marginBottom: 10 }}>
              JS ERROR (diagnostic build)
            </Text>
            <Text style={{ color: '#fff', fontSize: 13 }}>
              {this.state.error.toString()}
            </Text>
            <Text style={{ color: '#ffcccc', fontSize: 11, marginTop: 10 }}>
              {this.state.error.stack}
            </Text>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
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
    <ErrorBoundary>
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
    </ErrorBoundary>
  );
}
