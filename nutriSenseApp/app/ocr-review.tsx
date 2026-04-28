import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { Input } from '@/components/shared/Input';
import { Button } from '@/components/shared/Button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useScanContext, type CandidateIngredient } from '@/contexts/ScanContext';
import { supabase } from '@/lib/supabase';
import { uploadSupplementLabelImage } from '@/lib/storage';
import { normalizeOcrSession, type OCRNormalizedIngredient } from '@/lib/backend-api';
import { createUuid } from '@/lib/ids';

type UiState = 'processing' | 'ready' | 'error';

export default function OCRReviewScreen() {
  const { t } = useLanguage();
  const { user, session } = useAuth();
  const { frontScan, setPendingCandidate } = useScanContext();

  const [uiState, setUiState] = useState<UiState>('processing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [supplementName, setSupplementName] = useState(frontScan?.productName ?? '');
  const [notes, setNotes] = useState('');
  const [confidencePct, setConfidencePct] = useState<number | null>(null);
  const [needsReview, setNeedsReview] = useState(false);
  const [ingredients, setIngredients] = useState<CandidateIngredient[]>([]);
  const [ocrSessionId, setOcrSessionId] = useState<string | null>(null);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const scanLineAnim = useRef(new Animated.Value(0)).current;
  const successAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.05, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, { toValue: 1, duration: 1500, useNativeDriver: true }),
        Animated.timing(scanLineAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    ).start();
  }, [pulseAnim, scanLineAnim]);

  useEffect(() => {
    void runRealOcr();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runRealOcr = async () => {
    if (!frontScan) {
      setUiState('error');
      setErrorMessage('스캔할 이미지를 찾을 수 없습니다. 앞면부터 다시 촬영해주세요.');
      return;
    }
    if (!user || !session) {
      setUiState('error');
      setErrorMessage('로그인이 필요합니다.');
      return;
    }

    try {
      const newSessionId = createUuid();

      const { storagePath, signedUrl } = await uploadSupplementLabelImage(
        user.id,
        newSessionId,
        frontScan.imageUri
      );

      // supabase-js types aren't generated for this project's schema, so cast.
      const { error: insertError } = await (supabase.from('ocr_sessions') as any).insert({
        id: newSessionId,
        user_id: user.id,
        image_storage_path: storagePath,
        status: 'pending',
      });
      if (insertError) {
        throw new Error(`ocr_sessions insert 실패: ${insertError.message}`);
      }

      const result = await normalizeOcrSession(
        { image_url: signedUrl, ocr_session_id: newSessionId },
        session
      );

      setOcrSessionId(newSessionId);
      setConfidencePct(Math.round(result.overall_confidence * 100));
      setNeedsReview(result.needs_review);
      setIngredients(result.ingredients.map(toCandidate));
      setUiState('ready');
      Animated.spring(successAnim, {
        toValue: 1,
        tension: 60,
        friction: 8,
        useNativeDriver: true,
      }).start();
    } catch (err) {
      const message = err instanceof Error ? err.message : '이미지 처리 중 오류가 발생했습니다.';
      setUiState('error');
      setErrorMessage(message);
    }
  };

  const updateIngredient = (id: string, patch: Partial<CandidateIngredient>) => {
    setIngredients((prev) => prev.map((ing) => (ing.id === id ? { ...ing, ...patch } : ing)));
  };

  const removeIngredient = (id: string) => {
    setIngredients((prev) => prev.filter((ing) => ing.id !== id));
  };

  const addIngredient = () => {
    setIngredients((prev) => [
      ...prev,
      {
        id: createUuid(),
        original_text: '',
        name: '',
        quantity: null,
        quantityText: '',
        unit: 'mg',
        catalog_id: null,
        match_confidence: 0,
        needs_review: true,
      },
    ]);
  };

  const handleConfirm = () => {
    if (!ocrSessionId) return;
    if (!supplementName.trim()) {
      Alert.alert('제품명을 입력해주세요');
      return;
    }
    const validIngredients = ingredients.filter((ing) => ing.name.trim().length > 0);
    if (validIngredients.length === 0) {
      Alert.alert('성분을 한 개 이상 추가해주세요');
      return;
    }

    setPendingCandidate({
      productName: supplementName.trim(),
      notes: notes.trim(),
      ocrSessionId,
      ingredients: validIngredients,
    });
    router.push('/result-summary' as never);
  };

  if (uiState === 'processing') {
    return (
      <View style={styles.container}>
        <View style={styles.handleBar} />
        <View style={styles.processingContainer}>
          <Animated.View style={[styles.scanBox, { transform: [{ scale: pulseAnim }] }]}>
            <LinearGradient
              colors={['rgba(27,64,128,0.08)', 'rgba(27,64,128,0.15)']}
              style={styles.scanBoxGradient}
            >
              <Ionicons name="medical-outline" size={64} color={Colors.primary} />
              <View style={styles.scanImagePlaceholder}>
                <View style={styles.scanCornerTL} />
                <View style={styles.scanCornerTR} />
                <View style={styles.scanCornerBL} />
                <View style={styles.scanCornerBR} />
                <Animated.View
                  style={[
                    styles.scanLine,
                    {
                      transform: [
                        {
                          translateY: scanLineAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: [-80, 80],
                          }),
                        },
                      ],
                    },
                  ]}
                />
              </View>
            </LinearGradient>
          </Animated.View>
          <Text style={styles.processingTitle}>{t.ocr.analyzing}</Text>
          <Text style={styles.processingText}>{t.ocr.analyzingText}</Text>
          <View style={styles.processingSteps}>
            <ProcessingStep label={t.ocr.step1} done />
            <ProcessingStep label={t.ocr.step2} done />
            <ProcessingStep label={t.ocr.step3} active />
          </View>
        </View>
      </View>
    );
  }

  if (uiState === 'error') {
    return (
      <View style={styles.container}>
        <View style={styles.handleBar} />
        <View style={styles.processingContainer}>
          <Ionicons name="alert-circle-outline" size={64} color={Colors.error ?? Colors.primary} />
          <Text style={styles.processingTitle}>스캔 실패</Text>
          <Text style={styles.processingText}>{errorMessage}</Text>
          <View style={styles.errorButtons}>
            <Button title="다시 촬영" onPress={() => router.back()} variant="outline" />
            <Button title="다시 시도" onPress={() => { setUiState('processing'); setErrorMessage(null); void runRealOcr(); }} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.handleBar} />

      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="close" size={22} color={Colors.textSecondary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Animated.View style={[styles.successIcon, { transform: [{ scale: successAnim }] }]}>
            <Ionicons name="checkmark-circle" size={22} color={Colors.success} />
          </Animated.View>
          <Text style={styles.headerTitle}>{t.ocr.title}</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Card style={styles.confidenceCard} variant="filled">
          <View style={styles.confidenceRow}>
            <Ionicons
              name={needsReview ? 'warning-outline' : 'shield-checkmark-outline'}
              size={20}
              color={needsReview ? Colors.warning ?? Colors.primary : Colors.success}
            />
            <View style={styles.confidenceText}>
              <Text style={styles.confidenceTitle}>
                {needsReview ? '확인이 필요해요' : t.ocr.confidenceTitle}
              </Text>
              <Text style={styles.confidenceDesc}>
                {needsReview
                  ? '추출된 성분 정보를 확인하고 필요하면 수정해주세요.'
                  : t.ocr.confidenceDesc}
              </Text>
            </View>
            <Text style={styles.confidencePct}>{confidencePct ?? '--'}%</Text>
          </View>
        </Card>

        <Text style={styles.sectionTitle}>{t.ocr.supplementDetails}</Text>
        <Input
          label={t.ocr.productName}
          value={supplementName}
          onChangeText={setSupplementName}
          leftIcon="medical-outline"
        />
        <Input
          label="메모 (선택)"
          value={notes}
          onChangeText={setNotes}
          leftIcon="document-text-outline"
          placeholder="복용 시점이나 기록할 사항"
        />

        <View style={styles.nutrientsHeader}>
          <Text style={styles.sectionTitle}>{t.ocr.extractedNutrients}</Text>
          <TouchableOpacity style={styles.addNutrientBtn} onPress={addIngredient}>
            <Ionicons name="add" size={16} color={Colors.primary} />
            <Text style={styles.addNutrientText}>{t.ocr.addNutrient}</Text>
          </TouchableOpacity>
        </View>

        <Card style={styles.nutrientsCard} padding={0}>
          {ingredients.length === 0 ? (
            <View style={styles.emptyRow}>
              <Text style={styles.emptyText}>
                추출된 성분이 없습니다. 직접 추가하거나 다시 촬영해주세요.
              </Text>
            </View>
          ) : (
            ingredients.map((ing, idx) => (
              <View
                key={ing.id}
                style={[
                  styles.nutrientRow,
                  idx < ingredients.length - 1 && styles.rowBorder,
                ]}
              >
                <View style={[styles.nutrientDot, ing.needs_review && styles.nutrientDotWarn]} />
                <View style={styles.nutrientInfo}>
                  <Input
                    value={ing.name}
                    onChangeText={(v) => updateIngredient(ing.id, { name: v })}
                    placeholder="성분명"
                    autoCapitalize="none"
                  />
                  <View style={styles.qtyRow}>
                    <Input
                      value={ing.quantityText}
                      onChangeText={(v) => updateIngredient(ing.id, { quantityText: v })}
                      placeholder="수치"
                      keyboardType="numeric"
                      autoCapitalize="none"
                      style={styles.qtyInput}
                    />
                    <UnitSelector
                      value={ing.unit ?? 'mg'}
                      onChange={(u) => updateIngredient(ing.id, { unit: u })}
                    />
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.editNutrientBtn}
                  onPress={() => removeIngredient(ing.id)}
                  accessibilityLabel="성분 제거"
                >
                  <Ionicons name="trash-outline" size={16} color={Colors.textTertiary} />
                </TouchableOpacity>
              </View>
            ))
          )}
        </Card>

        <View style={styles.buttons}>
          <Button
            title={t.ocr.confirmSave}
            onPress={handleConfirm}
            icon={<Ionicons name="arrow-forward-outline" size={18} color="#fff" />}
            iconPosition="right"
          />
          <Button
            title={t.ocr.rescan}
            onPress={() => router.back()}
            variant="outline"
            icon={<Ionicons name="scan-outline" size={18} color={Colors.primary} />}
          />
        </View>
      </ScrollView>
    </View>
  );
}

