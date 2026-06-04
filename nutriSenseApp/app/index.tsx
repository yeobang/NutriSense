import { useEffect } from 'react';
import { View, Text, Alert, Settings } from 'react-native';
import { router } from 'expo-router';

// DIAGNOSTIC BUILD 26 — reads NSUserDefaults to surface which native void method threw on iOS 26
export default function Index() {
  useEffect(() => {
    const exception = Settings.get('RCTVoidMethodException');
    if (exception) {
      Alert.alert('iOS 26 Exception Found', String(exception));
    } else {
      Alert.alert('No Exception', 'performVoidMethodInvocation did not catch anything');
    }
    const timer = setTimeout(() => {
      router.replace('/onboarding');
    }, 5000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#e74c3c', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontSize: 28, fontWeight: 'bold' }}>INDEX</Text>
      <Text style={{ color: '#fff', fontSize: 14, marginTop: 8 }}>Check Alert for iOS 26 exception info</Text>
    </View>
  );
}
