import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { useSupplementAdherenceToday } from '@/hooks/useSupplementAdherenceToday';
import { deleteSupplementLog } from '@/lib/backend-api';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import type { SupplementLogWithEntries } from '@/hooks/useSupplementLogs';

const FREQUENCY_LABEL: Record<string, string> = {
  daily: '매일',
  twice_daily: '하루 2회',
  weekly: '주 1회',
  as_needed: '필요 시',
};

export default function SupplementItemScreen() {
  const { session } = useAuth();
  const { logId } = useLocalSearchParams<{ logId: string }>();
  const [log, setLog] = useState<SupplementLogWithEntries | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState(false);
  const { bySupplementId, toggleTaken, isLoading: adherenceLoading } = useSupplementAdherenceToday();

  const handleDelete = () => {
    Alert.alert(
      '보충제 삭제',
      `"${log?.name ?? '이 보충제'}"를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.`,
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            if (!logId || !session) return;
            setDeleting(true);
            try {
              await deleteSupplementLog(logId, session);
              router.back();
            } catch (e: any) {
              Alert.alert('오류', e?.message ?? '삭제에 실패했습니다.');
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  useEffect(() => {
    if (!logId) {
      setError('보충제 ID가 없습니다.');
      setLoading(false);
      return;
    }

    supabase
      .from('supplement_logs')
      .select('*, nutrient_entries(*)')
      .eq('id', logId)
      .single()
      .then(({ data, error: dbError }) => {
        if (dbError) {
          setError(dbError.message);
        } else {
          setLog(data as SupplementLogWithEntries);
        }
        setLoading(false);
      });
  }, [logId]);

  const taken = logId ? Boolean(bySupplementId[logId]?.taken) : false;

  const handleToggle = async () => {
    if (!logId) return;
    try {
      await toggleTaken(logId);
    } catch {
      // Adherence hook already handles error state internally
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle} numberOfLines={1}>
          {log?.name ?? '보충제 상세'}
        </Text>
        <TouchableOpacity
          onPress={handleDelete}
          style={styles.deleteBtn}
          hitSlop={8}
          disabled={deleting || !log}
        >
          <Ionicons name="trash-outline" size={20} color={Colors.error} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={Colors.error} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : !log ? null : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {/* Header card */}
          <View style={styles.headerCard}>
            <View style={styles.iconCircle}>
              <Ionicons name="medical" size={28} color={Colors.primary} />
            </View>
            <View style={styles.headerInfo}>
              <Text style={styles.supplementName}>{log.name}</Text>
              {log.brand ? <Text style={styles.supplementBrand}>{log.brand}</Text> : null}
              <View style={styles.sourceBadge}>
                <Text style={styles.sourceText}>{log.source === 'ocr' ? 'OCR 입력' : '직접 입력'}</Text>
              </View>
            </View>
          </View>

          {/* Today taken toggle */}
          <TouchableOpacity
            style={[styles.takenBtn, taken && styles.takenBtnActive]}
            onPress={handleToggle}
            disabled={adherenceLoading}
            activeOpacity={0.85}
          >
            <Ionicons
              name={taken ? 'checkmark-circle' : 'ellipse-outline'}
              size={22}
              color={taken ? '#fff' : Colors.primary}
            />
            <Text style={[styles.takenBtnText, taken && styles.takenBtnTextActive]}>
              {taken ? '오늘 복용 완료' : '오늘 복용 표시'}
            </Text>
          </TouchableOpacity>

          {/* Metadata */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>복용 정보</Text>
            <View style={styles.metaCard}>
              <MetaRow icon="repeat-outline" label="빈도"
                value={log.frequency ? (FREQUENCY_LABEL[log.frequency] ?? log.frequency) : '미설정'} />
              {log.time_of_day ? (
                <MetaRow icon="time-outline" label="복용 시각" value={log.time_of_day.slice(0, 5)} />
              ) : null}
              <MetaRow
                icon="restaurant-outline"
                label="식사 여부"
                value={log.with_food == null ? '미설정' : log.with_food ? '식사와 함께' : '식사 무관'}
              />
              {log.every_other_day ? (
                <MetaRow icon="calendar-outline" label="격일 복용" value="격일" />
              ) : null}
              {log.sku ? <MetaRow icon="barcode-outline" label="SKU" value={log.sku} /> : null}
              {log.batch_number ? (
                <MetaRow icon="list-outline" label="배치 번호" value={log.batch_number} />
              ) : null}
            </View>
          </View>

          {/* Nutrient entries */}
          {log.nutrient_entries.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>성분 ({log.nutrient_entries.length}개)</Text>
              {log.nutrient_entries.map((entry) => (
                <View key={entry.id} style={styles.entryRow}>
                  <View style={styles.entryLeft}>
                    <Text style={styles.entryName}>{entry.name}</Text>
                    {entry.source_text && entry.source_text !== entry.name ? (
                      <Text style={styles.entrySource}>원문: {entry.source_text}</Text>
                    ) : null}
                  </View>
                  <View style={styles.entryRight}>
                    {entry.quantity != null ? (
                      <Text style={styles.entryDose}>{entry.quantity}{entry.unit}</Text>
                    ) : (
                      <Text style={styles.entryDoseEmpty}>용량 없음</Text>
                    )}
                    {entry.match_confidence != null ? (
                      <Text style={styles.entryConfidence}>
                        신뢰도 {Math.round(entry.match_confidence * 100)}%
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Notes */}
          {log.notes ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>메모</Text>
              <View style={styles.notesCard}>
                <Text style={styles.notesText}>{log.notes}</Text>
              </View>
            </View>
          ) : null}

          <Text style={styles.footer}>
            등록일: {new Date(log.created_at).toLocaleDateString('ko-KR')}
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

function MetaRow({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={styles.metaRow}>
      <Ionicons name={icon} size={16} color={Colors.textTertiary} />
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaValue}>{value}</Text>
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
  deleteBtn: { width: 40, alignItems: 'flex-end' },
  navTitle: { ...Typography.headingSmall, color: Colors.textPrimary, flex: 1, textAlign: 'center' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
  },
  errorText: { ...Typography.bodyMedium, color: Colors.error, textAlign: 'center' },
  scroll: { padding: Spacing.md, paddingBottom: 48, gap: Spacing.md },
  headerCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: { flex: 1, gap: 4 },
  supplementName: { ...Typography.headingMedium, color: Colors.textPrimary },
  supplementBrand: { ...Typography.bodySmall, color: Colors.textSecondary },
  sourceBadge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.surfaceMuted,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 2,
    marginTop: 2,
  },
  sourceText: { ...Typography.caption, color: Colors.textTertiary },
  takenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.primary,
  },
  takenBtnActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  takenBtnText: { ...Typography.labelLarge, color: Colors.primary },
  takenBtnTextActive: { color: '#fff' },
  section: { gap: Spacing.sm },
  sectionTitle: { ...Typography.labelLarge, color: Colors.textPrimary },
  metaCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  metaLabel: { ...Typography.bodySmall, color: Colors.textSecondary, width: 72 },
  metaValue: { ...Typography.bodyMedium, color: Colors.textPrimary, flex: 1 },
  entryRow: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  entryLeft: { flex: 1, gap: 2 },
  entryName: { ...Typography.bodyMedium, color: Colors.textPrimary, fontWeight: '600' },
  entrySource: { ...Typography.caption, color: Colors.textTertiary },
  entryRight: { alignItems: 'flex-end', gap: 2 },
  entryDose: { ...Typography.labelLarge, color: Colors.primary },
  entryDoseEmpty: { ...Typography.caption, color: Colors.textTertiary },
  entryConfidence: { ...Typography.caption, color: Colors.textTertiary },
  notesCard: {
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  notesText: { ...Typography.bodyMedium, color: Colors.textSecondary, lineHeight: 22 },
  footer: {
    ...Typography.caption,
    color: Colors.textTertiary,
    textAlign: 'center',
    marginTop: Spacing.sm,
  },
});
