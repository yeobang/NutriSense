import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { StateBlock } from '@/components/shared/StateBlock';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useHealthHistory } from '@/hooks/useHealthHistory';

function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

function formatHours(v: number | null): string {
  if (v == null) return '--';
  const h = Math.floor(v);
  const m = Math.round((v - h) * 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

export default function HealthHistoryScreen() {
  const {
    recovery,
    recentState,
    wearable,
    connections,
    noWearDays,
    isLoading,
    error,
  } = useHealthHistory(90);

  const needsSyncCheck = connections.some((row) =>
    isStaleSync(row.last_synced_at, row.created_at),
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
        >
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>건강 히스토리</Text>
        <View style={styles.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {error ? (
          <StateBlock
            icon="alert-circle-outline"
            title="기록을 불러오지 못했어요"
            body={error.message}
          />
        ) : null}
        {isLoading ? (
          <StateBlock
            icon="hourglass-outline"
            title="히스토리를 불러오는 중"
            body="최근 회복, 컨디션, 웨어러블 기록을 확인하고 있어요."
          />
        ) : null}

        <View style={styles.overviewRow}>
          <OverviewStat
            label="회복"
            value={formatStatusLabel(recovery[0]?.recovery_status)}
            sub={recovery[0] ? formatDate(recovery[0].as_of) : '기록 없음'}
          />
          <OverviewStat
            label="동기화"
            value={needsSyncCheck ? '확인' : '정상'}
            sub={`${connections.length}개 연결`}
          />
          <OverviewStat
            label="미착용"
            value={`${noWearDays.length}`}
            sub="최근 14일"
          />
        </View>

        <Section title="동기화 상태" count={connections.length}>
          {connections.map((row) => {
            const stale = isStaleSync(row.last_synced_at, row.created_at);
            return (
              <View key={row.id} style={[styles.row, stale && styles.warningRow]}>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{formatSource(row.source)}</Text>
                  <Text style={styles.rowSub}>
                    마지막 동기화 {row.last_synced_at ? formatDate(row.last_synced_at) : '없음'}
                  </Text>
                  {row.last_error ? <Text style={styles.error}>{row.last_error}</Text> : null}
                </View>
                <Ionicons
                  name={stale || row.last_error ? 'warning-outline' : 'checkmark-circle-outline'}
                  size={20}
                  color={stale || row.last_error ? Colors.warning : Colors.success}
                />
              </View>
            );
          })}
        </Section>

        <Section title="미착용일" count={noWearDays.length}>
          {noWearDays.slice(0, 7).map((date) => (
            <View key={date} style={styles.row}>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle}>{date}</Text>
                <Text style={styles.rowSub}>웨어러블 기록 없음</Text>
              </View>
              <Ionicons name="remove-circle-outline" size={18} color={Colors.textTertiary} />
            </View>
          ))}
        </Section>

        <Section title="회복 기록" count={recovery.length}>
          {recovery.slice(0, 30).map((row) => (
            <View key={row.id} style={styles.timelineRow}>
              <View style={styles.timelineRail}>
                <View style={styles.timelineDot} />
              </View>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle}>{formatDate(row.as_of)}</Text>
                <Text style={styles.rowSub}>
                  {formatStatusLabel(row.recovery_status)} · 불확실성 {row.uncertainty_level}
                </Text>
              </View>
              <Text style={styles.countText}>{row.caution_signals?.length ?? 0}</Text>
            </View>
          ))}
        </Section>

        <Section title="컨디션 기록" count={recentState.length}>
          {recentState.slice(0, 30).map((row) => {
            const flags = [
              row.fatigue && '피로감',
              row.poor_sleep && '수면 부족',
              row.stress && '스트레스',
              row.soreness && '근육 뻐근함',
              row.low_appetite && '식욕 저하',
            ].filter(Boolean);
            return (
              <TouchableOpacity
                key={row.id}
                style={styles.timelineRow}
                onPress={() => router.push({
                  pathname: '/recent-state-capture',
                  params: { recentStateId: row.id, next: '/health-history' },
                })}
                accessibilityRole="button"
                accessibilityLabel={`${formatDate(row.created_at)} 컨디션 기록 수정`}
              >
                <View style={styles.timelineRail}>
                  <View style={styles.timelineDotMuted} />
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{formatDate(row.created_at)}</Text>
                  <Text style={styles.rowSub}>{flags.length ? flags.join(', ') : '선택 항목 없음'}</Text>
                </View>
                <Ionicons name="create-outline" size={18} color={Colors.textTertiary} />
              </TouchableOpacity>
            );
          })}
        </Section>

        <Section title="웨어러블 추세" count={wearable.length}>
          {wearable.slice(0, 30).map((row) => (
            <View key={row.id} style={styles.metricRow}>
              <Text style={styles.rowTitle}>{formatDate(row.metric_date)}</Text>
              <View style={styles.metricGrid}>
                <Metric label="수면" value={formatHours(row.sleep_hours)} />
                <Metric label="HRV" value={row.hrv_sdnn_ms == null ? '--' : `${Math.round(row.hrv_sdnn_ms)}ms`} />
                <Metric label="RHR" value={row.resting_hr_bpm == null ? '--' : `${Math.round(row.resting_hr_bpm)}bpm`} />
              </View>
            </View>
          ))}
        </Section>
      </ScrollView>
    </View>
  );
}

function OverviewStat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <View style={styles.overviewStat}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.overviewValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text>
    </View>
  );
}

