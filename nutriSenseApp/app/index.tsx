import { useEffect } from 'react';
import { View, Text, Alert } from 'react-native';
import { router } from 'expo-router';

// DIAGNOSTIC BUILD 25 — absolute minimum to test if index route mounts at all
export default function Index() {
  useEffect(() => {
    Alert.alert('JS 실행됨', 'index.tsx 마운트 성공');
    const timer = setTimeout(() => {
      router.replace('/onboarding');
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#e74c3c', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontSize: 32, fontWeight: 'bold' }}>INDEX</Text>
      <Text style={{ color: '#fff', fontSize: 16, marginTop: 12 }}>JS is running</Text>
    </View>
  );
}
