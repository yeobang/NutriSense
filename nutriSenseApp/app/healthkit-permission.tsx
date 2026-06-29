/**
 * HealthKit permission flow scaffold (B010).
 *
 * NOTE: This screen is scaffold-only until the development build with
 * `expo-dev-client` + `@kingstinct/react-native-healthkit` ships.
 *
 * Three paths the screen MUST handle:
 *   - granted: continue to home tab (today's recovery read)
 *   - partial: continue but flag missing scopes
 *   - denied: continue to home tab in stack-only mode (no recovery read)
 */
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  Platform,
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import { Button } from '@/components/shared/Button';
import { useLanguage } from '@/contexts/LanguageContext';
import { classifyScopeResult, requestHealthKitScopes } from '@/lib/healthkit';
import { LAST_SYNC_KEY } from '@/hooks/useWearableSync';

export default function HealthKitPermissionScreen() {
  const { language } = useLanguage();
  const isKo = language === 'ko';
  const [requesting, setRequesting] = useState(false);

  const onRequest = async () => {
    setRequesting(true);
    try {
      const result = await requestHealthKitScopes();
      const verdict = classifyScopeResult(result);
      if (verdict === 'granted') {
        // Clear throttle so the home tab sync runs immediately with new permissions.
        await AsyncStorage.removeItem(LAST_SYNC_KEY).catch(() => {});
        router.replace('/(tabs)' as never);
      } else if (verdict === 'partial') {
        await AsyncStorage.removeItem(LAST_SYNC_KEY).catch(() => {});
        Alert.alert(
          isKo ? '일부 권한이 빠졌습니다' : 'Some permissions are missing',
          isKo
            ? '일부 신호를 읽을 수 없어 회복 분석 정확도가 낮아질 수 있습니다. iOS 설정에서 권한을 추가로 허용할 수 있습니다.'
            : 'Some signals are missing, so recovery accuracy may be lower. You can allow more Health permissions later in iOS Settings.',
          [{ text: 'OK', onPress: () => router.replace('/(tabs)' as never) }],
        );
      } else {
        Alert.alert(
          isKo ? '권한이 거부되었습니다' : 'Permission denied',
          isKo
            ? '회복 데이터 없이도 영양제 스택 분석은 계속 사용할 수 있습니다. 나중에 iOS 설정에서 Health 권한을 허용할 수 있습니다.'
            : 'You can still use stack analysis without recovery data. You can enable Health permissions later in iOS Settings.',
          [{ text: 'OK', onPress: () => router.replace('/(tabs)' as never) }],
        );
      }
    } catch (e: any) {
      Alert.alert(
        isKo ? '권한 요청 실패' : 'Permission request failed',
        e?.message || (isKo ? '잠시 후 다시 시도해주세요.' : 'Please try again shortly.'),
      );
    } finally {
      setRequesting(false);
    }
  };

  const onSkip = () => router.replace('/(tabs)' as never);

  const scopes = [
    { icon: 'moon-outline', ko: '수면 시간 및 단계', en: 'Sleep duration and stages' },
    { icon: 'pulse-outline', ko: '심박수', en: 'Heart rate' },
    { icon: 'heart-outline', ko: '안정시 심박수', en: 'Resting heart rate' },
    { icon: 'analytics-outline', ko: '심박변동성 (HRV)', en: 'Heart rate variability' },
    { icon: 'fitness-outline', ko: '운동 기록', en: 'Workouts' },
  ] as const;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <Ionicons name="heart-circle-outline" size={64} color={Colors.primary} />
        </View>
        <Text style={styles.title}>
          {isKo ? 'Apple Health 연결' : 'Connect Apple Health'}
        </Text>
        <Text style={styles.subtitle}>
          {isKo
            ? 'NUTRISENSE는 수면, 심박수, HRV, 운동 기록을 읽어 오늘의 회복 상태를 해석합니다.'
            : "NUTRISENSE reads sleep, heart rate, HRV, and workouts to interpret today's recovery."}
        </Text>

        <View style={styles.scopeList}>
          {scopes.map((scope, idx) => (
            <View key={idx} style={styles.scopeRow}>
              <Ionicons
                name={scope.icon as keyof typeof Ionicons.glyphMap}
                size={22}
                color={Colors.textSecondary}
              />
              <Text style={styles.scopeLabel}>{isKo ? scope.ko : scope.en}</Text>
            </View>
          ))}
        </View>

        <View style={styles.privacyBox}>
          <Ionicons name="lock-closed-outline" size={18} color={Colors.textSecondary} />
          <Text style={styles.privacyText}>
            {isKo
              ? '원본 분 단위 Health 데이터는 휴대폰 밖으로 전송하지 않습니다. 대신 수면 시간, 안정시 심박수, HRV 같은 일별 요약으로 처리한 값만 안전하게 서버로 보내 회복 분석에 사용합니다.'
              : 'Minute-level Health data never leaves your phone. Only per-day summaries such as sleep, resting heart rate, and HRV are securely sent to our server for recovery analysis.'}
          </Text>
        </View>

        {Platform.OS !== 'ios' && (
          <View style={styles.androidNote}>
            <Text style={styles.androidNoteText}>
              {isKo
                ? 'Android에서는 회복 데이터 연동을 지원하지 않습니다. 영양제 스택 관리는 계속 사용할 수 있습니다.'
                : 'Recovery data is iOS-only for now. Stack management still works on Android.'}
            </Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <Button
          title={
            requesting
              ? (isKo ? '요청 중...' : 'Requesting...')
              : (isKo ? '권한 요청' : 'Request access')
          }
          onPress={onRequest}
          disabled={requesting || Platform.OS !== 'ios'}
        />
        <Text style={styles.skipBtn} onPress={onSkip}>
          {isKo ? '나중에 하기' : 'Skip for now'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: 140 },
  iconWrap: { alignItems: 'center', marginVertical: Spacing.lg },
  title: { ...Typography.titleL, color: Colors.textPrimary, textAlign: 'center', marginBottom: Spacing.xs },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
  scopeList: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  scopeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  scopeLabel: { ...Typography.body, color: Colors.textPrimary, flex: 1 },
  privacyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceMuted,
    marginBottom: Spacing.md,
  },
  privacyText: { ...Typography.caption, color: Colors.textSecondary, flex: 1 },
  androidNote: {
    padding: Spacing.sm,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  androidNoteText: { ...Typography.caption, color: Colors.textSecondary },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: Spacing.lg,
    backgroundColor: Colors.background,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: Spacing.sm,
  },
  skipBtn: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center', padding: Spacing.sm },
});