function toCandidate(ing: OCRNormalizedIngredient): CandidateIngredient {
  return {
    ...ing,
    id: createUuid(),
    quantityText: ing.quantity != null ? String(ing.quantity) : '',
  };
}

function UnitSelector({
  value,
  onChange,
}: {
  value: 'mg' | 'mcg' | 'IU' | 'g';
  onChange: (u: 'mg' | 'mcg' | 'IU' | 'g') => void;
}) {
  const units: Array<'mg' | 'mcg' | 'IU' | 'g'> = ['mg', 'mcg', 'IU', 'g'];
  return (
    <View style={styles.unitSelector}>
      {units.map((u) => (
        <TouchableOpacity
          key={u}
          onPress={() => onChange(u)}
          style={[styles.unitChip, value === u && styles.unitChipActive]}
        >
          <Text style={[styles.unitChipText, value === u && styles.unitChipTextActive]}>{u}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function ProcessingStep({ label, done, active }: { label: string; done?: boolean; active?: boolean }) {
  const dotAnim = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    if (active) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(dotAnim, { toValue: 1, duration: 600, useNativeDriver: true }),
          Animated.timing(dotAnim, { toValue: 0.4, duration: 600, useNativeDriver: true }),
        ])
      ).start();
    }
  }, [active, dotAnim]);

  return (
    <View style={styles.processingStep}>
      {done ? (
        <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
      ) : active ? (
        <Animated.View style={[styles.activeDot, { opacity: dotAnim }]} />
      ) : (
        <View style={styles.pendingDot} />
      )}
      <Text style={[styles.stepLabel, done && styles.stepLabelDone, active && styles.stepLabelActive]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.surface },
  handleBar: {
    width: 40,
    height: 4,
    backgroundColor: Colors.border,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  processingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  scanBox: {
    width: 200,
    height: 200,
    borderRadius: BorderRadius.xxl,
    overflow: 'hidden',
    marginBottom: Spacing.lg,
  },
  scanBoxGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanImagePlaceholder: {
    position: 'absolute',
    width: 160,
    height: 160,
    overflow: 'hidden',
  },
  scanCornerTL: {
    position: 'absolute', top: 0, left: 0, width: 20, height: 20,
    borderTopWidth: 3, borderLeftWidth: 3, borderColor: Colors.primary,
  },
  scanCornerTR: {
    position: 'absolute', top: 0, right: 0, width: 20, height: 20,
    borderTopWidth: 3, borderRightWidth: 3, borderColor: Colors.primary,
  },
  scanCornerBL: {
    position: 'absolute', bottom: 0, left: 0, width: 20, height: 20,
    borderBottomWidth: 3, borderLeftWidth: 3, borderColor: Colors.primary,
  },
  scanCornerBR: {
    position: 'absolute', bottom: 0, right: 0, width: 20, height: 20,
    borderBottomWidth: 3, borderRightWidth: 3, borderColor: Colors.primary,
  },
  scanLine: {
    position: 'absolute',
    width: '100%',
    height: 2,
    backgroundColor: Colors.accent,
    opacity: 0.8,
  },
  processingTitle: { ...Typography.headingMedium, color: Colors.textPrimary },
  processingText: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  processingSteps: { gap: Spacing.sm, alignSelf: 'stretch', marginTop: Spacing.md },
  processingStep: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  activeDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: Colors.primary },
  pendingDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: Colors.border },
  stepLabel: { ...Typography.bodyMedium, color: Colors.textTertiary },
  stepLabelDone: { color: Colors.success },
  stepLabelActive: { color: Colors.primary, fontWeight: '600' },
  errorButtons: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  successIcon: {},
  headerTitle: { ...Typography.headingMedium, color: Colors.textPrimary },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  confidenceCard: { marginBottom: Spacing.lg },
  confidenceRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  confidenceText: { flex: 1 },
  confidenceTitle: { ...Typography.headingSmall, color: Colors.textPrimary },
  confidenceDesc: { ...Typography.bodySmall, color: Colors.textSecondary, marginTop: 2 },
  confidencePct: { fontSize: 22, fontWeight: '800', color: Colors.success },
  sectionTitle: { ...Typography.headingSmall, color: Colors.textPrimary, marginBottom: Spacing.sm },
  nutrientsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  addNutrientBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  addNutrientText: { ...Typography.labelMedium, color: Colors.primary },
  nutrientsCard: { marginBottom: Spacing.lg },
  nutrientRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: Colors.divider },
  nutrientDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
    marginTop: 8,
  },
  nutrientDotWarn: { backgroundColor: Colors.warning ?? Colors.primary },
  nutrientInfo: { flex: 1, gap: Spacing.xs },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  qtyInput: { width: 90 },
  unitSelector: { flexDirection: 'row', gap: 4 },
  unitChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background,
  },
  unitChipActive: {
    backgroundColor: Colors.primary,
  },
  unitChipText: { ...Typography.labelSmall, color: Colors.textSecondary },
  unitChipTextActive: { color: Colors.textInverse },
  editNutrientBtn: { padding: 6, marginTop: 4 },
  emptyRow: { padding: Spacing.lg, alignItems: 'center' },
  emptyText: { ...Typography.bodyMedium, color: Colors.textTertiary, textAlign: 'center' },
  buttons: { gap: Spacing.sm, marginTop: Spacing.sm },
});
