import React, { useState, useRef } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { Button } from '@/components/shared/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useSupplementLogs } from '@/hooks/useSupplementLogs';
import { useAnalysisRun } from '@/hooks/useAnalysisRun';
import {
  createConsultationReport,
  explainAnalysis,
  type AnalysisClassificationItem,
  type AnalysisResult,
  type AIExplainResponseBody,
} from '@/lib/backend-api';

// ─── Helpers ─────────────────────────────────────────────────────────────────

type Classification = AnalysisClassificationItem['classification'];
type ReasonCode = AnalysisClassificationItem['reason_code'];

const CLASSIFICATION_COLOR: Record<Classification, string> = {
  reduce: '#EF4444',
  keep: '#22C55E',
  consider_adding: '#3B82F6',
  unclassified: '#9CA3AF',
};

const CLASSIFICATION_LABEL: Record<Classification, string> = {
  reduce: '줄이기 권장',
  keep: '유지',
  consider_adding: '추가 고려',
  unclassified: '분류 불가',
};

const REASON_LABEL: Record<ReasonCode, string> = {
  WITHIN_RANGE: '정상 범위',
  ABOVE_UPPER_LIMIT: '상한 초과',
  BELOW_REFERENCE_INTAKE: '섭취량 부족',
  DUPLICATE_NUTRIENT: '중복 영양소',
  UNMATCHED_CATALOG: '미확인 성분',
  MISSING_QUANTITY: '용량 미입력',
};

