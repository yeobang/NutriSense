/**
 * RecoveryTodayCard — primary "오늘의 회복" surface on the home tab.
 *
 * Renders the 4 states the wearable-first product can be in:
 *   1. Loading → skeleton block
 *   2. Error → retry CTA + error copy
 *   3. summary === null OR status === 'insufficient_data' → cold-start
 *      "데이터가 더 모이면 알려드릴게요" (CLAUDE.md rule: never fabricate)
 *   4. Real summary → status headline + caution signals + focus chips +
 *      evidence cards + medical-safe disclaimer
 *
 * The card is the user-visible result of the entire wearable → engine →
 * evidence pipeline. It is the single most important screen for the
 * wearable-first product. KEEP CHANGES SMALL — visual / copy tweaks only,
 * no business logic in here.
 */
import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { Card } from '@/components/shared/Card';
import { AIExplanationPanel } from '@/components/recovery/AIExplanationPanel';
import type { AIExplainResponseBody } from '@/lib/backend-api';
import {
  BorderRadius,
  Colors,
  Spacing,
  Typography,
} from '@/constants/theme';
import type {
  CautionSignal,
  EvidenceCardRef,
  RecoverySummary,
  StackInsight,
} from '@/lib/backend-api';
import {
  alignmentLabel,
  cautionDeltaLabel,
  cautionLabel,
  evidenceLevelLabel,
  focusLabel,
  formatDose,
  RECOVERY_DISCLAIMER,
  sourceTypeLabel,
  stackTopicLabel,
  statusDisplay,
  uncertaintyLabel,
} from '@/lib/recovery-display';

interface Props {
  summary: RecoverySummary | null;
  evidenceCards: EvidenceCardRef[];
  stackInsights?: StackInsight[];
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  /** Optional AI explanation state — passed through to the inline panel.
   *  When all four fields are absent the panel won't render. */
  aiStatus?: 'idle' | 'loading' | 'success' | 'error';
  aiData?: AIExplainResponseBody | null;
  aiError?: Error | null;
  onRequestAIExplanation?: () => void;
}

export function RecoveryTodayCard({
  summary,
  evidenceCards,
  stackInsights = [],
  isLoading,
  error,
  onRetry,
  aiStatus,
  aiData = null,
  aiError = null,
  onRequestAIExplanation,
}: Props) {
  if (isLoading) {
    return <LoadingState />;
  }
  if (error) {
    return <ErrorState message={error.message} onRetry={onRetry} />;
  }
  if (!summary || summary.recovery_status === 'insufficient_data') {
    return <ColdStartState />;
  }
  return (
    <ReadyState
      summary={summary}
      evidenceCards={evidenceCards}
      stackInsights={stackInsights}
      aiStatus={aiStatus}
      aiData={aiData}
      aiError={aiError}
      onRequestAIExplanation={onRequestAIExplanation}
    />
  );
}

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

function LoadingState() {
  return (
    <Card style={styles.card} testID="recovery-card-loading">
      <View style={styles.skeletonHeader} />
      <View style={styles.skeletonLineLong} />
      <View style={styles.skeletonLineShort} />
    </Card>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Card style={styles.card} testID="recovery-card-error">
      <Text style={styles.errorTitle}>회복 데이터를 불러올 수 없어요</Text>
      <Text style={styles.errorBody}>{message}</Text>
      <TouchableOpacity style={styles.retryButton} onPress={onRetry} testID="recovery-card-retry">
        <Text style={styles.retryText}>다시 시도</Text>
      </TouchableOpacity>
    </Card>
  );
}

function ColdStartState() {
  return (
    <Card style={styles.card} testID="recovery-card-coldstart">
      <View style={styles.iconRow}>
        <Ionicons name="watch-outline" size={20} color={Colors.textSecondary} />
        <Text style={styles.coldHeadline}>데이터가 더 모이면 알려드릴게요</Text>
      </View>
      <Text style={styles.coldBody}>
        Apple Health(가민 등 호환 기기 포함)와 7일 이상 연결되면 본인 평소 수치와 비교한
        회복 정보를 보여드려요.
      </Text>
      <TouchableOpacity
        style={styles.connectButton}
        onPress={() => router.push('/healthkit-permission')}
        activeOpacity={0.85}
        testID="recovery-card-connect-cta"
      >
        <Ionicons name="link-outline" size={16} color={Colors.primary} />
        <Text style={styles.connectButtonText}>Apple Health 연결하기</Text>
      </TouchableOpacity>
      <Text style={styles.disclaimer}>{RECOVERY_DISCLAIMER}</Text>
    </Card>
  );
}

