import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/AuthContext';
import {
  explainRecovery,
  explainAnalysis,
  type AIExplainResponseBody,
} from '@/lib/backend-api';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

const DISCLAIMER_COPY =
  '이 내용은 AI가 생성한 참고용 정보입니다. 진단·처방을 대체하지 않으며, 영양제·약 변경은 전문가와 상담하세요.';

export default function AIAssistantScreen() {
  const { session } = useAuth();
  const { summaryId, analysisRunId } = useLocalSearchParams<{
    summaryId?: string;
    analysisRunId?: string;
  }>();

  const [result, setResult] = useState<AIExplainResponseBody | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) {
      setLoading(false);
      setError('로그인이 필요합니다.');
      return;
    }
    if (!summaryId && !analysisRunId) {
      setLoading(false);
      setError('분석 데이터가 없습니다.');
      return;
    }

    const call = summaryId
      ? explainRecovery(session, summaryId)
      : explainAnalysis(session, analysisRunId!);

    call
      .then((r) => setResult(r))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [session, summaryId, analysisRunId]);

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>AI 컨디션 설명</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>AI가 분석 중입니다…</Text>
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.fallbackNote}>
            AI 설명을 불러오지 못했습니다. 회복 상세 화면의 결과는 계속 확인할 수 있습니다.
          </Text>
          <Text style={styles.disclaimerAlways}>{DISCLAIMER_COPY}</Text>
        </View>
      ) : result ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {/* Header badge */}
          <View style={styles.headerBadge}>
            <Ionicons name="sparkles" size={14} color={Colors.primary} />
            <Text style={styles.headerBadgeText}>AI 생성 · 참고용</Text>
          </View>

          {/* Summary */}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>오늘 컨디션 요약</Text>
            <Text style={styles.summaryText}>{result.response.summary}</Text>
          </View>

          {/* Caution notes */}
          {result.response.caution_notes.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>주의 사항</Text>
              {result.response.caution_notes.map((note, idx) => (
                <View key={idx} style={styles.bulletRow}>
                  <View style={styles.bullet} />
                  <Text style={styles.bulletText}>{note}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Suggested actions */}
          {result.response.suggested_actions.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>다음 점검 제안</Text>
              {result.response.suggested_actions.map((action, idx) => (
                <View key={idx} style={styles.bulletRow}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={Colors.primary} />
                  <Text style={styles.bulletText}>{action}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Cited evidence */}
          {result.response.cited_evidence_card_ids?.length > 0 && (
            <View style={styles.evidenceSection}>
              <Text style={styles.evidenceLabel}>인용된 근거</Text>
              {result.response.cited_evidence_card_ids.map((cite) => (
                <TouchableOpacity
                  key={cite.evidence_card_id}
                  style={styles.evidenceRow}
                  onPress={() => router.push(`/evidence-detail?id=${cite.evidence_card_id}`)}
                  activeOpacity={0.8}
                >
                  <View style={styles.evidenceMeta}>
                    <Text style={styles.evidenceTopic}>{cite.topic}</Text>
                    <Text style={styles.evidenceLevel}>{cite.evidence_level}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={14} color={Colors.textTertiary} />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Disclaimer — always visible */}
          <View style={styles.disclaimerCard}>
            <Ionicons name="information-circle-outline" size={16} color={Colors.textTertiary} />
            <Text style={styles.disclaimerText}>{result.response.disclaimer}</Text>
          </View>

          <Text style={styles.modelVersion}>모델: {result.response.model_version}</Text>
        </ScrollView>
      ) : null}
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
  loadingText: { ...Typography.bodyMedium, color: Colors.textSecondary },
  errorText: { ...Typography.bodyMedium, color: Colors.error, textAlign: 'center' },
  fallbackNote: { ...Typography.bodySmall, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  disclaimerAlways: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: Spacing.sm,
  },
  scroll: { padding: Spacing.md, paddingBottom: 48, gap: Spacing.md },
  headerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primaryMuted,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  headerBadgeText: { ...Typography.labelSmall, color: Colors.primary },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  cardLabel: { ...Typography.labelLarge, color: Colors.textPrimary },
  summaryText: { ...Typography.bodyMedium, color: Colors.textPrimary, lineHeight: 22 },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.primary,
    marginTop: 7,
  },
  bulletText: { ...Typography.bodyMedium, color: Colors.textPrimary, flex: 1, lineHeight: 22 },
  evidenceSection: { gap: Spacing.sm },
  evidenceLabel: { ...Typography.labelLarge, color: Colors.textPrimary },
  evidenceRow: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  evidenceMeta: { flex: 1, gap: 2 },
  evidenceTopic: { ...Typography.labelMedium, color: Colors.textPrimary },
  evidenceLevel: { ...Typography.caption, color: Colors.textTertiary },
  disclaimerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  disclaimerText: { ...Typography.bodySmall, color: Colors.textSecondary, flex: 1, lineHeight: 20 },
  modelVersion: { ...Typography.caption, color: Colors.textTertiary, textAlign: 'center' },
});
