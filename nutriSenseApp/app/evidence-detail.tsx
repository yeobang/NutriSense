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
import { getEvidenceCard, type EvidenceCardRef } from '@/lib/backend-api';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

const LEVEL_COLOR: Record<string, string> = {
  high: '#166534',
  moderate: '#854D0E',
  low: '#6B7280',
  consensus_guideline: '#1E40AF',
};
const LEVEL_LABEL: Record<string, string> = {
  high: '근거 수준: 높음',
  moderate: '근거 수준: 보통',
  low: '근거 수준: 낮음',
  consensus_guideline: '가이드라인 기반',
};
const SOURCE_LABEL: Record<string, string> = {
  peer_reviewed_paper: '동료 심사 논문',
  meta_analysis: '메타 분석',
  clinical_guideline: '임상 가이드라인',
  regulatory_authority: '규제 기관',
  expert_summary: '전문가 요약',
  internal_curation: '내부 큐레이션',
};

export default function EvidenceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [card, setCard] = useState<EvidenceCardRef | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session || !id) {
      setLoading(false);
      return;
    }
    getEvidenceCard(session, id)
      .then(setCard)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [session, id]);

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>근거 카드</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => router.back()} style={styles.backLink}>
            <Text style={styles.backLinkText}>돌아가기</Text>
          </TouchableOpacity>
        </View>
      ) : !card ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>카드를 찾을 수 없습니다.</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* Level badge */}
          <View
            style={[
              styles.levelBadge,
              { backgroundColor: (LEVEL_COLOR[card.evidence_level] ?? '#6B7280') + '18' },
            ]}
          >
            <Text style={[styles.levelText, { color: LEVEL_COLOR[card.evidence_level] ?? '#6B7280' }]}>
              {LEVEL_LABEL[card.evidence_level] ?? card.evidence_level}
            </Text>
            <Text style={styles.sourceText}>
              {SOURCE_LABEL[card.source_type] ?? card.source_type}
            </Text>
          </View>

          {/* Main claim */}
          <Text style={styles.claim}>{card.claim}</Text>

          {/* Supplement note */}
          {card.supplement_note ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>보충제 관련 참고</Text>
              <Text style={styles.sectionBody}>{card.supplement_note}</Text>
            </View>
          ) : null}

          {/* Related metrics */}
          {card.related_metrics.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>관련 지표</Text>
              <View style={styles.chipRow}>
                {card.related_metrics.map((m) => (
                  <View key={m} style={styles.chip}>
                    <Text style={styles.chipText}>{m.replace(/_/g, ' ')}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Recommended response */}
          {card.recommended_response.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>권장 대응</Text>
              {card.recommended_response.map((r, i) => (
                <View key={i} style={styles.bulletRow}>
                  <Text style={styles.bullet}>·</Text>
                  <Text style={styles.bulletText}>{r}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.disclaimerBox}>
            <Ionicons name="information-circle-outline" size={16} color={Colors.textTertiary} />
            <Text style={styles.disclaimer}>
              이 정보는 참고용입니다. 진단이나 치료 판단이 아닙니다.
              전문 의료진과 상담하세요.
            </Text>
          </View>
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
  errorText: { ...Typography.bodyMedium, color: Colors.textSecondary, textAlign: 'center' },
  backLink: { marginTop: Spacing.sm },
  backLinkText: { ...Typography.labelLarge, color: Colors.primary },
  scroll: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: 48 },
  levelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  levelText: { ...Typography.labelLarge },
  sourceText: { ...Typography.caption, color: Colors.textTertiary },
  claim: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
    lineHeight: 26,
  },
  section: { gap: Spacing.sm },
  sectionTitle: { ...Typography.labelLarge, color: Colors.textSecondary },
  sectionBody: { ...Typography.bodyMedium, color: Colors.textPrimary, lineHeight: 22 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: BorderRadius.full,
  },
  chipText: { ...Typography.caption, color: Colors.textSecondary },
  bulletRow: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  bullet: { ...Typography.bodyMedium, color: Colors.primary, width: 12 },
  bulletText: { ...Typography.bodyMedium, color: Colors.textPrimary, flex: 1, lineHeight: 22 },
  disclaimerBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.sm,
  },
  disclaimer: { ...Typography.caption, color: Colors.textTertiary, flex: 1, lineHeight: 18 },
});