function ReadyState({
  summary,
  evidenceCards,
  stackInsights,
  aiStatus,
  aiData,
  aiError,
  onRequestAIExplanation,
}: {
  summary: RecoverySummary;
  evidenceCards: EvidenceCardRef[];
  stackInsights: StackInsight[];
  aiStatus?: 'idle' | 'loading' | 'success' | 'error';
  aiData?: AIExplainResponseBody | null;
  aiError?: Error | null;
  onRequestAIExplanation?: () => void;
}) {
  const status = statusDisplay(summary.recovery_status);
  const align = alignmentLabel(summary.subjective_state_alignment);
  const tone = Colors[status.toneToken];
  const cautions = summary.caution_signals.filter((s) => s.severity === 'caution');

  return (
    <Card style={styles.card} testID="recovery-card-ready">
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={[styles.statusDot, { backgroundColor: tone }]} />
        <Text style={styles.statusHeadline}>{status.headline}</Text>
      </View>
      <Text style={styles.statusDetail}>{status.detail}</Text>

      <View style={styles.metaRow}>
        <Text style={styles.metaText}>{uncertaintyLabel(summary.uncertainty_level)}</Text>
        {align ? (
          <>
            <Text style={styles.metaDot}>·</Text>
            <Text style={styles.metaText}>{align}</Text>
          </>
        ) : null}
      </View>

      {/* Caution signals */}
      {cautions.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>오늘의 신호</Text>
          {cautions.map((c) => (
            <CautionRow key={c.code} signal={c} />
          ))}
        </View>
      ) : null}

      {/* Focus areas */}
      {summary.suggested_focus_areas.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>점검해볼 것</Text>
          <View style={styles.chipRow}>
            {summary.suggested_focus_areas.map((f) => (
              <View key={f} style={styles.chip}>
                <Text style={styles.chipText}>{focusLabel(f)}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Stack ↔ recovery cross-reference */}
      {stackInsights.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>내 스택 점검</Text>
          {stackInsights.map((insight) => (
            <StackInsightRow key={`${insight.topic}-${insight.supplement_log_id}`} insight={insight} />
          ))}
        </View>
      ) : null}

      {/* Evidence cards */}
      {evidenceCards.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>참고 근거</Text>
          {evidenceCards.map((card) => (
            <EvidenceRow key={card.id} card={card} />
          ))}
        </View>
      ) : null}

      {/* AI inline explanation — opt-in. Renders only when the parent passes
          the aiStatus + onRequestAIExplanation pair. */}
      {aiStatus && onRequestAIExplanation ? (
        <AIExplanationPanel
          status={aiStatus}
          data={aiData ?? null}
          error={aiError ?? null}
          onRequest={onRequestAIExplanation}
        />
      ) : null}

      <Text style={styles.disclaimer}>{RECOVERY_DISCLAIMER}</Text>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Sub-rows
// ---------------------------------------------------------------------------

function CautionRow({ signal }: { signal: CautionSignal }) {
  const delta = cautionDeltaLabel(signal);
  return (
    <View style={styles.cautionRow}>
      <Ionicons name="warning-outline" size={16} color={Colors.warning} />
      <Text style={styles.cautionText}>{cautionLabel(signal)}</Text>
      {delta ? <Text style={styles.cautionDelta}>{delta}</Text> : null}
    </View>
  );
}

function StackInsightRow({ insight }: { insight: StackInsight }) {
  const dose = formatDose(insight.current_quantity, insight.current_unit);
  return (
    <View style={styles.stackRow} testID={`stack-insight-${insight.supplement_log_id}`}>
      <Ionicons name="medical-outline" size={16} color={Colors.primary} />
      <View style={styles.stackBody}>
        <View style={styles.stackHeaderRow}>
          <Text style={styles.stackName} numberOfLines={1}>
            {insight.matched_nutrient_name || insight.supplement_name}
          </Text>
          {dose ? <Text style={styles.stackDose}>{dose}</Text> : null}
        </View>
        <Text style={styles.stackTopic}>{stackTopicLabel(insight.topic)}</Text>
        {insight.evidence_claim ? (
          <Text style={styles.stackClaim} numberOfLines={2}>
            {insight.evidence_claim}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function EvidenceRow({ card }: { card: EvidenceCardRef }) {
  const [open, setOpen] = useState(false);
  return (
    <TouchableOpacity
      style={styles.evidenceRow}
      activeOpacity={0.85}
      onPress={() => setOpen((o) => !o)}
      testID={`evidence-row-${card.id}`}
    >
      <View style={styles.evidenceTitleRow}>
        <Ionicons
          name={open ? 'chevron-down' : 'chevron-forward'}
          size={14}
          color={Colors.textSecondary}
        />
        <Text style={styles.evidenceClaim} numberOfLines={open ? undefined : 2}>
          {card.claim}
        </Text>
      </View>
      <View style={styles.evidenceMetaRow}>
        <Text style={styles.evidenceMeta}>{evidenceLevelLabel(card.evidence_level)}</Text>
        <Text style={styles.metaDot}>·</Text>
        <Text style={styles.evidenceMeta}>{sourceTypeLabel(card.source_type)}</Text>
      </View>
      {open && card.supplement_note ? (
        <Text style={styles.evidenceNote}>{card.supplement_note}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  card: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    padding: Spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: Spacing.sm,
  },
  statusHeadline: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
    flexShrink: 1,
  },
  statusDetail: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  metaText: {
    ...Typography.caption,
    color: Colors.textTertiary,
  },
  metaDot: {
    ...Typography.caption,
    color: Colors.textTertiary,
    marginHorizontal: Spacing.xs,
  },
  section: {
    marginTop: Spacing.md,
  },
  sectionTitle: {
    ...Typography.labelMedium,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  cautionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  cautionText: {
    ...Typography.body,
    color: Colors.textPrimary,
    marginLeft: Spacing.sm,
    flex: 1,
  },
  cautionDelta: {
    ...Typography.caption,
    color: Colors.warning,
    fontVariant: ['tabular-nums'],
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  chip: {
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    marginRight: Spacing.xs,
    marginTop: Spacing.xs,
  },
  chipText: {
    ...Typography.caption,
    color: Colors.primary,
  },
  stackRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  stackBody: {
    flex: 1,
    marginLeft: Spacing.sm,
  },
  stackHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  stackName: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
    fontWeight: '600',
  },
  stackDose: {
    ...Typography.caption,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  stackTopic: {
    ...Typography.caption,
    color: Colors.primary,
    marginTop: 2,
  },
  stackClaim: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 4,
    lineHeight: 16,
  },
  evidenceRow: {
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  evidenceTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  evidenceClaim: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
    marginLeft: Spacing.xs,
  },
  evidenceMetaRow: {
    flexDirection: 'row',
    marginTop: 4,
    marginLeft: Spacing.md,
  },
  evidenceMeta: {
    ...Typography.caption,
    color: Colors.textTertiary,
  },
  evidenceNote: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
    marginLeft: Spacing.md,
    fontStyle: 'italic',
  },
  disclaimer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    marginTop: Spacing.md,
    lineHeight: 16,
  },
  // -- skeleton + cold + error
  skeletonHeader: {
    width: '60%',
    height: 22,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceMuted,
    marginBottom: Spacing.sm,
  },
  skeletonLineLong: {
    width: '90%',
    height: 14,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceMuted,
    marginBottom: 6,
  },
  skeletonLineShort: {
    width: '50%',
    height: 14,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceMuted,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  coldHeadline: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
    marginLeft: Spacing.sm,
  },
  coldBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  connectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.md,
    gap: Spacing.xs,
  },
  connectButtonText: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },
  errorTitle: {
    ...Typography.headingMedium,
    color: Colors.error,
    marginBottom: Spacing.xs,
  },
  errorBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  retryButton: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.md,
  },
  retryText: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },
});
