import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Alert,
  Image,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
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

type UiState = 'capture' | 'processing' | 'ready' | 'error';

export default function OCRReviewScreen() {
  const { t, language } = useLanguage();
  const { user, session } = useAuth();
  const { frontScan, setPendingCandidate } = useScanContext();

  // Step 2 of the scan flow — the user must capture a SECOND photo here:
  // the ingredient panel (영양성분표). frontScan.imageUri is the product
  // FRONT photo and must not be used for OCR.
  const [uiState, setUiState] = useState<UiState>('capture');
  const [panelImageUri, setPanelImageUri] = useState<string | null>(null);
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

  // No auto-run on mount — user must explicitly capture the ingredient panel first.

  const captureIngredientPanel = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('권한 필요', '성분표를 촬영하려면 카메라 접근 권한이 필요합니다.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      void runOcrWith(result.assets[0].uri);
    }
  };

  const pickIngredientPanel = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('권한 필요', '사진첩에서 사진을 고르려면 사진 접근 권한이 필요합니다.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      void runOcrWith(result.assets[0].uri);
    }
  };

  const runOcrWith = async (panelUri: string) => {
    if (!user || !session) {
      setUiState('error');
      setErrorMessage('로그인이 필요합니다.');
      return;
    }

    setPanelImageUri(panelUri);
    setUiState('processing');
    setErrorMessage(null);

    const newSessionId = createUuid();
    let stage: 'upload' | 'session' | 'ocr' = 'upload';

    try {
      // 1. Upload image to Supabase Storage
      stage = 'upload';
      const { storagePath, signedUrl } = await uploadSupplementLabelImage(
        user.id,
        newSessionId,
        panelUri
      );

      // 2. Insert ocr_sessions row
      stage = 'session';
      // supabase-js types aren't generated for this project's schema, so cast.
      const { error: insertError } = await (supabase.from('ocr_sessions') as any).insert({
        id: newSessionId,
        user_id: user.id,
        image_storage_path: storagePath,
        status: 'pending',
      });
      if (insertError) throw new Error(insertError.message);

      // 3. Call backend OCR — pass current UI language so canonical ingredient
      // names come back already localized (e.g. "비타민 C" instead of "Vitamin C").
      stage = 'ocr';
      const result = await normalizeOcrSession(
        { image_url: signedUrl, ocr_session_id: newSessionId, lang: language },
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
      const raw = err instanceof Error ? err.message : '알 수 없는 오류';
      const stageLabel =
        stage === 'upload'
          ? '이미지 업로드 실패'
          : stage === 'session'
          ? '스캔 세션 생성 실패'
          : 'OCR 분석 서버 호출 실패';
      setUiState('error');
      setErrorMessage(`${stageLabel}: ${raw}`);
    }
  };

  const retry = () => {
    setUiState('capture');
    setErrorMessage(null);
    setPanelImageUri(null);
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

  if (uiState === 'capture') {
    return (
      <View style={styles.container}>
        <View style={styles.handleBar} />

        <View style={styles.header}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="close" size={22} color={Colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>성분 라벨 스캔</Text>
          </View>
          <View style={styles.stepBadge}>
            <Text style={styles.stepBadgeText}>2 / 2</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.captureContent} showsVerticalScrollIndicator={false}>
          <LinearGradient
            colors={['#2C5840', '#5C9B75']}
            style={styles.captureHero}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Ionicons name="document-text-outline" size={28} color="#fff" />
            <Text style={styles.captureHeroTitle}>성분표를 촬영해주세요</Text>
            <Text style={styles.captureHeroText}>
              제품 뒷면이나 옆면의 영양성분표 / Supplement Facts 부분을 정면으로 촬영하면 더 정확합니다.
            </Text>
            <View style={styles.captureBtnRow}>
              <Button
                title="카메라로 촬영"
                onPress={captureIngredientPanel}
                icon={<Ionicons name="camera-outline" size={18} color={Colors.textInverse} />}
              />
              <TouchableOpacity style={styles.secondaryAction} onPress={pickIngredientPanel}>
                <Ionicons name="images-outline" size={16} color={Colors.textInverse} />
                <Text style={styles.secondaryActionText}>사진첩에서 선택</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>

          {frontScan?.imageUri ? (
            <Card style={styles.frontPreviewCard} variant="soft">
              <View style={styles.frontPreviewRow}>
                <Image source={{ uri: frontScan.imageUri }} style={styles.frontPreviewThumb} />
                <View style={styles.frontPreviewInfo}>
                  <Text style={styles.frontPreviewLabel}>1단계 완료</Text>
                  <Text style={styles.frontPreviewName}>{frontScan.productName || '제품 앞면'}</Text>
                </View>
                <Ionicons name="checkmark-circle" size={20} color={Colors.success} />
              </View>
            </Card>
          ) : null}

          <Card style={styles.guideCard} variant="soft">
            <Text style={styles.guideTitle}>이렇게 촬영하세요</Text>
            <View style={styles.guideRow}>
              <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
              <Text style={styles.guideText}>성분명과 함량 숫자가 또렷하게 보이도록</Text>
            </View>
            <View style={styles.guideRow}>
              <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
              <Text style={styles.guideText}>표 전체가 한 화면에 들어오게</Text>
            </View>
            <View style={styles.guideRow}>
              <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
              <Text style={styles.guideText}>그림자 없이 평평하게</Text>
            </View>
          </Card>
        </ScrollView>
      </View>
    );
  }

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
            <Button title="앞면부터 다시" onPress={() => router.back()} variant="outline" />
            <Button title="성분표 다시 촬영" onPress={retry} />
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
  stepBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primaryMuted,
  },
  stepBadgeText: { ...Typography.labelSmall, color: Colors.primary },
  captureContent: { paddingBottom: Spacing.xxl },
  captureHero: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xl,
    margin: Spacing.lg,
    borderRadius: BorderRadius.xl,
    gap: Spacing.sm,
  },
  captureHeroTitle: {
    ...Typography.headingMedium,
    color: Colors.textInverse,
    marginTop: Spacing.xs,
  },
  captureHeroText: {
    ...Typography.bodyMedium,
    color: Colors.textSoftInverse,
    lineHeight: 20,
  },
  captureBtnRow: { gap: Spacing.sm, marginTop: Spacing.sm },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: 6,
  },
  secondaryActionText: { ...Typography.labelSmall, color: Colors.textInverse },
  frontPreviewCard: { marginHorizontal: Spacing.lg, marginBottom: Spacing.md },
  frontPreviewRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  frontPreviewThumb: {
    width: 56,
    height: 56,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.surfaceMuted,
  },
  frontPreviewInfo: { flex: 1 },
  frontPreviewLabel: { ...Typography.labelSmall, color: Colors.success },
  frontPreviewName: { ...Typography.labelLarge, color: Colors.textPrimary, marginTop: 2 },
  guideCard: { marginHorizontal: Spacing.lg, gap: Spacing.sm },
  guideTitle: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  guideRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  guideText: { ...Typography.bodyMedium, color: Colors.textSecondary, flex: 1 },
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
