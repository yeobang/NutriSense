import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/AuthContext';
import { listConsents, type ConsentRecord } from '@/lib/backend-api';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

const SCOPE_LABEL: Record<string, string> = {
  terms_of_service: '서비스 이용약관',
  privacy_policy: '개인정보처리방침',
  health_data_processing: '건강 데이터 처리',
  wearable_sync: '웨어러블 동기화',
  ai_explanation: 'AI 설명 서비스',
  marketing_email: '마케팅 이메일',
};

export default function ConsentHistoryScreen() {
  const { session } = useAuth();
  const [records, setRecords] = useState<ConsentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) { setLoading(false); return; }
    listConsents(session)
      .then((r) => setRecords(r.records))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [session]);

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>동의 내역</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : records.length === 0 ? (
        <View style={styles.centered}>
          <Ionicons name="document-text-outline" size={36} color={Colors.textTertiary} />
          <Text style={styles.emptyText}>동의 내역이 없습니다.</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {records.map((r) => (
            <View key={r.id} style={styles.row}>
              <View style={styles.rowLeft}>
                <Text style={styles.scope}>{SCOPE_LABEL[r.scope] ?? r.scope}</Text>
                <Text style={styles.version}>버전 {r.version}</Text>
              </View>
              <View style={styles.rowRight}>
                <View
                  style={[
                    styles.actionBadge,
                    { backgroundColor: r.action === 'accepted' ? '#DCFCE7' : '#FEE2E2' },
                  ]}
                >
                  <Text
                    style={[
                      styles.actionText,
                      { color: r.action === 'accepted' ? '#166534' : '#991B1B' },
                    ]}
                  >
                    {r.action === 'accepted' ? '동의' : '철회'}
                  </Text>
                </View>
                <Text style={styles.date}>
                  {new Date(r.recorded_at).toLocaleDateString('ko-KR')}
                </Text>
              </View>
            </View>
          ))}
          <Text style={styles.footer}>
            동의 내역은 PIPA / GDPR 요구에 따라 보관됩니다.
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: 56,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: { width: 40, alignItems: 'flex-start' },
  navTitle: { ...Typography.headingSmall, color: Colors.textPrimary },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
  },
  errorText: { ...Typography.bodyMedium, color: Colors.error, textAlign: 'center' },
  emptyText: { ...Typography.bodyMedium, color: Colors.textSecondary },
  scroll: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: 48 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  rowLeft: { flex: 1, gap: 2 },
  rowRight: { alignItems: 'flex-end', gap: 4 },
  scope: { ...Typography.labelLarge, color: Colors.textPrimary },
  version: { ...Typography.caption, color: Colors.textTertiary },
  actionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  actionText: { ...Typography.labelSmall },
  date: { ...Typography.caption, color: Colors.textTertiary },
  footer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: Spacing.md,
    lineHeight: 16,
  },
});
