import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/AuthContext';
import { getSupplementCatalog, type CatalogItem } from '@/lib/backend-api';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';

const CATEGORY_LABELS: Record<string, string> = {
  vitamin: '비타민',
  mineral: '미네랄',
  fatty_acid: '지방산',
  amino_acid: '아미노산',
  herbal: '허브',
  digestive: '소화',
  other: '기타',
};

export default function SupplementCatalogScreen() {
  const { session } = useAuth();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback(
    (q: string) => {
      if (!session) return;
      setLoading(true);
      setError(null);
      getSupplementCatalog(session, q ? { q } : undefined)
        .then((resp) => setItems(resp.items))
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false));
    },
    [session],
  );

  // Initial load + debounced search on query change.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(query), query ? 350 : 0);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, search]);

  const handleSelect = (item: CatalogItem) => {
    // Navigate to add-supplement with pre-filled catalog data.
    router.push(
      `/add-supplement?fromCatalog=1&catalogId=${encodeURIComponent(item.catalog_id)}&name=${encodeURIComponent(item.name)}&unit=${encodeURIComponent(item.unit)}`,
    );
  };

  return (
    <View style={styles.container}>
      {/* Nav bar */}
      <View style={styles.navBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.navTitle}>카탈로그 검색</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Search bar */}
      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={18} color={Colors.textTertiary} />
        <TextInput
          style={styles.searchInput}
          placeholder="성분명으로 검색 (예: 마그네슘, Vitamin D)"
          placeholderTextColor={Colors.textTertiary}
          value={query}
          onChangeText={setQuery}
          autoFocus
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
        {loading ? <ActivityIndicator size="small" color={Colors.primary} /> : null}
      </View>

      {error ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => search(query)}>
            <Text style={styles.retryText}>다시 시도</Text>
          </TouchableOpacity>
        </View>
      ) : items.length === 0 && !loading ? (
        <View style={styles.centered}>
          <Ionicons name="search" size={36} color={Colors.textTertiary} />
          <Text style={styles.emptyTitle}>
            {query ? `"${query}"에 대한 결과 없음` : '성분명을 입력하세요'}
          </Text>
          {!query && (
            <Text style={styles.emptyBody}>카탈로그에서 성분을 검색하면 자동으로 채워집니다.</Text>
          )}
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
          {items.map((item) => (
            <CatalogRow key={item.catalog_id} item={item} onSelect={handleSelect} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function CatalogRow({
  item,
  onSelect,
}: {
  item: CatalogItem;
  onSelect: (item: CatalogItem) => void;
}) {
  const categoryLabel = item.category
    ? (CATEGORY_LABELS[item.category] ?? item.category)
    : null;
  const aliasPreview = item.aliases.slice(0, 3).join(', ');
  return (
    <TouchableOpacity style={styles.row} onPress={() => onSelect(item)} activeOpacity={0.7}>
      <View style={styles.rowIcon}>
        <Ionicons name="flask-outline" size={20} color={Colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName}>{item.name}</Text>
        {aliasPreview ? (
          <Text style={styles.rowAliases} numberOfLines={1}>{aliasPreview}</Text>
        ) : null}
        <View style={styles.rowMeta}>
          {categoryLabel ? (
            <Text style={styles.rowCategory}>{categoryLabel}</Text>
          ) : null}
          <Text style={styles.rowUnit}>{item.unit}</Text>
        </View>
      </View>
      <Ionicons name="add-circle-outline" size={22} color={Colors.primary} />
    </TouchableOpacity>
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    margin: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchInput: {
    flex: 1,
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
    padding: 0,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
  },
  errorText: { ...Typography.bodyMedium, color: Colors.error, textAlign: 'center' },
  retryText: { ...Typography.labelLarge, color: Colors.primary },
  emptyTitle: { ...Typography.headingSmall, color: Colors.textSecondary, textAlign: 'center' },
  emptyBody: { ...Typography.bodySmall, color: Colors.textTertiary, textAlign: 'center' },
  list: { paddingHorizontal: Spacing.md, paddingBottom: 48, gap: Spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.borderLight,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowName: { ...Typography.labelLarge, color: Colors.textPrimary },
  rowAliases: { ...Typography.caption, color: Colors.textTertiary, marginTop: 2 },
  rowMeta: { flexDirection: 'row', gap: Spacing.sm, marginTop: 4 },
  rowCategory: {
    ...Typography.labelSmall,
    color: Colors.primary,
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  rowUnit: { ...Typography.caption, color: Colors.textTertiary, alignSelf: 'center' },
});