function formatSource(source: string): string {
  switch (source) {
    case 'apple_health':
      return 'Apple Health';
    case 'apple_health_export_xml':
      return 'Apple Health export';
    case 'garmin':
      return 'Garmin';
    default:
      return source;
  }
}

function formatStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'fresh':
      return '가벼움';
    case 'balanced':
      return '균형';
    case 'strained':
      return '부담';
    case 'insufficient_data':
      return '데이터 부족';
    default:
      return '--';
  }
}

function isStaleSync(lastSyncedAt: string | null, createdAt: string): boolean {
  const now = Date.now();
  const staleMs = 24 * 60 * 60 * 1000;
  const anchor = lastSyncedAt ?? createdAt;
  return now - new Date(anchor).getTime() > staleMs;
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.countText}>{count}</Text>
      </View>
      {count === 0 ? <Text style={styles.muted}>아직 기록이 없습니다</Text> : children}
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },
  header: {
    paddingTop: 58,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...Type.title20, color: Colors.textPrimary },
  scroll: { padding: Spacing.lg, paddingBottom: 120, gap: Spacing.lg },
  overviewRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  overviewStat: {
    flex: 1,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
    gap: 3,
  },
  overviewValue: { ...Type.title20, color: Colors.textPrimary },
  section: { gap: Spacing.sm },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { ...Type.title20, color: Colors.textPrimary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  warningRow: {
    borderWidth: 1,
    borderColor: Colors.warning,
  },
  rowMain: { flex: 1 },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  timelineRail: {
    width: 18,
    alignItems: 'center',
    paddingTop: 3,
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.primary,
  },
  timelineDotMuted: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.textTertiary,
  },
  rowTitle: { ...Type.body16, color: Colors.textPrimary, fontWeight: '700' },
  rowSub: { ...Type.caption11, color: Colors.textTertiary, marginTop: 2 },
  countText: { ...Type.label12, color: Colors.textTertiary },
  metricRow: {
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.surfaceSecondary,
    borderRadius: Radius.innerCard,
  },
  metricGrid: { flexDirection: 'row', gap: Spacing.sm },
  metric: {
    flex: 1,
    padding: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.innerCard,
  },
  metricLabel: { ...Type.caption11, color: Colors.textTertiary },
  metricValue: { ...Type.label12, color: Colors.textPrimary, marginTop: 2 },
  muted: { ...Type.body14, color: Colors.textTertiary },
  error: { ...Type.body14, color: Colors.error },
});
