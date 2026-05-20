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
import { getProfileAudit, type ProfileAuditRecord } from '@/lib/backend-api';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

const FIELD_LABEL: Record<string, string> = {
  full_name: '이름',
  date_of_birth: '생년월일',
  gender: '성별',
  life_stage: '생애 주기',
  height_cm: '신장',
  weight_kg: '체중',
  training_type: '운동 종목',
  training_frequency_per_week: '주당 운동 횟수',
  training_intensity_preference: '운동 강도',
  conditions: '건강 상태',
  medications: '복용 의약품',
  allergies: '알레르기',
  pregnancy_status: '임신/수유 상태',
  goals: '목표',
  preferred_language: '선호 언어',
  timezone: '시간대',
};

export default function ProfileAuditScreen() {
  const { session } = useAuth();
  const [records, setRecords] = useState<ProfileAuditRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) { setLoading(false); return; }
    getProfileAudit(session)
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
        <Text style={styles.navTitle}>프로필 변경 내역</Text>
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
          <Ionicons name="time-outline" size={36} color={Colors.textTertiary} />
          <Text style={styles.emptyText}>변경 내역이 없습니다.</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {records.map((r) => (
            <View key={r.id} style={styles.row}>
              <View style={styles.rowHeader}>
                <Text style={styles.fieldName}>
                  {FIELD_LABEL[r.field] ?? r.field}
                </Text>
                <Text style={styles.changedAt}>
                  {new Date(r.changed_at).toLocaleDateString('ko-KR')}
                </Text>
              </View>
              <View style={styles.changeRow}>
                <View style={styles.changeBox}>
                  <Text style={styles.changeLabel}>이전</Text>
                  <Text style={styles.changeValue} numberOfLines={2}>
                    {r.old_value != null ? String(r.old_value) : '없음'}
                  </Text>
                </View>
                <Ionicons name="arrow-forward" size={16} color={Colors.textTertiary} />
                <View style={styles.changeBox}>
                  <Text style={styles.changeLabel}>변경</Text>
                  <Text style={[styles.changeValue, { color: Colors.primary }]} numberOfLines={2}>
                    {r.new_value != null ? String(r.new_value) : '없음'}
                  </Text>
                </View>
              </View>
              <Text style={styles.source}>출처: {r.source}</Text>
            </View>
          ))}
          <Text style={styles.footer}>
            프로필 변경 내역은 PIPA / GDPR 요구에 따라 보관됩니다.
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
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    gap: Spacing.sm,
  },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldName: { ...Typography.labelLarge, color: Colors.textPrimary },
  changedAt: { ...Typography.caption, color: Colors.textTertiary },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  changeBox: { flex: 1, gap: 2 },
  changeLabel: { ...Typography.labelSmall, color: Colors.textTertiary },
  changeValue: { ...Typography.bodySmall, color: Colors.textPrimary },
  source: { ...Typography.caption, color: Colors.textTertiary },
  footer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: Spacing.md,
    lineHeight: 16,
  },
});
