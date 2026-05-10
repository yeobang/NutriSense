/**
 * AIExplanationPanel — inline AI Condition Assistant explanation.
 *
 * Sits inside RecoveryTodayCard's ready state behind an "AI 한 줄 설명"
 * trigger. States:
 *   - idle: trigger button visible
 *   - loading: skeleton + "잠시만요…"
 *   - success: summary + caution notes + suggested actions + disclaimer
 *   - error: retry CTA
 *
 * The panel ALWAYS renders the disclaimer alongside any AI body — never
 * shown without it (CLAUDE.md medical-safe rule).
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import { BorderRadius, Colors, Spacing, Typography } from '@/constants/theme';
import type { AIExplainResponseBody } from '@/lib/backend-api';

interface Props {
  status: 'idle' | 'loading' | 'success' | 'error';
  data: AIExplainResponseBody | null;
  error: Error | null;
  onRequest: () => void;
}

export function AIExplanationPanel({ status, data, error, onRequest }: Props) {
  if (status === 'idle') {
    return (
      <TouchableOpacity
        style={styles.triggerButton}
        onPress={onRequest}
        activeOpacity={0.85}
        testID="ai-explain-trigger"
      >
        <Ionicons name="sparkles-outline" size={16} color={Colors.primary} />
        <Text style={styles.triggerText}>AI 한 줄 설명 받기</Text>
      </TouchableOpacity>
    );
  }

  if (status === 'loading') {
    return (
      <View style={styles.panel} testID="ai-explain-loading">
        <ActivityIndicator size="small" color={Colors.primary} />
        <Text style={styles.loadingText}>잠시만요, 오늘의 회복 신호를 정리하고 있어요…</Text>
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={styles.panel} testID="ai-explain-error">
        <Text style={styles.errorTitle}>설명을 받아오지 못했어요</Text>
        <Text style={styles.errorBody}>{error?.message ?? '알 수 없는 오류'}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={onRequest} testID="ai-explain-retry">
          <Text style={styles.retryText}>다시 시도</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // success
  if (!data) return null;
  const { response } = data;
  return (
    <View style={styles.panel} testID="ai-explain-success">
      <View style={styles.headerRow}>
        <Ionicons name="sparkles-outline" size={16} color={Colors.primary} />
        <Text style={styles.headerLabel}>AI 한 줄 설명</Text>
      </View>
      <Text style={styles.summary}>{response.summary}</Text>

      {response.suggested_actions.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>오늘 해볼 것</Text>
          {response.suggested_actions.map((a, i) => (
            <Text key={i} style={styles.actionRow}>• {a}</Text>
          ))}
        </View>
      ) : null}

      {response.caution_notes.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>주의</Text>
          {response.caution_notes.map((c, i) => (
            <Text key={i} style={styles.cautionRow}>• {c}</Text>
          ))}
        </View>
      ) : null}

      {/* The disclaimer comes from the backend so the AI never paraphrases it
          — surfaces verbatim per CLAUDE.md medical-safe rule. */}
      <Text style={styles.disclaimer}>{response.disclaimer}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  triggerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    marginTop: Spacing.md,
    gap: Spacing.xs,
  },
  triggerText: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },
  panel: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: BorderRadius.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  headerLabel: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },
  summary: {
    ...Typography.body,
    color: Colors.textPrimary,
    lineHeight: 20,
  },
  section: {
    marginTop: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.labelMedium,
    color: Colors.textSecondary,
    marginBottom: 2,
  },
  actionRow: {
    ...Typography.body,
    color: Colors.textPrimary,
    marginBottom: 2,
  },
  cautionRow: {
    ...Typography.body,
    color: Colors.warning,
    marginBottom: 2,
  },
  loadingText: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  errorTitle: {
    ...Typography.labelMedium,
    color: Colors.error,
    marginBottom: 2,
  },
  errorBody: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  retryButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    backgroundColor: Colors.primaryMuted,
    borderRadius: BorderRadius.md,
  },
  retryText: {
    ...Typography.labelMedium,
    color: Colors.primary,
  },
  disclaimer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    marginTop: Spacing.sm,
    lineHeight: 16,
  },
});
