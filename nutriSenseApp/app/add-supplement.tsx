import React, { useState } from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { Input } from '@/components/shared/Input';
import { Button } from '@/components/shared/Button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { createSupplementLog } from '@/lib/backend-api';

function parseDose(raw: string): {
  quantity: number | null;
  unit: 'mg' | 'mcg' | 'IU' | 'g';
} {
  const m = raw.trim().match(/^([0-9.]+)\s*(mg|mcg|iu|IU|g)?$/i);
  if (!m) return { quantity: null, unit: 'mg' };
  const quantity = parseFloat(m[1]);
  const rawUnit = (m[2] ?? 'mg').toLowerCase();
  const unit: 'mg' | 'mcg' | 'IU' | 'g' =
    rawUnit === 'iu' ? 'IU' : (rawUnit as 'mg' | 'mcg' | 'g');
  return { quantity: isNaN(quantity) ? null : quantity, unit };
}

function mapFrequency(
  f: string,
): 'daily' | 'twice_daily' | 'weekly' | 'as_needed' | null {
  switch (f) {
    case 'Daily':
      return 'daily';
    case 'Twice Daily':
      return 'twice_daily';
    case 'Weekly':
      return 'weekly';
    default:
      return null;
  }
}

const { width } = Dimensions.get('window');

const FREQUENCIES = ['Daily', 'Twice Daily', 'Morning', 'Evening', 'With Meals', 'Weekly'];
const CATEGORIES = ['Vitamins', 'Minerals', 'Fatty Acids', 'Amino Acids', 'Herbal', 'Digestive', 'Other'];

