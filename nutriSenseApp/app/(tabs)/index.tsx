import React, { useCallback, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { FadeIn } from '@/components/shared/FadeIn';
import { PressableScale } from '@/components/shared/PressableScale';
import { SkeletonListItem } from '@/components/shared/SkeletonLoader';
import { CautionPill } from '@/components/home/CautionPill';
import { RecoveryHero } from '@/components/home/RecoveryHero';
import { SignalCard } from '@/components/home/SignalCard';
import { RecentStatePromptCard } from '@/components/recovery/RecentStatePromptCard';
import { EnrichmentNudge } from '@/components/recovery/EnrichmentNudge';
import {
  Colors,
  Radius,
  Spacing,
  Type,
} from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useProfile } from '@/hooks/useProfile';
import { useRecentStateToday } from '@/hooks/useRecentStateToday';
import { useRecoveryToday } from '@/hooks/useRecoveryToday';
import { useWearableSync } from '@/hooks/useWearableSync';
import {
  useSupplementLogs,
  type SupplementLogWithEntries,
} from '@/hooks/useSupplementLogs';
import { getInitials, getSupplementColor } from '@/lib/dashboard-utils';
import { isDismissedToday, setDismissedToday } from '@/lib/recent-state-dismiss';
import {
  DEMO_RECOVERY_SUMMARY,
  DEMO_SIGNAL_VALUES,
  DEMO_SUPPLEMENT_LOGS,
  shouldUseDemoFallback,
} from '@/lib/dev-mock';
import {
  explainCautionSignalKo,
  formatCautionSignalKo,
  getRecoveryStatusHelp,
  getSignalHelp,
  pickPrimaryCautionSignal,
  type SignalKind as HelpSignalKind,
} from '@/lib/recovery-display';
import { analyzeRecovery } from '@/lib/backend-api';
import type { EvidenceCardRef, RecoveryCautionSignal, RecoveryStatus, StackInsight } from '@/lib/backend-api';

// ─────────────────────────────────────────────────────────────────────────────
// Geometric tokens — every circle on this screen uses radius = size / 2.
// Every content tile uses Radius.innerCard. Same-row mixing of round + square
// is the bug class we're solving here.
// ─────────────────────────────────────────────────────────────────────────────
const SIZE_AVATAR = 40;
const SIZE_BELL = 40;
const SIZE_SUPP_ICON = 44;

function formatHours(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm === 0 ? `${hh}시간` : `${hh}시간 ${mm}분`;
}

function formatDeltaMinutes(deltaMin: number): string {
  const sign = deltaMin > 0 ? '+' : '−';
  const abs = Math.abs(deltaMin);
  return `${sign}${abs}분`;
}

function formatDeltaPct(deltaPct: number, unit = '%'): string {
  const sign = deltaPct > 0 ? '+' : '−';
  return `${sign}${Math.abs(Math.round(deltaPct))}${unit}`;
}

function formatDeltaBpm(deltaBpm: number): string {
  const sign = deltaBpm > 0 ? '+' : '−';
  return `${sign}${Math.abs(Math.round(deltaBpm))}bpm`;
}

interface SignalView {
  value: string | null;
  deltaLabel: string | null;
  deltaPct: number | null;
}

type SignalKind = 'sleep' | 'hrv' | 'rhr';

interface SnapshotShape {
  today: number | null;
  baseline_p50: number | null;
  baseline_p25: number | null;
  baseline_p75: number | null;
  recent_p50: number | null;
  n_days: number;
}

/**
 * Resolve a SignalCard view from either a live snapshot or the demo
 * fallback. Returns null fields when neither side has both `today` and
 * `baseline_p50` — SignalCard then renders "—" + "동기화 후 표시" rather
 * than fabricating context. CLAUDE.md no-fabricated-numbers rule.
 */
