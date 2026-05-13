/**
 * Daily recent-state capture (B008).
 *
 * Captures fatigue / poor sleep / stress / soreness / low appetite + an
 * optional short note. Writes one row per day to `recent_state_logs` and
 * routes the user back where they came from.
 *
 * Triggers: home tab daily prompt, or before any AI Condition Assistant call
 * that hasn't already received recent state for today.
 */
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import { Button } from '@/components/shared/Button';
import { Input } from '@/components/shared/Input';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { triggerRecoveryAnalyze } from '@/lib/backend-api';
import { useRecentStateToday } from '@/hooks/useRecentStateToday';
import { setDismissedToday } from '@/lib/recent-state-dismiss';

type StateKey = 'fatigue' | 'poor_sleep' | 'stress' | 'soreness' | 'low_appetite';

interface StateOption {
  key: StateKey;
  ko: string;
  en: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const OPTIONS: StateOption[] = [
  { key: 'fatigue',     ko: '피로감',       en: 'Fatigue',       icon: 'battery-dead-outline' },
  { key: 'poor_sleep',  ko: '수면 부족',    en: 'Poor sleep',    icon: 'moon-outline' },
  { key: 'stress',      ko: '스트레스',     en: 'Stress',        icon: 'cloudy-outline' },
  { key: 'soreness',    ko: '근육통/피로',  en: 'Soreness',      icon: 'fitness-outline' },
  { key: 'low_appetite',ko: '식욕 저하',    en: 'Low appetite',  icon: 'restaurant-outline' },
];

export default function RecentStateCaptureScreen() {
  const { language } = useLanguage();
  const { user, session } = useAuth();
  // Detect whether today already has a row — if yes the save handler
  // updates that row instead of inserting a duplicate.
  const { todayRowId } = useRecentStateToday();
  const params = useLocalSearchParams<{ next?: string; recentStateId?: string }>();
  const [selected, setSelected] = useState<Record<StateKey, boolean>>({
    fatigue: false,
    poor_sleep: false,
    stress: false,
    soreness: false,
    low_appetite: false,
  });
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const isKo = language === 'ko';
  const editRowId = params.recentStateId as string | undefined;

  useEffect(() => {
    if (!user || !editRowId) return;
    let active = true;
    (supabase.from('recent_state_logs') as any)
      .select('fatigue, poor_sleep, stress, soreness, low_appetite, custom_note')
      .eq('user_id', user.id)
      .eq('id', editRowId)
      .maybeSingle()
      .then(({ data, error }: { data: any; error: any }) => {
        if (!active || error || !data) return;
        setSelected({
          fatigue: Boolean(data.fatigue),
          poor_sleep: Boolean(data.poor_sleep),
          stress: Boolean(data.stress),
          soreness: Boolean(data.soreness),
          low_appetite: Boolean(data.low_appetite),
        });
        setNote(data.custom_note ?? '');
      });
    return () => {
      active = false;
    };
  }, [editRowId, user]);

  const toggle = (k: StateKey) => setSelected((s) => ({ ...s, [k]: !s[k] }));

  const onSave = async () => {
    if (!user) {
      Alert.alert(isKo ? '로그인이 필요합니다' : 'Login required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        user_id: user.id,
        fatigue: selected.fatigue,
        poor_sleep: selected.poor_sleep,
        stress: selected.stress,
        soreness: selected.soreness,
        low_appetite: selected.low_appetite,
        custom_note: note.trim() || null,
      };
      // If the user already logged today, update that row in place. Without
      // this branch, opening the screen twice on the same day would create
      // two rows and the engine would average / pick the wrong one.
      let dbError: any = null;
      if (editRowId) {
        const { error: updateError } = await (supabase.from('recent_state_logs') as any)
          .update(payload)
          .eq('id', editRowId)
          .eq('user_id', user.id);
        dbError = updateError;
      } else if (todayRowId) {
        const { error: updateError } = await (supabase.from('recent_state_logs') as any)
          .update(payload)
          .eq('id', todayRowId);
        dbError = updateError;
      } else {
        const { error: insertError } = await (supabase.from('recent_state_logs') as any)
          .insert(payload);
        dbError = insertError;
      }
      if (dbError) throw dbError;
      // Trigger an immediate recovery analyzer re-run with the just-saved
      // subjective state so the home tab card reflects the new alignment
      // without waiting for the nightly cron. Best-effort: failures are
      // logged but don't block the user from leaving the screen — the
      // backend's nightly run will pick the row up regardless.
      if (!editRowId) {
        try {
          await triggerRecoveryAnalyze(session, {
            fatigue: selected.fatigue,
            poor_sleep: selected.poor_sleep,
            stress: selected.stress,
            soreness: selected.soreness,
            low_appetite: selected.low_appetite,
          });
        } catch (analyzeError) {
          console.warn('[recent-state] analyze trigger failed (non-blocking):', analyzeError);
        }
      }
      // Route back. Default: home tab.
      const nextRoute = (params.next as string) || '/(tabs)';
      router.replace(nextRoute as never);
    } catch (e: any) {
      Alert.alert(
        isKo ? '저장 실패' : 'Save failed',
        e?.message || (isKo ? '잠시 후 다시 시도해주세요.' : 'Please try again shortly.'),
      );
    } finally {
      setSaving(false);
    }
  };

  const onSkip = () => {
    // Treat Skip as "don't ask again today" so the home prompt also disappears.
    // Fire-and-forget — the route should happen immediately; the AsyncStorage
    // write is best-effort (helper swallows its own errors). If it fails, the
    // user just sees the prompt again on next focus.
    void setDismissedToday();
    const nextRoute = (params.next as string) || '/(tabs)';
    router.replace(nextRoute as never);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{isKo ? '오늘 컨디션은 어떠세요?' : "How are you feeling today?"}</Text>
        <Text style={styles.subtitle}>
          {isKo
            ? '오늘 해당하는 항목을 선택해주세요. 회복 분석에 참고로만 쓰입니다.'
            : 'Tap whichever applies today. Used only as context for recovery analysis.'}
        </Text>

        <View style={styles.grid}>
          {OPTIONS.map((opt) => {
            const active = selected[opt.key];
            return (
              <TouchableOpacity
                key={opt.key}
                style={[styles.tile, active && styles.tileActive]}
                onPress={() => toggle(opt.key)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={opt.icon}
                  size={28}
                  color={active ? Colors.primary : Colors.textSecondary}
                />
                <Text style={[styles.tileLabel, active && styles.tileLabelActive]}>
                  {isKo ? opt.ko : opt.en}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.noteLabel}>
          {isKo ? '메모 (선택)' : 'Note (optional)'}
        </Text>
        <Input
          value={note}
          onChangeText={setNote}
          placeholder={isKo ? '선택 입력 (예: 어제 늦게 잤음)' : 'Optional (e.g. went to bed late)'}
        />

        <View style={styles.disclaimerBox}>
          <Text style={styles.disclaimer}>
            {isKo
              ? '이 정보는 오늘 회복 분석에만 사용되며, 의학적 진단이 아닙니다. 참고용입니다.'
              : 'Used only as context for today\'s recovery read. Not a medical diagnosis.'}
          </Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity onPress={onSkip} style={styles.skipBtn} disabled={saving}>
          <Text style={styles.skipText}>{isKo ? '건너뛰기' : 'Skip'}</Text>
        </TouchableOpacity>
        <Button
          title={saving ? (isKo ? '저장 중...' : 'Saving...') : (isKo ? '저장' : 'Save')}
          onPress={onSave}
          disabled={saving}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { padding: Spacing.lg, paddingBottom: 100 },
  title: { ...Typography.titleL, color: Colors.textPrimary, marginBottom: Spacing.xs },
  subtitle: { ...Typography.body, color: Colors.textSecondary, marginBottom: Spacing.lg },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  tile: {
    width: '48%',
    aspectRatio: 1.6,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  tileActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.surfaceMuted,
  },
  tileLabel: { ...Typography.body, color: Colors.textSecondary },
  tileLabelActive: { color: Colors.primary, fontWeight: '600' },
  noteLabel: {
    ...Typography.captionStrong,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  disclaimerBox: {
    marginTop: Spacing.md,
    padding: Spacing.sm,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.surfaceMuted,
  },
  disclaimer: { ...Typography.caption, color: Colors.textSecondary },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
    backgroundColor: Colors.background,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: Spacing.md,
  },
  skipBtn: { padding: Spacing.sm },
  skipText: { ...Typography.body, color: Colors.textSecondary },
});