export default function AddSupplementScreen() {
  const { t } = useLanguage();
  const { session } = useAuth();
  const params = useLocalSearchParams<{
    fromCatalog?: string;
    catalogId?: string;
    name?: string;
    unit?: string;
  }>();

  // If launched from the catalog picker, pre-fill and jump straight to manual form.
  const fromCatalog = params.fromCatalog === '1';
  const [method, setMethod] = useState<'scan' | 'manual' | null>(fromCatalog ? 'manual' : null);
  const [name, setName] = useState(params.name ? decodeURIComponent(params.name) : '');
  const [brand, setBrand] = useState('');
  // Pre-fill dose unit hint from catalog when available.
  const catalogUnit = params.unit ? decodeURIComponent(params.unit) : '';
  const [dose, setDose] = useState(catalogUnit ? `0 ${catalogUnit}` : '');
  const [notes, setNotes] = useState('');
  const [frequency, setFrequency] = useState('Daily');
  const [category, setCategory] = useState('Vitamins');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleSave = async () => {
    if (!name.trim() || !dose.trim()) return;
    setSaving(true);
    setSaveError(null);
    try {
      const { quantity, unit } = parseDose(dose);
      await createSupplementLog(
        {
          name: name.trim(),
          brand: brand.trim() || null,
          frequency: mapFrequency(frequency),
          source: 'manual',
          notes: notes.trim() || null,
          nutrient_entries: [
            {
              name: name.trim(),
              quantity,
              unit,
            },
          ],
        },
        session,
      );
      router.replace('/(tabs)/supplements');
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : '저장에 실패했습니다. 다시 시도해주세요.',
      );
      setSaving(false);
    }
  };

  if (method === null) {
    return (
      <View style={styles.container}>
        {/* Handle bar */}
        <View style={styles.handleBar} />

        <View style={styles.chooseHeader}>
          <TouchableOpacity onPress={() => router.back()} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={Colors.textSecondary} />
          </TouchableOpacity>
          <Text style={styles.chooseTitle}>{t.addSupplement.title}</Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={styles.chooseContent}>
          <Text style={styles.chooseSubtitle}>{t.addSupplement.howToAdd}</Text>

          <TouchableOpacity
            style={styles.methodCard}
            onPress={() => router.push('/front-scan')}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={['#1F3329', '#3F7D58']}
              style={styles.methodGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
            >
              <View style={styles.methodIconBig}>
                <Ionicons name="scan-outline" size={44} color="#fff" />
              </View>
              <Text style={styles.methodTitleWhite}>{t.addSupplement.scanLabel}</Text>
              <Text style={styles.methodDescWhite}>{t.addSupplement.scanDesc}</Text>
              <View style={styles.methodBadge}>
                <Ionicons name="flash" size={12} color="#F59E0B" />
                <Text style={styles.methodBadgeText}>{t.common.recommended}</Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.methodCardOutline]}
            onPress={() => setMethod('manual')}
            activeOpacity={0.85}
          >
            <View style={styles.methodIconOutline}>
              <Ionicons name="create-outline" size={36} color={Colors.primary} />
            </View>
            <Text style={styles.methodTitle}>{t.addSupplement.manualEntry}</Text>
            <Text style={styles.methodDesc}>{t.addSupplement.manualDesc}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.catalogBtn}
            onPress={() => router.push('/supplement-catalog')}
            activeOpacity={0.85}
          >
            <Ionicons name="search-outline" size={18} color={Colors.primary} />
            <Text style={styles.catalogBtnText}>카탈로그에서 검색</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.handleBar} />

      {/* Header */}
      <View style={styles.formHeader}>
        <TouchableOpacity onPress={() => setMethod(null)} style={styles.closeBtn}>
          <Ionicons name="arrow-back" size={22} color={Colors.textSecondary} />
        </TouchableOpacity>
        <Text style={styles.chooseTitle}>{t.addSupplement.manualTitle}</Text>
        <TouchableOpacity onPress={() => router.back()} style={styles.closeBtn}>
          <Ionicons name="close" size={22} color={Colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
        <Input label={t.addSupplement.productName} placeholder={t.addSupplement.productNamePlaceholder} value={name} onChangeText={setName} leftIcon="medical-outline" />
        <Input label={t.addSupplement.brand} placeholder={t.addSupplement.brandPlaceholder} value={brand} onChangeText={setBrand} leftIcon="business-outline" />
        <Input label={t.addSupplement.dose} placeholder={t.addSupplement.dosePlaceholder} value={dose} onChangeText={setDose} leftIcon="flask-outline" />

        {/* Category */}
        <Text style={styles.fieldLabel}>{t.addSupplement.category}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {CATEGORIES.map(c => (
            <TouchableOpacity
              key={c}
              style={[styles.chip, category === c && styles.chipActive]}
              onPress={() => setCategory(c)}
            >
              <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Frequency */}
        <Text style={[styles.fieldLabel, { marginTop: Spacing.md }]}>{t.addSupplement.frequency}</Text>
        <View style={styles.frequencyGrid}>
          {FREQUENCIES.map(f => (
            <TouchableOpacity
              key={f}
              style={[styles.freqChip, frequency === f && styles.freqChipActive]}
              onPress={() => setFrequency(f)}
            >
              <Text style={[styles.freqChipText, frequency === f && styles.freqChipTextActive]}>{f}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Notes */}
        <Input
          label={t.addSupplement.notes}
          placeholder={t.addSupplement.notesPlaceholder}
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={3}
        />

        {saveError && (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle-outline" size={16} color={Colors.error} />
            <Text style={styles.errorText}>{saveError}</Text>
          </View>
        )}

        <Button
          title={t.addSupplement.addButton}
          onPress={handleSave}
          loading={saving}
          disabled={!name.trim() || !dose.trim() || saving}
          icon={<Ionicons name="checkmark" size={18} color="#fff" />}
          iconPosition="right"
          style={{ marginTop: Spacing.md, marginBottom: Spacing.xxl }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.surface,
  },
  handleBar: {
    width: 40,
    height: 4,
    backgroundColor: Colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  chooseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chooseTitle: { ...Typography.headingMedium, color: Colors.textPrimary },
  chooseContent: {
    flex: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  chooseSubtitle: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  methodCard: {
    borderRadius: BorderRadius.xl,
    overflow: 'hidden',
    ...(Shadows.medium as object),
  },
  methodGradient: {
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  methodIconBig: {
    width: 80,
    height: 80,
    borderRadius: BorderRadius.xl,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  methodTitleWhite: { ...Typography.headingMedium, color: '#fff', textAlign: 'center' },
  methodDescWhite: {
    ...Typography.bodyMedium,
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'center',
    lineHeight: 22,
  },
  methodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245,158,11,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    marginTop: 4,
  },
  methodBadgeText: { fontSize: 12, fontWeight: '700', color: '#F59E0B' },
  methodCardOutline: {
    borderRadius: BorderRadius.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    ...(Shadows.small as object),
  },
  methodIconOutline: {
    width: 72,
    height: 72,
    borderRadius: BorderRadius.xl,
    backgroundColor: Colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  methodTitle: { ...Typography.headingMedium, color: Colors.textPrimary, textAlign: 'center' },
  methodDesc: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  catalogBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: 14,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryMuted,
  },
  catalogBtnText: { ...Typography.labelLarge, color: Colors.primary },
  formContent: {
    padding: Spacing.lg,
  },
  fieldLabel: { ...Typography.labelLarge, color: Colors.textPrimary, marginBottom: Spacing.sm },
  chipRow: { marginBottom: Spacing.sm },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    borderWidth: 1.5,
    borderColor: Colors.border,
    marginRight: Spacing.sm,
    backgroundColor: Colors.surface,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { ...Typography.labelMedium, color: Colors.textSecondary },
  chipTextActive: { color: '#fff' },
  frequencyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  freqChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  freqChipActive: { backgroundColor: Colors.primaryMuted, borderColor: Colors.primary },
  freqChipText: { ...Typography.labelMedium, color: Colors.textSecondary },
  freqChipTextActive: { color: Colors.primary },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: (Colors as any).errorLight ?? '#FEF2F2',
    borderRadius: BorderRadius.md,
    padding: Spacing.sm,
    marginTop: Spacing.sm,
  },
  errorText: {
    ...Typography.bodySmall,
    color: Colors.error,
    flex: 1,
  },
});
