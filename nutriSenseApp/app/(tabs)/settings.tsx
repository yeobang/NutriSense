import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  analyzeRecovery,
  deleteAccount,
  exportAccount,
  getNotificationPreferences,
  getWearableConnectionStatus,
  updateNotificationPreferences,
  type NotificationPreferences,
  type WearableConnectionStatus,
} from '@/lib/backend-api';
import { createAppleHealthKitProvider } from '@/lib/wearable/providers/apple-healthkit-provider';
import { syncWearableRollups } from '@/lib/wearable/sync';
import type { Language } from '@/constants/translations';
import { useProfile } from '@/hooks/useProfile';
import { useWearableSync } from '@/hooks/useWearableSync';
import { debugHealthKitToday } from '@/lib/healthkit';
import { getInitials } from '@/lib/dashboard-utils';

function formatWearableStatus(status: WearableConnectionStatus | null): string {
  if (!status) return '권한 설정';
  if (!status.connected) return '미연결';
  if (!status.last_synced_at) return '연결됨';
  const diffMs = Date.now() - new Date(status.last_synced_at).getTime();
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (days === 0) return '연결됨 · 오늘 동기화';
  if (days === 1) return '연결됨 · 1일 전';
  return `연결됨 · ${days}일 전`;
}

export default function SettingsScreen() {
  const { t, language, setLanguage } = useLanguage();
  const { session, signOut } = useAuth();
  const { profile } = useProfile();

  // Notification prefs are loaded from /v1/notifications/preferences on mount.
  // Initial values match the migration's column DEFAULTs so the UI doesn't
  // flicker between "everything off" and the loaded state. Once loaded,
  // toggles optimistically update + PUT in the background.
  const [prefs, setPrefs] = useState<NotificationPreferences>({
    daily_intake_reminder: true,
    weekly_insights: true,
    caution_alert: false,
    sync_status: false,
    streak: false,
    quiet_hours_start: null,
    quiet_hours_end: null,
    quiet_hours_timezone: 'Asia/Seoul',
  });
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [wearableStatus, setWearableStatus] = useState<WearableConnectionStatus | null>(null);
  const [wearableLoading, setWearableLoading] = useState(false);
  const { phase: syncPhase, forceSync } = useWearableSync();
  const [syncing, setSyncing] = useState(false);
  const displayName = profile?.full_name ?? session?.user?.email?.split('@')[0] ?? 'NUTRISENSE';
  const displayEmail = session?.user?.email ?? '';
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';
  const initials = getInitials(profile?.full_name ?? null) || displayName.slice(0, 2).toUpperCase();

  // Depend on access_token rather than the session object itself — the
  // useAuth() hook returns a new object reference on every render, which
  // would otherwise re-fire the effect on every state change.
  const sessionToken = session?.access_token ?? null;
  useEffect(() => {
    if (!session || !sessionToken) return;
    let active = true;
    getNotificationPreferences(session)
      .then((p) => {
        if (active) setPrefs(p);
      })
      .catch(() => {
        // Non-fatal — UI shows defaults; user can still toggle to retry.
      });
    setWearableLoading(true);
    getWearableConnectionStatus(session)
      .then((s) => {
        if (active) setWearableStatus(s);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setWearableLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);

  const togglePref = (key: keyof NotificationPreferences) => (value: boolean) => {
    if (typeof prefs[key] !== 'boolean') return;
    // Optimistic update + persist.
    setPrefs((prev) => ({ ...prev, [key]: value }));
    if (!session) return;
    updateNotificationPreferences(session, { [key]: value }).catch((err) => {
      // Revert on failure so the UI reflects what the server actually has.
      setPrefs((prev) => ({ ...prev, [key]: !value }));
      Alert.alert('알림 설정 저장 실패', err?.message ?? '잠시 후 다시 시도해 주세요.');
    });
  };

  const handleForceSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    // Full round-trip diagnostic: read HealthKit → count usable days → POST
    // rollups → run the recovery analyzer, surfacing the ACTUAL result/error at
    // each step (nothing swallowed). This pinpoints whether an empty dashboard
    // is a HealthKit, sync, baseline, or analyzer-status problem.
    const lines: string[] = [];
    try {
      // 1) Build 28-day rollups locally and count usable RHR/HRV days.
      const provider = createAppleHealthKitProvider();
      const end = new Date();
      const endDate = end.toISOString().slice(0, 10);
      const startDate = new Date(end.getTime() - 28 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const { rollups } = await provider.fetchDailyRollups(startDate, endDate);
      const rhrDays = rollups.filter((r) => r.resting_hr_bpm != null).length;
      const hrvDays = rollups.filter((r) => r.hrv_sdnn_ms != null).length;
      const sleepDays = rollups.filter((r) => r.sleep_hours != null).length;
      lines.push(`롤업 ${rollups.length}일: RHR ${rhrDays}일 / HRV ${hrvDays}일 / 수면 ${sleepDays}일`);
      lines.push(`(베이스라인엔 신호당 7일 이상 필요)`);

      // 2) POST rollups to the backend.
      try {
        const res = await syncWearableRollups(provider, session, { startDate, endDate });
        lines.push(`동기화: ${res.accepted}개 수락됨`);
      } catch (e: any) {
        lines.push(`동기화 ERROR: ${e?.message ?? e}`);
      }

      // 3) Run the analyzer and show what it returned.
      try {
        const out = await analyzeRecovery({ as_of: endDate }, session);
        const s = out.summary;
        lines.push(`분석상태: ${s.recovery_status}`);
        if (s.missing_data_warnings?.length) {
          lines.push(`누락신호: ${s.missing_data_warnings.join(', ')}`);
        }
      } catch (e: any) {
        lines.push(`분석 ERROR: ${e?.message ?? e}`);
      }

      // Refresh throttle/UI state via the hook too.
      await forceSync().catch(() => {});
      Alert.alert('동기화 진단', lines.join('\n') + '\n\n홈 화면을 확인해보세요.');
    } catch (e: any) {
      Alert.alert('동기화 진단', (lines.join('\n') + `\n전체 ERROR: ${e?.message ?? e}`).trim());
    } finally {
      setSyncing(false);
    }
  }, [forceSync, session, syncing]);

  // PIPA / GDPR portable export. The payload can be MBs; we hand it to the
  // OS Share sheet (Files / Mail / AirDrop) instead of attempting a
  // download UI — that's the simplest path that works in Expo Go without
  // expo-file-system / expo-sharing modules.
  const handleExportData = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const payload = await exportAccount(session);
      const rowsTotal = Object.values(payload.tables ?? {}).reduce(
        (sum, rows) => sum + (Array.isArray(rows) ? rows.length : 0),
        0,
      );
      const json = JSON.stringify(payload, null, 2);
      // Share API on iOS accepts a long message via the share sheet —
      // user can save to Files, send to themselves, or paste to email.
      await Share.share(
        {
          title: `nutrisense-export-${payload.user_id}.json`,
          message: json,
        },
        { dialogTitle: '내 데이터 내보내기' },
      );
      Alert.alert(
        '데이터 준비 완료',
        `테이블 ${Object.keys(payload.tables ?? {}).length}개, 총 ${rowsTotal.toLocaleString()}행을 내보냈어요.`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : '알 수 없는 오류';
      Alert.alert('데이터 내보내기 실패', message);
    } finally {
      setExporting(false);
    }
  };

  // Right-to-erasure. Confirmation Alert protects the destructive call;
  // the local supabase.auth.signOut() clears the persisted session so
  // the now-401 access_token never appears in another request.
  const handleDeleteAccount = () => {
    if (deleting) return;
    Alert.alert(
      '계정을 정말 삭제할까요?',
      '이 작업은 되돌릴 수 없습니다. 영양제 기록, 회복 데이터, 프로필 정보를 포함해 모든 데이터가 즉시 삭제됩니다.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteAccount(session);
              await supabase.auth.signOut();
              router.replace('/onboarding');
            } catch (err) {
              const message = err instanceof Error ? err.message : '알 수 없는 오류';
              Alert.alert('계정 삭제 실패', message);
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  // Map UI labels to the backend's notification_preferences columns. The
  // controlled vocabulary is enforced by the backend schema; adding a new
  // toggle here means adding a new column server-side first.
  const NOTIFICATION_SETTINGS: ReadonlyArray<{
    id: keyof NotificationPreferences;
    label: string;
    desc: string;
  }> = [
    { id: 'daily_intake_reminder', label: t.settings.dailyReminders, desc: t.settings.dailyRemindersDesc },
    { id: 'weekly_insights',       label: t.settings.weeklyInsights, desc: t.settings.weeklyInsightsDesc },
    { id: 'caution_alert',         label: t.settings.deficiencyAlerts, desc: t.settings.deficiencyAlertsDesc },
  ];

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
        {/* Header */}
        <LinearGradient colors={['#1F3329', '#3F7D58']} style={styles.header}>
          <Text style={styles.headerTitle}>{t.settings.title}</Text>
          {!!displayEmail && (
            <Text style={styles.headerSub}>{displayEmail}</Text>
          )}
        </LinearGradient>

        {/* Profile card */}
        <View style={styles.profileSection}>
          <Card style={styles.profileCard} variant="elevated">
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={styles.profileInfo}>
              <Text style={styles.profileName}>{displayName}</Text>
              {!!displayEmail && <Text style={styles.profileEmail}>{displayEmail}</Text>}
            </View>
            <TouchableOpacity style={styles.editBtn} onPress={() => router.push('/profile-setup')}>
              <Ionicons name="pencil-outline" size={18} color={Colors.primary} />
            </TouchableOpacity>
          </Card>
        </View>

        {/* Language Switcher */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t.settings.language}</Text>
          <Card style={styles.langCard} padding={0}>
            {([
              { id: 'ko', flag: '🇰🇷', label: '한국어' },
              { id: 'en', flag: '🇺🇸', label: 'English' },
              { id: 'ja', flag: '🇯🇵', label: '日本語' },
              { id: 'zh', flag: '🇨🇳', label: '中文 (简体)' },
            ] as const).map((lang, idx, arr) => (
              <TouchableOpacity
                key={lang.id}
                style={[
                  styles.langRow,
                  language === lang.id && styles.langRowActive,
                  idx < arr.length - 1 && styles.rowBorder,
                ]}
                onPress={() => setLanguage(lang.id)}
                activeOpacity={0.8}
              >
                <Text style={styles.langFlag}>{lang.flag}</Text>
                <Text style={[styles.langLabel, language === lang.id && styles.langLabelActive]}>
                  {lang.label}
                </Text>
                {language === lang.id && (
                  <Ionicons name="checkmark-circle" size={20} color={Colors.primary} />
                )}
              </TouchableOpacity>
            ))}
          </Card>
        </View>

        {/* Health profile */}
        <Section title={t.settings.healthProfile}>
          <SettingRow icon="person-outline" label={t.settings.personalInfo} onPress={() => router.push('/profile-setup')} />
          <SettingRow icon="fitness-outline" label={t.settings.healthGoals} onPress={() => router.push('/profile-setup')} />
          <SettingRow icon="medkit-outline" label={t.settings.medicalConditions} onPress={() => router.push('/profile-setup')} />
          <SettingRow
            icon="watch-outline"
            label="Apple Health 연동"
            value={wearableLoading ? '확인 중...' : formatWearableStatus(wearableStatus)}
            onPress={async () => {
              // Always surface the HealthKit diagnostic so it's reachable even
              // before a connection exists — otherwise a never-connecting state
              // can never be diagnosed (the diagnostic was previously gated on
              // wearableStatus.connected). Offer force-sync + permission screen
              // as follow-up actions.
              const diag = await debugHealthKitToday();
              Alert.alert('HealthKit 진단', diag, [
                { text: '강제 동기화', onPress: () => handleForceSync() },
                { text: '권한 화면', onPress: () => router.push('/healthkit-permission') },
                { text: '닫기', style: 'cancel' },
              ]);
            }}
            isLast
          />
        </Section>

        {/* Notifications */}
        <Section title={t.settings.notifications}>
          {NOTIFICATION_SETTINGS.map((n, idx) => (
            <View key={n.id} style={[
              styles.notifRow,
              idx < NOTIFICATION_SETTINGS.length - 1 && styles.rowBorder,
            ]}>
              <View style={styles.notifInfo}>
                <Text style={styles.notifLabel}>{n.label}</Text>
                <Text style={styles.notifDesc}>{n.desc}</Text>
              </View>
              <Switch
                value={Boolean(prefs[n.id])}
                onValueChange={togglePref(n.id)}
                trackColor={{ false: Colors.border, true: Colors.primaryLight }}
                thumbColor={prefs[n.id] ? Colors.primary : '#fff'}
                ios_backgroundColor={Colors.border}
                testID={`notif-toggle-${n.id}`}
              />
            </View>
          ))}
        </Section>

        {/* Data & Privacy */}
        <Section title={t.settings.dataPrivacy}>
          <SettingRow
            icon="document-text-outline"
            label="동의 내역"
            onPress={() => router.push('/consent-history')}
          />
          <SettingRow
            icon="time-outline"
            label="프로필 변경 내역"
            onPress={() => router.push('/profile-audit')}
          />
          <SettingRow
            icon="cloud-download-outline"
            label={t.settings.exportData}
            value={exporting ? '준비 중…' : undefined}
            onPress={handleExportData}
          />
          <SettingRow
            icon="trash-outline"
            label={t.settings.deleteAccount}
            value={deleting ? '삭제 중…' : undefined}
            onPress={handleDeleteAccount}
            destructive
            isLast
          />
        </Section>

        {/* Support */}
        <Section title={t.settings.support}>
          <SettingRow icon="help-circle-outline" label={t.settings.helpCenter} onPress={() => {}} />
          <SettingRow icon="mail-outline" label={t.settings.contactSupport} onPress={() => {}} />
          <SettingRow icon="star-outline" label={t.settings.rateApp} onPress={() => {}} isLast />
        </Section>

        {/* About */}
        <View style={styles.aboutSection}>
          <Image
            source={require('@/assets/images/nutrisense_logo.png')}
            style={styles.aboutLogo}
            resizeMode="contain"
          />
          <Text style={styles.aboutName}>NUTRISENSE</Text>
          <Text style={styles.aboutVersion}>{`Version ${appVersion}`}</Text>
          <Text style={styles.aboutCopyright}>© 2026 NutriSense Inc.</Text>
        </View>

        {/* Sign out */}
        <View style={styles.signOutSection}>
          <TouchableOpacity
            style={styles.signOutBtn}
            onPress={async () => {
              await signOut();
              router.replace('/login');
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="log-out-outline" size={20} color={Colors.error} />
            <Text style={styles.signOutText}>{t.settings.signOut}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Card style={styles.sectionCard} padding={0}>
        {children}
      </Card>
    </View>
  );
}

function SettingRow({
  icon,
  label,
  value,
  onPress,
  isLast = false,
  destructive = false,
}: {
  icon: any;
  label: string;
  value?: string;
  onPress: () => void;
  isLast?: boolean;
  destructive?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.settingRow, !isLast && styles.rowBorder]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.settingIcon, { backgroundColor: destructive ? Colors.errorLight : Colors.primaryMuted }]}>
        <Ionicons name={icon} size={18} color={destructive ? Colors.error : Colors.primary} />
      </View>
      <Text style={[styles.settingLabel, destructive && styles.settingLabelDestructive]}>{label}</Text>
      <View style={styles.settingRight}>
        {value && <Text style={styles.settingValue}>{value}</Text>}
        <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    paddingTop: 60,
    paddingBottom: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  headerTitle: { ...Typography.headingLarge, color: '#fff' },
  headerSub: { ...Typography.bodySmall, color: 'rgba(255,255,255,0.55)', marginTop: 3 },
  profileSection: {
    paddingHorizontal: Spacing.lg,
    marginTop: -Spacing.sm,
    paddingTop: Spacing.md,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...Typography.headingMedium, color: '#fff' },
  profileInfo: { flex: 1 },
  profileName: { ...Typography.headingSmall, color: Colors.textPrimary },
  profileEmail: { ...Typography.bodySmall, color: Colors.textSecondary, marginTop: 2 },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
  },
  sectionTitle: {
    ...Typography.labelLarge,
    color: Colors.textTertiary,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: Spacing.sm,
    paddingLeft: 4,
  },
  sectionCard: {},
  langCard: {},
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.md,
  },
  langRowActive: {
    backgroundColor: Colors.primaryMuted,
  },
  langFlag: { fontSize: 24 },
  langLabel: { ...Typography.bodyLarge, color: Colors.textSecondary, flex: 1 },
  langLabelActive: { color: Colors.primary, fontWeight: '600' },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.md,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingLabel: { ...Typography.bodyLarge, color: Colors.textPrimary, flex: 1 },
  settingLabelDestructive: { color: Colors.error },
  settingRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  settingValue: { ...Typography.bodyMedium, color: Colors.textTertiary },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.md,
  },
  notifInfo: { flex: 1 },
  notifLabel: { ...Typography.bodyMedium, color: Colors.textPrimary, fontWeight: '500' },
  notifDesc: { ...Typography.caption, color: Colors.textTertiary, marginTop: 2 },
  aboutSection: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.xs,
  },
  aboutLogo: { width: 48, height: 48, tintColor: Colors.primary, marginBottom: 8 },
  aboutName: { ...Typography.labelLarge, color: Colors.textPrimary, letterSpacing: 2 },
  aboutVersion: { ...Typography.bodySmall, color: Colors.textTertiary },
  aboutCopyright: { ...Typography.caption, color: Colors.textTertiary },
  signOutSection: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: 14,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.errorLight,
    backgroundColor: Colors.errorLight,
  },
  signOutText: { ...Typography.labelLarge, color: Colors.error },
});
