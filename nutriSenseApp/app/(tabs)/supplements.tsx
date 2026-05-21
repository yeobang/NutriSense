import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { StateBlock } from '@/components/shared/StateBlock';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSupplementLogs } from '@/hooks/useSupplementLogs';
import { useSupplementAdherenceToday } from '@/hooks/useSupplementAdherenceToday';
import { SkeletonCard } from '@/components/shared/SkeletonLoader';

const SUPPLEMENT_COLORS = [
  { color: '#FEF3C7', iconColor: '#F59E0B' },
  { color: '#DCFCE7', iconColor: '#22C55E' },
  { color: '#EBF3EE', iconColor: '#3F7D58' },
  { color: '#FEE2E2', iconColor: '#EF4444' },
  { color: '#F3F4F6', iconColor: '#6B7280' },
  { color: '#FDF4FF', iconColor: '#A855F7' },
];

function getSupplementColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return SUPPLEMENT_COLORS[hash % SUPPLEMENT_COLORS.length];
}

export default function SupplementsScreen() {
  const { t } = useLanguage();
  const { logs, isLoading, error } = useSupplementLogs();
  const {
    bySupplementId,
    takenCount,
    toggleTaken,
    isLoading: adherenceLoading,
  } = useSupplementAdherenceToday();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState(t.supplements.all);

  // Category filter is search-only for now; category data requires a catalog join
  // that is not yet performed at the supplement_log level.
  const filtered = logs.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase())
  );
  const remainingCount = Math.max(logs.length - takenCount, 0);
  const multiIngredientCount = logs.filter((log) => log.nutrient_entries.length > 1).length;

  const CATEGORIES = [t.supplements.all, t.supplements.vitamins, t.supplements.minerals, t.supplements.fattyAcids, t.supplements.digestive];

  return (
    <View style={styles.container}>
      {/* Header */}
      <LinearGradient colors={['#1F3329', '#3F7D58']} style={styles.header}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.headerTitle}>{t.supplements.title}</Text>
            <Text style={styles.headerSub}>
              {isLoading || adherenceLoading ? '...' : `${takenCount}/${logs.length}`} {t.supplements.takenToday}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => router.push('/add-supplement')}
          >
            <Ionicons name="add" size={22} color="#fff" />
          </TouchableOpacity>
        </View>
        {/* Progress — shows proportion of logs loaded vs total; mocked at 100% when data arrives */}
        <View style={styles.progressContainer}>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: isLoading ? '0%' : '100%' }]} />
          </View>
          <Text style={styles.progressText}>{isLoading || adherenceLoading ? '...' : `${takenCount}`}</Text>
        </View>
      </LinearGradient>

      <View style={styles.summaryRow}>
        <StackStat
          icon="checkbox-outline"
          label="오늘 복용"
          value={isLoading || adherenceLoading ? '...' : `${takenCount}/${logs.length}`}
          tone="primary"
        />
        <StackStat
          icon="time-outline"
          label="남은 항목"
          value={isLoading || adherenceLoading ? '...' : `${remainingCount}`}
          tone="warning"
        />
        <StackStat
          icon="layers-outline"
          label="복합 제품"
          value={isLoading ? '...' : `${multiIngredientCount}`}
          tone="muted"
        />
      </View>

      {/* Search */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color={Colors.textTertiary} />
          <TextInput
            style={styles.searchInput}
            placeholder={t.supplements.searchPlaceholder}
            placeholderTextColor={Colors.textTertiary}
            value={search}
            onChangeText={setSearch}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textTertiary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Category filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.categories}
      >
        {CATEGORIES.map(cat => (
          <TouchableOpacity
            key={cat}
            style={[styles.categoryChip, activeCategory === cat && styles.categoryChipActive]}
            onPress={() => setActiveCategory(cat)}
          >
            <Text style={[styles.categoryText, activeCategory === cat && styles.categoryTextActive]}>
              {cat}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Supplement list */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
        {error ? (
          <StateBlock
            icon="alert-circle-outline"
            title="보충제 기록을 불러오지 못했어요"
            body={error.message}
          />
        ) : isLoading ? (
          <>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </>
        ) : (
          <>
            <View style={styles.listHeaderRow}>
              <View>
                <Text style={styles.listTitle}>내 보충제 스택</Text>
                <Text style={styles.listCount}>{filtered.length} {t.supplements.count}</Text>
              </View>
              <TouchableOpacity
                style={styles.analysisBtn}
                onPress={() => router.push('/(tabs)/analysis')}
              >
                <Ionicons name="analytics-outline" size={14} color={Colors.primary} />
                <Text style={styles.analysisBtnText}>분석</Text>
              </TouchableOpacity>
            </View>
            {filtered.map(log => {
              const firstEntry = log.nutrient_entries[0];
              const dose = firstEntry
                ? `${firstEntry.quantity ?? ''} ${firstEntry.unit ?? ''}`.trim()
                : null;
              const entryCount = log.nutrient_entries.length;
              const { color, iconColor } = getSupplementColor(log.name);
              const taken = Boolean(bySupplementId[log.id]?.taken);

              return (
                <TouchableOpacity
                  key={log.id}
                  onPress={() => router.push(`/supplement-item?logId=${log.id}`)}
                  activeOpacity={0.85}
                >
                  <Card style={styles.suppCard}>
                    <View style={[styles.suppIcon, { backgroundColor: color }]}>
                      <Ionicons name="medical" size={22} color={iconColor} />
                    </View>
                    <View style={styles.suppInfo}>
                      <View style={styles.suppNameRow}>
                        <Text style={styles.suppName}>{log.name}</Text>
                        <View style={[styles.statusDot, { backgroundColor: Colors.primary }]} />
                      </View>
                      <Text style={styles.suppBrand}>{log.source ?? ''}</Text>
                      <View style={styles.suppMeta}>
                        {dose ? <MetaTag icon="flask-outline" text={dose} /> : null}
                        {log.frequency ? <MetaTag icon="repeat-outline" text={log.frequency} /> : null}
                        {log.time_of_day ? <MetaTag icon="time-outline" text={log.time_of_day.slice(0, 5)} /> : null}
                        {log.with_food != null ? (
                          <MetaTag icon="restaurant-outline" text={log.with_food ? '식사와 함께' : '식사 무관'} />
                        ) : null}
                        {log.brand ? <MetaTag icon="pricetag-outline" text={log.brand} /> : null}
                        {entryCount > 0 ? <MetaTag icon="nutrition-outline" text={`${entryCount}개 성분`} /> : null}
                      </View>
                    </View>
                    <TouchableOpacity
                      style={[styles.checkBtn, taken && styles.checkBtnTaken]}
                      onPress={(event) => {
                        event.stopPropagation();
                        void toggleTaken(log.id);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${log.name} 오늘 복용 표시`}
                    >
                      <Ionicons
                        name={taken ? 'checkmark' : 'ellipse-outline'}
                        size={18}
                        color={taken ? '#fff' : Colors.textTertiary}
                      />
                    </TouchableOpacity>
                    <Ionicons name="chevron-forward" size={16} color={Colors.textTertiary} />
                  </Card>
                </TouchableOpacity>
              );
            })}

            {/* Empty state */}
            {filtered.length === 0 && (
              <StateBlock
                icon="medical-outline"
                title={t.supplements.noSupplementsTitle}
                body={t.supplements.noSupplementsText}
                actionLabel="보충제 추가"
                onAction={() => router.push('/add-supplement')}
              />
            )}
          </>
        )}
      </ScrollView>

      {/* FAB */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => router.push('/add-supplement')}
        activeOpacity={0.88}
      >
        <LinearGradient colors={['#3F7D58', '#5C9B75']} style={styles.fabGradient}>
          <Ionicons name="add" size={26} color="#fff" />
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

function MetaTag({ icon, text }: { icon: any; text: string }) {
  return (
    <View style={styles.metaTag}>
      <Ionicons name={icon} size={10} color={Colors.textTertiary} />
      <Text style={styles.metaText}>{text}</Text>
    </View>
  );
}

function StackStat({
  icon,
  label,
  value,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  tone: 'primary' | 'warning' | 'muted';
}) {
  const color =
    tone === 'primary' ? Colors.primary :
    tone === 'warning' ? Colors.warning :
    Colors.textSecondary;
  return (
    <View style={styles.stackStat}>
      <Ionicons name={icon} size={17} color={color} />
      <Text style={styles.stackStatValue}>{value}</Text>
      <Text style={styles.stackStatLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    paddingTop: 60,
    paddingBottom: Spacing.lg,
    paddingHorizontal: Spacing.lg,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.md,
  },
  headerTitle: { ...Typography.headingLarge, color: '#fff' },
  headerSub: { fontSize: 13, color: 'rgba(255,255,255,0.65)', marginTop: 2 },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  progressBar: {
    flex: 1,
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.accent,
    borderRadius: BorderRadius.full,
  },
  progressText: { fontSize: 12, fontWeight: '700', color: 'rgba(255,255,255,0.8)' },
  summaryRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    backgroundColor: Colors.surface,
  },
  stackStat: {
    flex: 1,
    padding: Spacing.sm,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: BorderRadius.md,
    gap: 3,
  },
  stackStatValue: { ...Typography.headingSmall, color: Colors.textPrimary },
  stackStatLabel: { ...Typography.caption, color: Colors.textTertiary },
  searchContainer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.background,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  categories: {
    // Horizontal chip row — each pill is the same height, even padding,
    // borderless surface chip for inactive / filled primary for active.
    // Old version used borderWidth 1.5 (sub-pixel) + Spacing.sm gap which
    // read as jittery.
    paddingHorizontal: Spacing.lg,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: Colors.surface,
    alignItems: 'center',
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.surfaceMuted,
  },
  categoryChipActive: {
    backgroundColor: Colors.primary,
  },
  categoryText: { ...Typography.labelMedium, color: Colors.textSecondary, lineHeight: 16 },
  categoryTextActive: { color: '#fff' },
  listContent: {
    padding: Spacing.lg,
    paddingBottom: 100,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  listTitle: { ...Typography.headingSmall, color: Colors.textPrimary },
  listCount: { ...Typography.bodySmall, color: Colors.textTertiary, marginTop: 2 },
  analysisBtn: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primaryMuted,
  },
  analysisBtnText: { ...Typography.labelMedium, color: Colors.primary },
  suppCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  suppIcon: {
    // Perfect circle — radius = size / 2. The previous BorderRadius.md (12)
    // produced rounded squares that looked misaligned next to the supplement
    // text. Same circle convention as the home tab's supplement row.
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suppInfo: { flex: 1 },
  suppNameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  suppName: { ...Typography.headingSmall, color: Colors.textPrimary, flex: 1 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  suppBrand: { ...Typography.bodySmall, color: Colors.textTertiary, marginTop: 2 },
  suppMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  metaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.background,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
  },
  metaText: { fontSize: 10, color: Colors.textTertiary },
  checkBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  checkBtnTaken: {
    backgroundColor: Colors.primary,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: Spacing.xxl,
    gap: Spacing.sm,
  },
  emptyTitle: { ...Typography.headingSmall, color: Colors.textSecondary },
  emptyText: { ...Typography.bodySmall, color: Colors.textTertiary },
  fab: {
    position: 'absolute',
    bottom: 90,
    right: Spacing.lg,
    borderRadius: 28,
    overflow: 'hidden',
    ...(Shadows.large as object),
  },
  fabGradient: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
