import React from 'react';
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
import { useRecoveryToday } from '@/hooks/useRecoveryToday';
import {
  cautionLabel,
  cautionDeltaLabel,
  focusLabel,
  statusDisplay,
  uncertaintyLabel,
  evidenceLevelLabel,
  RECOVERY_DISCLAIMER,
} from '@/lib/recovery-display';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

const SIGNAL_LABEL: Record<string, string> = {
  sleep_hours: '수면',
  hrv_sdnn_ms: 'HRV',
  resting_hr_bpm: '안정시 심박',
};

function formatSignalValue(key: string, value: number | null): string {
  if (value == null) return '—';
  if (key === 'sleep_hours') {
    const hh = Math.floor(value);
    const mm = Math.round((value - hh) * 60);
    return mm === 0 ? `${hh}시간` : `${hh}시간 ${mm}분`;
  }
  if (key === 'hrv_sdnn_ms') return `${Math.round(value)}ms`;
  if (key === 'resting_hr_bpm') return `${Math.round(value)}bpm`;
  return String(value);
}

export default function RecoveryDetailScreen() {
  const { data: recoveryData, summary, isLoading, error } = useRecoveryToday();

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>회복 상세</Text>
        <View style={{ width: 40 }} />
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
          <Text style={styles.errorText}>{error.message}</Text>
        </View>
      ) : !summary ? (
        <View style={styles.centered}>
          <Ionicons name="watch-outline" size={40} color={Colors.textTertiary} />
          <Text style={styles.emptyTitle}>오늘의 회복 데이터 없음</Text>
          <Text style={styles.emptyBody}>
            Apple Watch를 연결하고 며칠간 착용하면 분석이 시작됩니다.
          </Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          <StatusCard summary={summary} />
          <SignalSection snapshots={summary.signal_snapshots ?? {}} />
          <CautionSection signals={summary.caution_signals} />
          <FocusSection areas={summary.suggested_focus_areas} />
          {summary.missing_data_warnings.length > 0 && (
            <WarningsSection warnings={summary.missing_data_warnings} />
          )}
          {recoveryData?.evidence_cards?.length ? (
            <EvidenceSection cards={recoveryData.evidence_cards} />
          ) : null}
          {summary.id ? (
            <TouchableOpacity
              style={styles.aiBtn}
              onPress={() => router.push(`/ai-assistant?summaryId=${summary.id}`)}
              activeOpacity={0.85}
            >
              <Ionicons name="sparkles-outline" size={18} color="#fff" />
              <Text style={styles.aiBtnText}>AI 컨디션 설명 보기</Text>
            </TouchableOpacity>
          ) : null}
          <Text style={styles.disclaimer}>{RECOVERY_DISCLAIMER}</Text>
          <Text style={styles.footer}>
            기준일: {summary.as_of} · 분석 버전: {summary.rules_version}
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

function StatusCard({ summary }: { summary: NonNullable<ReturnType<typeof useRecoveryToday>['summary']> }) {
  const { headline, detail, toneToken } = statusDisplay(summary.recovery_status);
  const toneColor =
    toneToken === 'success' ? Colors.success :
    toneToken === 'warning' ? Colors.warning :
    toneToken === 'error' ? Colors.error :
    Colors.textSecondary;

  return (
    <View style={[styles.statusCard, { borderLeftColor: toneColor }]}>
      <Text style={[styles.statusHeadline, { color: toneColor }]}>{headline}</Text>
      <Text style={styles.statusDetail}>{detail}</Text>
      {summary.uncertainty_level !== 'low' && (
        <View style={styles.uncertaintyBadge}>
          <Text style={styles.uncertaintyText}>{uncertaintyLabel(summary.uncertainty_level)}</Text>
        </View>
      )}
    </View>
  );
}

function SignalSection({ snapshots }: { snapshots: Record<string, any> }) {
  const entries = Object.entries(snapshots).filter(([, snap]) => snap != null);
  if (entries.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>신호 상세</Text>
      {entries.map(([key, snap]) => {
        const label = SIGNAL_LABEL[key] ?? key;
        const today = formatSignalValue(key, snap.today);
        const baseline = formatSignalValue(key, snap.baseline_p50);
        const deltaPct =
          snap.today != null && snap.baseline_p50 != null && snap.baseline_p50 !== 0
            ? ((snap.today - snap.baseline_p50) / snap.baseline_p50) * 100
            : null;
        const isBetterHigher = key !== 'resting_hr_bpm';
        const isPositive = deltaPct != null && (isBetterHigher ? deltaPct >= 0 : deltaPct <= 0);
        return (
          <View key={key} style={styles.signalRow}>
            <Text style={styles.signalLabel}>{label}</Text>
            <View style={styles.signalCenter}>
              <Text style={styles.signalToday}>{today}</Text>
              {deltaPct != null && (
                <Text style={[styles.signalDelta, { color: isPositive ? Colors.success : Colors.error }]}>
                  {deltaPct > 0 ? '+' : ''}{deltaPct.toFixed(0)}%
                </Text>
              )}
            </View>
            <Text style={styles.signalBaseline}>평소 {baseline}</Text>
          </View>
        );
      })}
    </View>
  );
}

function CautionSection({ signals }: { signals: any[] }) {
  if (signals.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>주의 신호 ({signals.length}개)</Text>
      {signals.map((signal, idx) => {
        const delta = cautionDeltaLabel(signal);
        const isHigh = signal.severity === 'caution' || signal.severity === 'high';
        return (
          <View
            key={`${signal.code}-${idx}`}
            style={[styles.cautionRow, { borderLeftColor: isHigh ? Colors.warning : Colors.borderLight }]}
          >
            <View style={styles.cautionInner}>
              <Text style={styles.cautionText}>{cautionLabel(signal)}</Text>
              {delta ? <Text style={styles.cautionDelta}>{delta}</Text> : null}
            </View>
            <Text style={styles.cautionSeverity}>{isHigh ? '주의' : '참고'}</Text>
          </View>
        );
      })}
    </View>
  );
}

function FocusSection({ areas }: { areas: string[] }) {
  if (areas.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>다음 점검 항목</Text>
      <View style={styles.chipRow}>
        {areas.map((area) => (
          <View key={area} style={styles.chip}>
            <Text style={styles.chipText}>{focusLabel(area)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function WarningsSection({ warnings }: { warnings: string[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>데이터 부족 항목</Text>
      {warnings.map((w, idx) => (
        <View key={idx} style={styles.warnRow}>
          <Ionicons name="information-circle-outline" size={14} color={Colors.textTertiary} />
          <Text style={styles.warnText}>{w}</Text>
        </View>
      ))}
    </View>
  );
}

function EvidenceSection({ cards }: { cards: any[] }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>관련 근거</Text>
      {cards.map((card) => (
        <TouchableOpacity
          key={card.id}
          style={styles.evidenceRow}
          onPress={() => router.push(`/evidence-detail?id=${card.id}`)}
          activeOpacity={0.8}
        >
          <Text style={styles.evidenceLevel}>{evidenceLevelLabel(card.evidence_level)}</Text>
          <Text style={styles.evidenceClaim} numberOfLines={3}>{card.claim}</Text>
          <Ionicons name="chevron-forward" size={14} color={Colors.textTertiary} />
        </TouchableOpacity>
      ))}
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
  emptyTitle: { ...Typography.headingSmall, color: Colors.textPrimary, textAlign: 'center' },
  emptyBody: { ...Typography.bodyMedium, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
  scroll: { padding: Spacing.md, paddingBottom: 48, gap: Spacing.md },
  statusCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderLeftWidth: 4,
    gap: Spacing.xs,
  },
  statusHeadline: { ...Typography.headingMedium },
  statusDetail: { ...Typography.bodyMedium, color: Colors.textSecondary, lineHeight: 22 },
  uncertaintyBadge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    marginTop: Spacing.xs,
  },
  uncertaintyText: { ...Typography.caption, color: Colors.textTertiary },
  section: { gap: Spacing.sm },
  sectionTitle: { ...Typography.labelLarge, color: Colors.textPrimary },
  signalRow: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  signalLabel: { ...Typography.labelMedium, color: Colors.textSecondary, width: 80 },
  signalCenter: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  signalToday: { ...Typography.headingSmall, color: Colors.textPrimary },
  signalDelta: { ...Typography.bodySmall, fontWeight: '600' },
  signalBaseline: { ...Typography.caption, color: Colors.textTertiary },
  cautionRow: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderLeftWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cautionInner: { flex: 1, gap: 2 },
  cautionText: { ...Typography.bodyMedium, color: Colors.textPrimary },
  cautionDelta: { ...Typography.bodySmall, color: Colors.textSecondary, fontWeight: '600' },
  cautionSeverity: { ...Typography.caption, color: Colors.textTertiary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    backgroundColor: Colors.primaryMuted,
    borderRadius: BorderRadius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  chipText: { ...Typography.labelSmall, color: Colors.primary },
  warnRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
    paddingVertical: 2,
  },
  warnText: { ...Typography.bodySmall, color: Colors.textTertiary, flex: 1, lineHeight: 18 },
  evidenceRow: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  evidenceLevel: {
    ...Typography.labelSmall,
    color: Colors.primary,
    backgroundColor: Colors.accentLight,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 2,
    alignSelf: 'flex-start',
    minWidth: 48,
    textAlign: 'center',
  },
  evidenceClaim: { ...Typography.bodySmall, color: Colors.textPrimary, flex: 1, lineHeight: 20 },
  aiBtn: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  aiBtnText: { ...Typography.labelLarge, color: '#fff' },
  disclaimer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    lineHeight: 18,
  },
  footer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginBottom: Spacing.lg,
  },
});
