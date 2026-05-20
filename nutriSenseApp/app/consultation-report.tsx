import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/AuthContext';
import { getConsultationReport, type ConsultationReportResponse } from '@/lib/backend-api';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

export default function ConsultationReportScreen() {
  const { runId } = useLocalSearchParams<{ runId: string }>();
  const { session } = useAuth();
  const [report, setReport] = useState<ConsultationReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session || !runId) {
      setLoading(false);
      return;
    }
    getConsultationReport(session, runId)
      .then(setReport)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [session, runId]);

  const handleShare = async () => {
    if (!report) return;
    const snapshot = report.report_snapshot;
    const text = [
      'NUTRISENSE 상담 보고서',
      `생성일: ${new Date(report.created_at).toLocaleDateString('ko-KR')}`,
      '',
      typeof snapshot.overall_status === 'string'
        ? `전체 상태: ${snapshot.overall_status}`
        : '',
      '',
      '이 보고서는 참고용입니다. 진단이나 치료 판단이 아닙니다.',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await Share.share({ message: text, title: 'NUTRISENSE 상담 보고서' });
    } catch {
      Alert.alert('공유 실패', '공유 중 오류가 발생했습니다.');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>상담 보고서</Text>
        {report ? (
          <TouchableOpacity onPress={handleShare} style={styles.shareBtn} hitSlop={8}>
            <Ionicons name="share-outline" size={22} color={Colors.primary} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>보고서 불러오는 중...</Text>
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => router.back()}>
            <Text style={styles.linkText}>돌아가기</Text>
          </TouchableOpacity>
        </View>
      ) : !report ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>보고서를 찾을 수 없습니다.</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* Meta */}
          <View style={styles.metaCard}>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>보고서 ID</Text>
              <Text style={styles.metaValue} numberOfLines={1}>{report.report_id.slice(0, 8)}…</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>생성일</Text>
              <Text style={styles.metaValue}>
                {new Date(report.created_at).toLocaleDateString('ko-KR', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </Text>
            </View>
            {report.life_stage_at_report ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>생애 주기</Text>
                <Text style={styles.metaValue}>{report.life_stage_at_report}</Text>
              </View>
            ) : null}
          </View>

          {/* Snapshot fields */}
          <SnapshotView snapshot={report.report_snapshot} />

          <View style={styles.disclaimerBox}>
            <Ionicons name="information-circle-outline" size={16} color={Colors.textTertiary} />
            <Text style={styles.disclaimer}>
              이 보고서는 참고용입니다. 진단, 치료, 또는 처방 판단이 아닙니다.
              의료 전문가와 상담할 때 참고 자료로만 사용하세요.
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function SnapshotView({ snapshot }: { snapshot: Record<string, unknown> }) {
  // The report_snapshot contains serialized analysis output. Render known fields.
  const status = snapshot.overall_status as string | undefined;
  const counts = snapshot.summary_counts as Record<string, number> | undefined;
  const classifications = snapshot.classifications as Array<{ name: string; classification: string }> | undefined;

  return (
    <View style={styles.snapshotCard}>
      {status ? (
        <View style={styles.snapshotRow}>
          <Text style={styles.snapshotLabel}>전체 상태</Text>
          <Text style={styles.snapshotValue}>{formatStatus(status)}</Text>
        </View>
      ) : null}
      {counts ? (
        <View style={styles.snapshotRow}>
          <Text style={styles.snapshotLabel}>분류 요약</Text>
          <Text style={styles.snapshotValue}>
            {[
              counts.reduce ? `줄이기 ${counts.reduce}` : '',
              counts.keep ? `유지 ${counts.keep}` : '',
              counts.consider_adding ? `추가고려 ${counts.consider_adding}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ) : null}
      {classifications && classifications.length > 0 ? (
        <View style={styles.snapshotSection}>
          <Text style={styles.snapshotLabel}>영양소별 분류</Text>
          {classifications.map((c, idx) => (
            <View key={idx} style={styles.clsRow}>
              <Text style={styles.clsName} numberOfLines={1}>{c.name}</Text>
              <Text style={[styles.clsBadge, { color: clsColor(c.classification) }]}>
                {formatCls(c.classification)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function formatStatus(s: string) {
  switch (s) {
    case 'on_track': return '정상';
    case 'attention_needed': return '주의 필요';
    case 'incomplete': return '정보 부족';
    default: return s;
  }
}

function formatCls(c: string) {
  switch (c) {
    case 'reduce': return '줄이기';
    case 'keep': return '유지';
    case 'consider_adding': return '추가 고려';
    default: return c;
  }
}

function clsColor(c: string) {
  switch (c) {
    case 'reduce': return '#EF4444';
    case 'keep': return '#22C55E';
    case 'consider_adding': return '#3B82F6';
    default: return Colors.textTertiary;
  }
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
  shareBtn: { width: 40, alignItems: 'flex-end' },
  navTitle: { ...Typography.headingSmall, color: Colors.textPrimary },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
  },
  loadingText: { ...Typography.bodyMedium, color: Colors.textSecondary },
  errorText: { ...Typography.bodyMedium, color: Colors.error, textAlign: 'center' },
  linkText: { ...Typography.labelLarge, color: Colors.primary },
  scroll: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: 48 },
  metaCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metaLabel: { ...Typography.caption, color: Colors.textTertiary },
  metaValue: { ...Typography.labelMedium, color: Colors.textPrimary, flex: 1, textAlign: 'right' },
  snapshotCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  snapshotRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  snapshotLabel: { ...Typography.labelMedium, color: Colors.textSecondary },
  snapshotValue: { ...Typography.bodyMedium, color: Colors.textPrimary, flex: 1, textAlign: 'right' },
  snapshotSection: { gap: Spacing.sm },
  clsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  clsName: { ...Typography.bodyMedium, color: Colors.textPrimary, flex: 1 },
  clsBadge: { ...Typography.labelMedium, marginLeft: Spacing.sm },
  disclaimerBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: BorderRadius.md,
  },
  disclaimer: { ...Typography.caption, color: Colors.textTertiary, flex: 1, lineHeight: 18 },
});