function overallStatusDisplay(status: AnalysisResult['overall_status']) {
  switch (status) {
    case 'on_track':
      return { label: '스택 정상', bg: '#DCFCE7', color: '#166534' };
    case 'attention_needed':
      return { label: '주의 필요', bg: '#FEF9C3', color: '#854D0E' };
    case 'incomplete':
      return { label: '정보 부족', bg: '#F3F4F6', color: '#374151' };
  }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function EmptyNoLogsCard() {
  return (
    <Card style={styles.centeredCard} variant="elevated">
      <Ionicons name="analytics-outline" size={36} color={Colors.primary} />
      <Text style={styles.cardTitle}>아직 분석할 데이터가 없습니다</Text>
      <Text style={styles.cardBody}>
        영양제를 한 번 이상 등록해야 스택 분석이 실행됩니다.
      </Text>
      <Button
        title="영양제 추가하기"
        onPress={() => router.push('/add-supplement')}
        icon={<Ionicons name="add-outline" size={18} color="#fff" />}
        iconPosition="right"
      />
    </Card>
  );
}

function IdleCard({ logsCount, onRun }: { logsCount: number; onRun: () => void }) {
  return (
    <Card style={styles.centeredCard} variant="elevated">
      <View style={styles.idleIcon}>
        <Ionicons name="flask-outline" size={32} color={Colors.primary} />
      </View>
      <Text style={styles.cardTitle}>스택 분석 준비됨</Text>
      <Text style={styles.cardBody}>
        등록된 영양제 {logsCount}개를 기반으로 중복, 과잉, 상호작용을 확인합니다.
      </Text>
      <Button title="분석 시작" onPress={onRun} style={{ alignSelf: 'stretch' }} />
    </Card>
  );
}

function RunningCard() {
  return (
    <Card style={styles.centeredCard} variant="elevated">
      <ActivityIndicator size="large" color={Colors.primary} />
      <Text style={styles.cardTitle}>분석 중...</Text>
      <Text style={styles.cardBody}>
        영양소 중복, 과잉, 상호작용을 확인하고 있습니다.
      </Text>
    </Card>
  );
}

function ErrorCard({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return (
    <Card style={styles.centeredCard} variant="elevated">
      <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
      <Text style={styles.cardTitle}>분석 실패</Text>
      <Text style={styles.cardBody}>{error ?? '분석 중 오류가 발생했습니다.'}</Text>
      <Button title="다시 시도" onPress={onRetry} style={{ alignSelf: 'stretch' }} />
    </Card>
  );
}

function CountPill({
  count,
  label,
  color,
}: {
  count: number;
  label: string;
  color: string;
}) {
  return (
    <View style={styles.countPill}>
      <View style={[styles.countDot, { backgroundColor: color }]} />
      <Text style={styles.countNum}>{count}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

function ClassificationRow({ item, isLast }: { item: AnalysisClassificationItem; isLast: boolean }) {
  const color = CLASSIFICATION_COLOR[item.classification];
  const clsLabel = CLASSIFICATION_LABEL[item.classification];
  const reasonLabel = REASON_LABEL[item.reason_code];
  return (
    <View style={[styles.clsRow, !isLast && styles.clsRowBorder]}>
      <View style={[styles.clsDot, { backgroundColor: color }]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.clsName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.clsReason}>{reasonLabel}</Text>
      </View>
      <View style={[styles.clsChip, { backgroundColor: color + '22' }]}>
        <Text style={[styles.clsChipText, { color }]}>{clsLabel}</Text>
      </View>
    </View>
  );
}

function ResultsView({
  result,
  runId,
  session,
}: {
  result: AnalysisResult;
  runId: string | null;
  session: import('@supabase/supabase-js').Session | null;
}) {
  const [aiPhase, setAiPhase] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [aiResult, setAiResult] = useState<AIExplainResponseBody | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [reportPhase, setReportPhase] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [reportError, setReportError] = useState<string | null>(null);

  const statusDisplay = overallStatusDisplay(result.overall_status);
  const { reduce, keep, consider_adding, unclassified } = result.summary_counts;

  const handleAiExplain = async () => {
    if (!runId || aiPhase === 'loading') return;
    setAiPhase('loading');
    setAiError(null);
    try {
      const resp = await explainAnalysis(session, runId);
      setAiResult(resp);
      setAiPhase('done');
    } catch (e) {
      setAiError(e instanceof Error ? e.message : 'AI 설명을 불러오지 못했습니다.');
      setAiPhase('error');
    }
  };

  return (
    <>
      {/* Overall status banner */}
      <Card style={styles.statusCard} variant="elevated">
        <View style={[styles.statusBadge, { backgroundColor: statusDisplay.bg }]}>
          <Text style={[styles.statusBadgeText, { color: statusDisplay.color }]}>
            {statusDisplay.label}
          </Text>
        </View>
        <View style={styles.countsRow}>
          <CountPill count={reduce} label="줄이기" color={CLASSIFICATION_COLOR.reduce} />
          <CountPill count={keep} label="유지" color={CLASSIFICATION_COLOR.keep} />
          <CountPill count={consider_adding} label="추가 고려" color={CLASSIFICATION_COLOR.consider_adding} />
          <CountPill count={unclassified} label="분류 불가" color={CLASSIFICATION_COLOR.unclassified} />
        </View>
      </Card>

      {/* Classifications list */}
      {result.classifications.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>영양소별 결과</Text>
          <Card style={styles.listCard} variant="elevated">
            {result.classifications.map((item, idx) => (
              <ClassificationRow
                key={item.nutrient_entry_id}
                item={item}
                isLast={idx === result.classifications.length - 1}
              />
            ))}
          </Card>
        </>
      )}

      {/* Interaction warnings */}
      {result.interaction_warnings && result.interaction_warnings.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>상호작용 주의</Text>
          <Card style={styles.listCard} variant="elevated">
            {result.interaction_warnings.map((w, idx) => (
              <View
                key={`${w.warning_key}-${idx}`}
                style={[styles.warnRow, idx < result.interaction_warnings!.length - 1 && styles.clsRowBorder]}
              >
                <Ionicons
                  name="warning-outline"
                  size={18}
                  color={w.severity === 'high' ? Colors.error : '#F59E0B'}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.warnNutrients}>
                    {w.nutrient_a}{w.nutrient_b ? ` + ${w.nutrient_b}` : ''}
                  </Text>
                  <Text style={styles.warnSeverity}>
                    {w.severity === 'high' ? '높은 주의' : '주의'}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        </>
      )}

      {/* AI explain */}
      <TouchableOpacity
        style={[styles.aiBtn, aiPhase === 'loading' && styles.aiBtnLoading]}
        onPress={handleAiExplain}
        disabled={aiPhase === 'loading' || aiPhase === 'done'}
        activeOpacity={0.8}
      >
        {aiPhase === 'loading' ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Ionicons name="sparkles-outline" size={18} color="#fff" />
        )}
        <Text style={styles.aiBtnText}>
          {aiPhase === 'done' ? 'AI 설명 완료' : aiPhase === 'loading' ? '분석 중...' : 'AI로 설명 받기'}
        </Text>
      </TouchableOpacity>

      {aiPhase === 'error' && aiError && (
        <View style={styles.aiErrorRow}>
          <Ionicons name="alert-circle-outline" size={14} color={Colors.error} />
          <Text style={styles.aiErrorText}>{aiError}</Text>
        </View>
      )}

      {aiPhase === 'done' && aiResult && (
        <Card style={styles.aiCard} variant="elevated">
          <View style={styles.aiHeader}>
            <Ionicons name="sparkles" size={16} color={Colors.primary} />
            <Text style={styles.aiTag}>AI 설명</Text>
          </View>
          <Text style={styles.aiSummary}>{aiResult.response.summary}</Text>

          {aiResult.response.caution_notes.length > 0 && (
            <>
              <Text style={styles.aiSubtitle}>주의 사항</Text>
              {aiResult.response.caution_notes.map((note, i) => (
                <View key={i} style={styles.aiListItem}>
                  <Text style={styles.aiListBullet}>·</Text>
                  <Text style={styles.aiListText}>{note}</Text>
                </View>
              ))}
            </>
          )}

          {aiResult.response.suggested_actions.length > 0 && (
            <>
              <Text style={styles.aiSubtitle}>권장 사항</Text>
              {aiResult.response.suggested_actions.map((action, i) => (
                <View key={i} style={styles.aiListItem}>
                  <Text style={styles.aiListBullet}>·</Text>
                  <Text style={styles.aiListText}>{action}</Text>
                </View>
              ))}
            </>
          )}

          <Text style={styles.aiDisclaimer}>{aiResult.response.disclaimer}</Text>
        </Card>
      )}

      <Text style={styles.disclaimer}>
        이 분석 결과는 참고용입니다. 진단이나 치료 판단이 아닙니다.
      </Text>

      {/* Consultation report */}
      <TouchableOpacity
        style={[styles.reportBtn, reportPhase === 'loading' && { opacity: 0.6 }]}
        disabled={reportPhase === 'loading'}
        onPress={async () => {
          if (!runId || reportPhase === 'loading') return;
          if (reportPhase === 'done') {
            router.push(`/consultation-report?runId=${runId}`);
            return;
          }
          setReportPhase('loading');
          setReportError(null);
          try {
            await createConsultationReport(session, runId);
            setReportPhase('done');
            router.push(`/consultation-report?runId=${runId}`);
          } catch (e) {
            setReportError(e instanceof Error ? e.message : '보고서 생성에 실패했습니다.');
            setReportPhase('error');
          }
        }}
        activeOpacity={0.8}
      >
        {reportPhase === 'loading' ? (
          <ActivityIndicator size="small" color={Colors.primary} />
        ) : (
          <Ionicons
            name={reportPhase === 'done' ? 'document-text' : 'document-text-outline'}
            size={18}
            color={Colors.primary}
          />
        )}
        <Text style={styles.reportBtnText}>
          {reportPhase === 'done' ? '보고서 보기' : '상담 보고서 생성'}
        </Text>
      </TouchableOpacity>
      {reportPhase === 'error' && reportError && (
        <Text style={styles.reportErrorText}>{reportError}</Text>
      )}
    </>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

export default function AnalysisScreen() {
  const { session } = useAuth();
  const { logs, isLoading: logsLoading } = useSupplementLogs();
  const { phase, runId, result, error, trigger, reset } = useAnalysisRun();

  const hasData = logs.length > 0;

  const todayLabel = new Date().toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
  });

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <LinearGradient colors={['#1F3329', '#3F7D58']} style={styles.header}>
          <Text style={styles.headerTitle}>스택 분석</Text>
          <Text style={styles.headerSub}>{todayLabel}</Text>
          {phase === 'done' && (
            <TouchableOpacity onPress={reset} style={styles.resetBtn}>
              <Ionicons name="refresh-outline" size={16} color="rgba(255,255,255,0.7)" />
              <Text style={styles.resetText}>다시 분석</Text>
            </TouchableOpacity>
          )}
        </LinearGradient>

        <View style={styles.body}>
          {logsLoading ? null : !hasData ? (
            <EmptyNoLogsCard />
          ) : phase === 'running' ? (
            <RunningCard />
          ) : phase === 'done' && result ? (
            <ResultsView result={result} runId={runId} session={session} />
          ) : phase === 'error' ? (
            <ErrorCard error={error} onRetry={trigger} />
          ) : (
            <IdleCard logsCount={logs.length} onRun={trigger} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { paddingBottom: 100 },
  header: {
    paddingTop: 60,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  headerTitle: { ...Typography.headingLarge, color: '#fff', marginBottom: 4 },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.55)' },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.md,
    alignSelf: 'flex-start',
  },
  resetText: { fontSize: 13, color: 'rgba(255,255,255,0.7)', fontWeight: '600' },
  body: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    gap: Spacing.md,
  },

  // Centered cards (empty / idle / running / error)
  centeredCard: {
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cardTitle: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  cardBody: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.sm,
  },
  idleIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },

  // Status + counts
  statusCard: { padding: Spacing.md, gap: Spacing.md },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
  },
  statusBadgeText: { fontSize: 14, fontWeight: '700' },
  countsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  countPill: { alignItems: 'center', gap: 4 },
  countDot: { width: 10, height: 10, borderRadius: 5 },
  countNum: { ...Typography.headingMedium, color: Colors.textPrimary },
  countLabel: { fontSize: 11, color: Colors.textTertiary },

  // Section title
  sectionTitle: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
    marginTop: Spacing.md,
    marginBottom: Spacing.xs,
  },

  // Classifications list
  listCard: { padding: 0, overflow: 'hidden' },
  clsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
  },
  clsRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider ?? Colors.border,
  },
  clsDot: { width: 10, height: 10, borderRadius: 5 },
  clsName: { ...Typography.labelLarge, color: Colors.textPrimary },
  clsReason: { fontSize: 12, color: Colors.textTertiary, marginTop: 1 },
  clsChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
  },
  clsChipText: { fontSize: 11, fontWeight: '700' },

  // Interaction warnings
  warnRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
  },
  warnNutrients: { ...Typography.labelMedium, color: Colors.textPrimary },
  warnSeverity: { fontSize: 12, color: Colors.textTertiary, marginTop: 2 },

  // AI explain button
  aiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.lg,
    paddingVertical: 14,
    marginTop: Spacing.md,
  },
  aiBtnLoading: { opacity: 0.7 },
  aiBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  aiErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.xs,
  },
  aiErrorText: { fontSize: 12, color: Colors.error, flex: 1 },

  // AI result card
  aiCard: { padding: Spacing.md, gap: Spacing.sm, marginTop: Spacing.sm },
  aiHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  aiTag: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
  },
  aiSummary: { ...Typography.bodyMedium, color: Colors.textPrimary, lineHeight: 22 },
  aiSubtitle: {
    ...Typography.labelMedium,
    color: Colors.textSecondary,
    marginTop: Spacing.sm,
  },
  aiListItem: { flexDirection: 'row', gap: 6, marginTop: 4 },
  aiListBullet: { color: Colors.primary, fontWeight: '700', marginTop: 1 },
  aiListText: { ...Typography.bodySmall, color: Colors.textPrimary, flex: 1, lineHeight: 18 },
  aiDisclaimer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    marginTop: Spacing.sm,
    lineHeight: 16,
  },

  disclaimer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: Spacing.xl,
    lineHeight: 16,
  },

  reportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: 12,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryMuted,
    marginTop: Spacing.sm,
  },
  reportBtnText: { color: Colors.primary, fontWeight: '700', fontSize: 14 },
  reportErrorText: {
    ...Typography.caption,
    color: Colors.error,
    textAlign: 'center',
    marginTop: 6,
  },
});