function pickSignalView(
  live: SnapshotShape | undefined | null,
  demo: SnapshotShape | null,
  kind: SignalKind,
): SignalView {
  const snap = live && live.today != null ? live : demo;
  if (!snap || snap.today == null || snap.baseline_p50 == null) {
    return { value: null, deltaLabel: null, deltaPct: null };
  }
  const today = snap.today;
  const base = snap.baseline_p50;
  const deltaPct = base !== 0 ? ((today - base) / base) * 100 : null;
  if (kind === 'sleep') {
    return {
      value: formatHours(today),
      deltaLabel: formatDeltaMinutes(Math.round((today - base) * 60)),
      deltaPct,
    };
  }
  if (kind === 'hrv') {
    return {
      value: `${Math.round(today)}ms`,
      deltaLabel: deltaPct != null ? formatDeltaPct(deltaPct) : null,
      deltaPct,
    };
  }
  return {
    value: `${Math.round(today)}bpm`,
    deltaLabel: formatDeltaBpm(today - base),
    deltaPct,
  };
}

export default function DashboardScreen() {
  const { t } = useLanguage();
  const { session } = useAuth();
  const { profile } = useProfile();
  const { logs: realLogs, isLoading: logsLoading } = useSupplementLogs();
  const { data: recoveryData, summary: realRecovery, isLoading: recoveryLoading, refetch: refetchRecovery } = useRecoveryToday();
  const { runSync } = useWearableSync();
  const {
    loggedToday: recentStateLoggedToday,
    isLoading: recentStateLoading,
    error: recentStateError,
  } = useRecentStateToday();

  // "Don't ask again today" gate. The flag self-expires at local midnight
  // because it's stored as a YYYY-MM-DD string and compared against today.
  // Reload on focus so the prompt reappears the next calendar day without
  // a manual app restart.
  const [dismissedToday, setDismissedTodayState] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      isDismissedToday().then((flag) => {
        if (active) setDismissedTodayState(flag);
      });
      return () => {
        active = false;
      };
    }, []),
  );
  const onDismissRecentStatePrompt = useCallback(() => {
    setDismissedTodayState(true);
    void setDismissedToday();
  }, []);

  // On focus: sync HealthKit rollups (throttled to 1 hr), trigger a fresh
  // analyze run so the summary reflects the newly uploaded wearable data,
  // then read the updated summary. Both analyze and refetch are best-effort —
  // failures fall back to whatever the backend last computed.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      runSync()
        .then(() => analyzeRecovery({}, session))
        .catch(() => {})
        .then(() => {
          if (active) void refetchRecovery();
        });
      return () => { active = false; };
    }, [runSync, session, refetchRecovery]),
  );

  // Dev fallback — fixture data so the wearable-first design path is visible
  // before the HealthKit dev build (B010) ships. Hidden in production builds.
  const useDemo = shouldUseDemoFallback();
  const usingDemoRecovery = useDemo && !realRecovery && !recoveryLoading;
  const usingDemoLogs = useDemo && realLogs.length === 0 && !logsLoading;

  const recovery = usingDemoRecovery ? DEMO_RECOVERY_SUMMARY : realRecovery;
  const logs = usingDemoLogs
    ? (DEMO_SUPPLEMENT_LOGS as unknown as SupplementLogWithEntries[])
    : realLogs;
  const isDemo = usingDemoRecovery || usingDemoLogs;

  // Build the 3 SignalCard inputs. Real recovery summaries now carry
  // signal_snapshots (today + baseline_p50 per key signal); when those are
  // present we render real numbers + a real delta. Demo path uses
  // DEMO_SIGNAL_VALUES. Empty / insufficient_data summaries pass through
  // as null → SignalCard shows "—" + "동기화 후 표시".
  const sleepView = pickSignalView(
    recovery?.signal_snapshots?.sleep_hours,
    usingDemoRecovery
      ? { today: DEMO_SIGNAL_VALUES.sleep_today_hours, baseline_p50: DEMO_SIGNAL_VALUES.sleep_baseline_hours, baseline_p25: null, baseline_p75: null, recent_p50: null, n_days: 28 }
      : null,
    'sleep',
  );
  const hrvView = pickSignalView(
    recovery?.signal_snapshots?.hrv_sdnn_ms,
    usingDemoRecovery
      ? { today: DEMO_SIGNAL_VALUES.hrv_today_ms, baseline_p50: DEMO_SIGNAL_VALUES.hrv_baseline_ms, baseline_p25: null, baseline_p75: null, recent_p50: null, n_days: 28 }
      : null,
    'hrv',
  );
  const rhrView = pickSignalView(
    recovery?.signal_snapshots?.resting_hr_bpm,
    usingDemoRecovery
      ? { today: DEMO_SIGNAL_VALUES.rhr_today_bpm, baseline_p50: DEMO_SIGNAL_VALUES.rhr_baseline_bpm, baseline_p25: null, baseline_p75: null, recent_p50: null, n_days: 28 }
      : null,
    'rhr',
  );

  const displayName = profile?.full_name ?? t.dashboard.goodMorning;
  const initials = getInitials(profile?.full_name ?? null);

  // The answer that goes under the status word — single most important
  // specific reason, derived from caution signals. Falls back to status sub.
  const primarySignal = pickPrimaryCautionSignal(recovery?.caution_signals);
  const primaryReason = formatCautionSignalKo(primarySignal);

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {/* Hero — answer-first: status word + most important specific reason. */}
        <RecoveryHero
          status={recovery?.recovery_status}
          uncertainty={recovery?.uncertainty_level}
          primaryReason={primaryReason}
          loading={recoveryLoading}
          demo={isDemo}
          greeting={t.dashboard.goodMorning}
          userName={displayName}
          onPressStatus={() => openStatusHelp(recovery?.recovery_status)}
          topRight={
            <>
              <PressableScale style={{ marginRight: Spacing.xs }}>
                <View style={styles.bellBtn}>
                  <Ionicons
                    name="notifications-outline"
                    size={20}
                    color="#fff"
                  />
                </View>
              </PressableScale>
              <PressableScale>
                <View style={styles.avatarBtn}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
              </PressableScale>
            </>
          }
        />

        <FadeIn index={4}>
          <PressableScale onPress={() => router.push('/recovery-detail')}>
            <DailyReadSummary
              status={recovery?.recovery_status}
              reason={primaryReason}
              stackCount={logs.length}
              hasRecentState={recentStateLoggedToday}
              loading={recoveryLoading}
            />
          </PressableScale>
        </FadeIn>

        {/* Core signals — sleep / HRV / RHR with delta vs baseline. Each
            card is tappable for a definition Alert (what the signal is,
            what unit, what "평소" means). */}
        <FadeIn index={5} style={styles.signalRow}>
          <SignalCard
            label="수면"
            value={sleepView.value}
            betterWhen="higher"
            deltaLabel={sleepView.deltaLabel}
            deltaPct={sleepView.deltaPct}
            windowHint={getSignalHelp('sleep').windowHint}
            onPress={() => openSignalHelp('sleep')}
          />
          <SignalCard
            label="심박변이도"
            value={hrvView.value}
            betterWhen="higher"
            deltaLabel={hrvView.deltaLabel}
            deltaPct={hrvView.deltaPct}
            windowHint={getSignalHelp('hrv').windowHint}
            onPress={() => openSignalHelp('hrv')}
          />
          <SignalCard
            label="안정시 심박"
            value={rhrView.value}
            betterWhen="lower"
            deltaLabel={rhrView.deltaLabel}
            deltaPct={rhrView.deltaPct}
            windowHint={getSignalHelp('rhr').windowHint}
            onPress={() => openSignalHelp('rhr')}
          />
        </FadeIn>

        {/* Enrichment nudges — "adding this data makes your read better".
            Shown when the recovery summary lists missing enhancing signals
            (sleep / training load / respiration). Never blocks the reading. */}
        {recovery?.missing_data_warnings?.length ? (
          <FadeIn index={6}>
            <EnrichmentNudge missingSignals={recovery.missing_data_warnings} />
          </FadeIn>
        ) : null}

        <FadeIn index={7}>
          <PressableScale onPress={() => router.push('/health-history')}>
            <View style={styles.historyLink}>
              <View style={styles.historyIcon}>
                <Ionicons name="time-outline" size={18} color={Colors.primary} />
              </View>
              <Text style={styles.historyText}>건강 히스토리</Text>
              <Ionicons name="chevron-forward" size={18} color={Colors.textTertiary} />
            </View>
          </PressableScale>
        </FadeIn>

        {/* Recent-state daily prompt (B008). Shown only when the user hasn't
            logged subjective state today AND hasn't dismissed today's prompt.
            Without this signal, the recovery engine's subjective_state_alignment
            stays at neutral and the "wearable shows strain but you reported
            feeling fine" divergence never fires. */}
        {!dismissedToday ? (
          <RecentStatePromptCard
            loggedToday={recentStateLoggedToday}
            isLoading={recentStateLoading}
            error={recentStateError}
            onDismiss={onDismissRecentStatePrompt}
          />
        ) : null}

        {/* Caution signals — horizontal carousel. Hidden when none. */}
        {recovery?.caution_signals?.length ? (
          <FadeIn index={6}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>회복 신호</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carousel}
              decelerationRate="fast"
            >
              {recovery.caution_signals.map((s, idx) => {
                const title = formatCautionSignalKo(s) ?? '회복 신호';
                return (
                  <CautionPill
                    key={`${s.code}-${idx}`}
                    severity={s.severity}
                    title={title}
                    onPress={() => openCautionDetail(s, title)}
                  />
                );
              })}
            </ScrollView>
          </FadeIn>
        ) : null}

        {/* Focus areas — chip row. Hidden when none. */}
        {recovery?.suggested_focus_areas?.length ? (
          <FadeIn index={7}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {recovery.suggested_focus_areas.map((area) => (
                <View key={area} style={styles.chip}>
                  <Text style={styles.chipText}>{formatFocusArea(area)}</Text>
                </View>
              ))}
            </ScrollView>
          </FadeIn>
        ) : null}

        {/* Evidence cards —근거 section. Shown when the recovery engine
            emits suggested_evidence_topics and the library has reviewed
            cards for them. Hidden when empty (fresh state / no data). */}
        {recoveryData?.evidence_cards?.length ? (
          <FadeIn index={8}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>근거</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carousel}
              decelerationRate="fast"
            >
              {recoveryData.evidence_cards.map((card) => (
                <EvidenceCard key={card.id} card={card} />
              ))}
            </ScrollView>
          </FadeIn>
        ) : null}

        {/* Stack insights — 내 스택 점검: supplement × recovery topic cross-reference.
            Shown when the engine found a topic that matches a nutrient in the user's
            stack. Intentionally conservative — only keyword-matched, never fabricated. */}
        {recoveryData?.stack_insights?.length ? (
          <FadeIn index={9}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>내 스택 점검</Text>
            </View>
            <View style={{ paddingHorizontal: Spacing.lg, gap: Spacing.sm }}>
              {recoveryData.stack_insights.map((insight, idx) => (
                <StackInsightCard
                  key={`${insight.supplement_log_id}-${idx}`}
                  insight={insight}
                />
              ))}
            </View>
          </FadeIn>
        ) : null}

        {/* Stack preview */}
        <FadeIn index={10}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>{t.dashboard.todaysSupplements}</Text>
            <PressableScale onPress={() => router.push('/(tabs)/supplements')}>
              <Text style={styles.sectionLink}>{t.common.seeAll}</Text>
            </PressableScale>
          </View>
          {logsLoading ? (
            <View style={styles.skeletonStack}>
              <SkeletonListItem style={styles.skeletonItem} />
              <SkeletonListItem style={styles.skeletonItem} />
              <SkeletonListItem style={styles.skeletonItem} />
            </View>
          ) : logs.length === 0 ? (
            <PressableScale onPress={() => router.push('/add-supplement')}>
              <View style={styles.emptyStack}>
                <Ionicons name="add-circle-outline" size={20} color={Colors.primary} />
                <Text style={styles.emptyStackText}>
                  {t.supplements.noSupplementsText}
                </Text>
              </View>
            </PressableScale>
          ) : (
            <View style={{ paddingHorizontal: Spacing.lg }}>
              {logs.slice(0, 4).map((log) => (
                <SupplementRow key={log.id} log={log} />
              ))}
            </View>
          )}
        </FadeIn>

        {/* Scan CTA */}
        <FadeIn index={11}>
          <PressableScale onPress={() => router.push('/add-supplement')}>
            <View style={styles.primaryCta}>
              <View style={styles.primaryCtaIcon}>
                <Ionicons name="scan-outline" size={20} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.primaryCtaTitle}>{t.dashboard.scanLabel}</Text>
                <Text style={styles.primaryCtaSub}>{t.dashboard.scanSub}</Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color="rgba(255,255,255,0.7)"
              />
            </View>
          </PressableScale>
        </FadeIn>

        {/* AI insight — only when there's something concrete to say. */}
        {logs.length > 0 ? (
          <FadeIn index={12}>
            <View style={styles.insightCard}>
              <View style={styles.insightHeader}>
                <Text style={styles.insightTag}>{t.dashboard.aiInsight}</Text>
              </View>
              <Text style={styles.insightTitle}>아직 인사이트가 없습니다</Text>
              <Text style={styles.insightBody}>
                영양제를 등록하고 분석을 실행하면 맞춤 인사이트가 여기에 표시됩니다.
              </Text>
              <PressableScale onPress={() => router.push('/(tabs)/analysis')}>
                <View style={styles.insightAction}>
                  <Text style={styles.insightActionText}>분석 탭에서 시작하기</Text>
                  <Ionicons name="arrow-forward" size={14} color={Colors.primary} />
                </View>
              </PressableScale>
              <Text style={styles.disclaimer}>참고용입니다</Text>
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SupplementRow({ log }: { log: SupplementLogWithEntries }) {
  const firstEntry = log.nutrient_entries[0];
  const dose = firstEntry
    ? `${firstEntry.quantity ?? ''} ${firstEntry.unit ?? ''}`.trim()
    : null;
  const { color, iconColor } = getSupplementColor(log.name);
  const meta = [dose, log.frequency].filter(Boolean).join(' · ');

  return (
    <PressableScale onPress={() => router.push(`/supplement-item?logId=${log.id}`)}>
      <View style={styles.suppRow}>
        <View style={[styles.suppIcon, { backgroundColor: color }]}>
          <Ionicons name="medical" size={20} color={iconColor} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.suppName} numberOfLines={1}>{log.name}</Text>
          {meta ? (
            <Text style={styles.suppMeta} numberOfLines={1}>{meta}</Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={Colors.textTertiary} />
      </View>
    </PressableScale>
  );
}

function DailyReadSummary({
  status,
  reason,
  stackCount,
  hasRecentState,
  loading,
}: {
  status: RecoveryStatus | null | undefined;
  reason: string | null;
  stackCount: number;
  hasRecentState: boolean;
  loading: boolean;
}) {
  const statusText = formatStatusLabel(status);
  const reasonText = reason ?? '아직 두드러진 주의 신호는 없습니다.';
  return (
    <View style={styles.dailyCard}>
      <View style={styles.dailyHeader}>
        <Text style={styles.dailyEyebrow}>오늘의 체크</Text>
        <Text style={styles.dailyStatus}>{loading ? '확인 중' : statusText}</Text>
      </View>
      <View style={styles.dailyGrid}>
        <DailyItem
          icon="pulse-outline"
          label="몸 상태"
          value={loading ? '신호를 확인하고 있어요' : statusText}
        />
        <DailyItem
          icon="help-circle-outline"
          label="가능한 설명"
          value={reasonText}
        />
        <DailyItem
          icon="medical-outline"
          label="보충제 스택"
          value={stackCount > 0 ? `${stackCount}개 기록됨` : '아직 기록 없음'}
        />
        <DailyItem
          icon="checkbox-outline"
          label="다음 확인"
          value={hasRecentState ? '주관 상태 기록 완료' : '오늘 컨디션 기록하기'}
        />
      </View>
      <Text style={styles.dailyDisclaimer}>
        이 내용은 참고용입니다. 진단이나 치료 판단이 아니라 오늘 상태를 점검하는 용도로만 사용하세요.
      </Text>
    </View>
  );
}

function DailyItem({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.dailyItem}>
      <Ionicons name={icon} size={16} color={Colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.dailyItemLabel}>{label}</Text>
        <Text style={styles.dailyItemValue} numberOfLines={2}>{value}</Text>
      </View>
    </View>
  );
}

const EVIDENCE_LEVEL_COLOR: Record<string, string> = {
  high: '#166534',
  moderate: '#854D0E',
  low: '#6B7280',
  consensus_guideline: '#1E40AF',
};
const EVIDENCE_LEVEL_LABEL: Record<string, string> = {
  high: '높음',
  moderate: '보통',
  low: '낮음',
  consensus_guideline: '가이드라인',
};

function EvidenceCard({ card }: { card: EvidenceCardRef }) {
  const color = EVIDENCE_LEVEL_COLOR[card.evidence_level] ?? '#6B7280';
  const levelLabel = EVIDENCE_LEVEL_LABEL[card.evidence_level] ?? card.evidence_level;
  return (
    <PressableScale onPress={() => router.push(`/evidence-detail?id=${card.id}`)}>
      <View style={styles.evidenceCard}>
        <View style={[styles.evidenceLevelPill, { backgroundColor: color + '22' }]}>
          <Text style={[styles.evidenceLevelText, { color }]}>{levelLabel}</Text>
        </View>
        <Text style={styles.evidenceClaim} numberOfLines={4}>{card.claim}</Text>
        {card.supplement_note ? (
          <Text style={styles.evidenceNote} numberOfLines={2}>{card.supplement_note}</Text>
        ) : null}
      </View>
    </PressableScale>
  );
}

function StackInsightCard({ insight }: { insight: StackInsight }) {
  const doseText = insight.current_quantity && insight.current_unit
    ? `${insight.current_quantity}${insight.current_unit}`
    : null;
  return (
    <View style={styles.stackInsightCard}>
      <View style={styles.stackInsightHeader}>
        <Text style={styles.stackInsightName} numberOfLines={1}>{insight.supplement_name}</Text>
        {doseText ? <Text style={styles.stackInsightDose}>{doseText}</Text> : null}
      </View>
      {insight.matched_nutrient_name !== insight.supplement_name ? (
        <Text style={styles.stackInsightNutrient}>성분: {insight.matched_nutrient_name}</Text>
      ) : null}
      <Text style={styles.stackInsightClaim} numberOfLines={3}>
        {insight.evidence_claim ?? '오늘의 회복 신호와 관련될 수 있는 성분입니다.'}
      </Text>
    </View>
  );
}

function formatStatusLabel(status: RecoveryStatus | null | undefined): string {
  switch (status) {
    case 'fresh':
      return '고강도 가능';
    case 'balanced':
      return '균형';
    case 'strained':
      return '회복 우선';
    case 'insufficient_data':
      return '데이터 부족';
    default:
      return '아직 없음';
  }
}

/**
 * Tapping a caution pill opens a detail Alert with the engine's reasoning
 * in plain Korean. Title = the short one-liner; body = explainCautionSignalKo
 * with the disclaimer baked in. Falls back gracefully when the explainer
 * has no template for the code (returns null) — we just show the title.
 */
function openCautionDetail(signal: RecoveryCautionSignal, title: string) {
  const body = explainCautionSignalKo(signal);
  Alert.alert(title, body ?? '참고용입니다. 자세한 분석은 분석 탭에서 확인하세요.');
}

/**
 * Tapping a SignalCard opens an Alert with "what is HRV, what unit, what
 * does 평소 mean for this signal" — the fix for the user feedback
 * "변이도가 뭔지 모르겠다".
 */
function openSignalHelp(kind: HelpSignalKind) {
  const help = getSignalHelp(kind);
  Alert.alert(help.name, help.body);
}

/**
 * Tapping the recovery status word ("부담" / "균형" / "프레시") opens an
 * Alert explaining what the status itself means + why it's shown.
 */
function openStatusHelp(status: RecoveryStatus | null | undefined) {
  const help = getRecoveryStatusHelp(status);
  Alert.alert(help.title, help.body);
}

/** Map analyzer focus-area codes to short Korean chip labels. */
function formatFocusArea(code: string): string {
  switch (code) {
    case 'sleep': return '수면';
    case 'hydration': return '수분';
    case 'caffeine': return '카페인';
    case 'training_volume': return '트레이닝 양';
    case 'training_intensity': return '트레이닝 강도';
    case 'stress': return '스트레스';
    case 'alcohol': return '음주';
    case 'stack_overlap': return '스택 중복';
    default: return code.replace(/_/g, ' ');
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },
  scroll: { paddingBottom: Spacing.xxl },

  bellBtn: {
    width: SIZE_BELL,
    height: SIZE_BELL,
    borderRadius: SIZE_BELL / 2,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBtn: {
    width: SIZE_AVATAR,
    height: SIZE_AVATAR,
    borderRadius: SIZE_AVATAR / 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...Type.label12, color: '#fff', fontWeight: '700' },

  signalRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
  },

  dailyCard: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
    gap: Spacing.md,
  },
  dailyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  dailyEyebrow: { ...Type.label12, color: Colors.textTertiary, fontWeight: '700' },
  dailyStatus: { ...Type.title20, color: Colors.textPrimary },
  dailyGrid: { gap: Spacing.sm },
  dailyItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  dailyItemLabel: { ...Type.caption11, color: Colors.textTertiary },
  dailyItemValue: { ...Type.body14, color: Colors.textPrimary, marginTop: 2 },
  dailyDisclaimer: { ...Type.caption11, color: Colors.textTertiary },

  evidenceCard: {
    width: 220,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
    gap: Spacing.xs,
  },
  evidenceLevelPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  evidenceLevelText: { ...Type.caption11, fontWeight: '700' },
  evidenceClaim: { ...Type.body14, color: Colors.textPrimary, lineHeight: 20 },
  evidenceNote: { ...Type.caption11, color: Colors.textSecondary, marginTop: 2 },

  stackInsightCard: {
    padding: Spacing.md,
    backgroundColor: Colors.primaryMuted,
    borderRadius: Radius.innerCard,
    gap: 4,
  },
  stackInsightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stackInsightName: { ...Type.body16, color: Colors.textPrimary, fontWeight: '700', flex: 1 },
  stackInsightDose: { ...Type.caption11, color: Colors.textTertiary },
  stackInsightNutrient: { ...Type.caption11, color: Colors.primary, fontWeight: '600' },
  stackInsightClaim: { ...Type.body14, color: Colors.textSecondary, lineHeight: 20, marginTop: 4 },

  historyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  historyIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primaryMuted,
  },
  historyText: { ...Type.body16, color: Colors.textPrimary, flex: 1, fontWeight: '700' },

  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.xl,
    marginBottom: Spacing.md,
  },
  sectionTitle: { ...Type.title20, color: Colors.textPrimary },
  sectionLink: { ...Type.label12, color: Colors.primary, fontWeight: '700' },

  carousel: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  chipRow: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.xs,
    marginTop: Spacing.md,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.chip,
  },
  chipText: { ...Type.label12, color: Colors.textSecondary },

  skeletonStack: { paddingHorizontal: Spacing.lg },
  skeletonItem: {
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    marginBottom: Spacing.sm,
  },
  emptyStack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  emptyStackText: { ...Type.body14, color: Colors.textSecondary },

  suppRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  suppIcon: {
    width: SIZE_SUPP_ICON,
    height: SIZE_SUPP_ICON,
    borderRadius: SIZE_SUPP_ICON / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suppName: { ...Type.body16, color: Colors.textPrimary, fontWeight: '700' },
  suppMeta: { ...Type.caption11, color: Colors.textTertiary, marginTop: 2 },

  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.textPrimary,
    borderRadius: Radius.innerCard,
  },
  primaryCtaIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryCtaTitle: { ...Type.body16, color: Colors.textInverse, fontWeight: '700' },
  primaryCtaSub: { ...Type.caption11, color: 'rgba(255,255,255,0.65)', marginTop: 2 },

  insightCard: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xl,
    padding: Spacing.md,
    backgroundColor: Colors.primaryMuted,
    borderRadius: Radius.innerCard,
    gap: Spacing.sm,
  },
  insightHeader: { flexDirection: 'row', alignItems: 'center' },
  insightTag: {
    ...Type.label12,
    color: Colors.primary,
    backgroundColor: Colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    overflow: 'hidden',
    fontWeight: '700',
  },
  insightTitle: { ...Type.title20, color: Colors.textPrimary },
  insightBody: { ...Type.body14, color: Colors.textSecondary },
  insightAction: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.xs },
  insightActionText: { ...Type.label12, color: Colors.primary, fontWeight: '700' },
  disclaimer: { ...Type.caption11, color: Colors.textTertiary, marginTop: Spacing.xs },
});
