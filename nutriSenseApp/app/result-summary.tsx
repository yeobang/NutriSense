import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/shared/Button';
import { Card } from '@/components/shared/Card';
import { SectionHeader } from '@/components/shared/SectionHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useAuth } from '@/contexts/AuthContext';
import { useScanContext } from '@/contexts/ScanContext';
import {
  createSupplementLog,
  previewAiExplain,
  previewAnalysis,
  type AIResponseBody,
  type AnalysisClassificationItem,
  type AnalysisPreviewResponse,
} from '@/lib/backend-api';
import { createUuid } from '@/lib/ids';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/theme';

type UiState = 'loading' | 'ready' | 'saving' | 'error';

// Extra bottom padding so sticky bar never covers content
const STICKY_BAR_HEIGHT = 120;

export default function ResultSummaryScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { pendingCandidate, setPendingCandidate } = useScanContext();

  const [uiState, setUiState] = useState<UiState>('loading');
  const [preview, setPreview] = useState<AnalysisPreviewResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [aiResponse, setAiResponse] = useState<AIResponseBody | null>(null);
  const [aiState, setAiState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingCandidate || !session) {
      setUiState('error');
      setErrorMessage('스캔 결과를 불러올 수 없습니다. 다시 스캔해주세요.');
      return;
    }

    const candidates = pendingCandidate.ingredients.map((ing) => ({
      name: ing.name.trim(),
      quantity: parseQuantity(ing.quantityText),
      unit: ing.unit ?? null,
    }));

    previewAnalysis({ candidate_ingredients: candidates }, session)
      .then((result) => {
        setPreview(result);
        setUiState('ready');
      })
      .catch((err) => {
        setUiState('error');
        setErrorMessage(err instanceof Error ? err.message : '분석 중 오류가 발생했습니다.');
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async () => {
    if (!pendingCandidate || !session) return;
    setUiState('saving');
    try {
      await createSupplementLog(
        {
          idempotency_key: createUuid(),
          ocr_session_id: pendingCandidate.ocrSessionId,
          name: pendingCandidate.productName,
          notes: pendingCandidate.notes || null,
          source: 'ocr',
          nutrient_entries: pendingCandidate.ingredients.map((ing) => ({
            name: ing.name.trim(),
            quantity: parseQuantity(ing.quantityText),
            unit: ing.unit ?? 'mg',
            catalog_id: ing.catalog_id,
            match_confidence: ing.match_confidence,
            source_text: ing.original_text,
          })),
        },
        session
      );
      setPendingCandidate(null);
      router.replace('/(tabs)/supplements');
    } catch (err) {
      setUiState('error');
      setErrorMessage(err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.');
    }
  };

  const handleDiscard = () => {
    setPendingCandidate(null);
    router.replace('/(tabs)');
  };

  const handleFetchAi = async () => {
    if (!pendingCandidate || !session) return;
    setAiState('loading');
    setAiError(null);
    try {
      const result = await previewAiExplain(
        {
          product_name: pendingCandidate.productName,
          candidate_ingredients: pendingCandidate.ingredients.map((ing) => ({
            name: ing.name.trim(),
            quantity: parseQuantity(ing.quantityText),
            unit: ing.unit ?? null,
          })),
        },
        session
      );
      setAiResponse(result.response);
      setAiState('idle');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 설명을 불러오지 못했습니다.');
      setAiState('error');
    }
  };

  const candidateClassifications = preview
    ? preview.classifications.filter((c) =>
        preview.candidate_nutrient_ids.includes(c.nutrient_entry_id)
      )
    : [];

  const sortedClassifications = sortByPriority(candidateClassifications);

  const overlapItems = candidateClassifications.filter(
    (c) => c.reason_code === 'DUPLICATE_NUTRIENT' || c.reason_code === 'ABOVE_UPPER_LIMIT'
  );

  const cautionItems = candidateClassifications.filter(
    (c) => c.reason_code === 'MISSING_QUANTITY' || c.reason_code === 'UNMATCHED_CATALOG'
  );

  const isSaving = uiState === 'saving';
  const primaryLabel = buildPrimaryLabel(preview?.overall_status, isSaving);

  return (
    <View style={styles.container}>
      {/* ─── Header ─── */}
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerButton}>
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>결과 요약</Text>
        <View style={styles.headerButton} />
      </View>

      {/* ─── Loading ─── */}
      {uiState === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loadingText}>스택과 비교하는 중입니다...</Text>
        </View>
      ) : uiState === 'error' ? (
        /* ─── Error ─── */
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={40} color={Colors.warning} />
          <Text style={styles.errorTitle}>결과를 불러올 수 없습니다</Text>
          <Text style={styles.errorBody}>{errorMessage}</Text>
          <Button title="돌아가기" onPress={() => router.back()} variant="outline" />
        </View>
      ) : (
        <>
          {/* ─── Scrollable content ─── */}
          <ScrollView
            contentContainerStyle={{ paddingBottom: STICKY_BAR_HEIGHT }}
            showsVerticalScrollIndicator={false}
          >
            {/* Hero */}
            <LinearGradient
              colors={heroGradient(preview?.overall_status)}
              style={styles.hero}
            >
              <Text style={styles.heroTitle}>{pendingCandidate?.productName}</Text>
              <StatusBadge
                label={overallStatusLabel(preview?.overall_status)}
                tone={overallStatusTone(preview?.overall_status)}
                icon={overallStatusIcon(preview?.overall_status)}
              />
            </LinearGradient>

            <View style={styles.content}>
              {/* ── Decision summary ── */}
              <DecisionSummaryCard
                overallStatus={preview?.overall_status}
                hasDuplicate={candidateClassifications.some(
                  (c) => c.reason_code === 'DUPLICATE_NUTRIENT'
                )}
                hasOverLimit={candidateClassifications.some(
                  (c) => c.reason_code === 'ABOVE_UPPER_LIMIT'
                )}
                hasMissingOrUnmatched={candidateClassifications.some(
                  (c) =>
                    c.reason_code === 'MISSING_QUANTITY' ||
                    c.reason_code === 'UNMATCHED_CATALOG'
                )}
              />

              {/* ── Section 1: What is this? ── */}
              <SectionHeader
                section="01"
                title="이 제품은 무엇인가요?"
                subtitle="OCR 검토에서 확인한 성분 목록입니다."
              />
              <Card style={styles.sectionCard} variant="soft">
                {pendingCandidate!.ingredients.length === 0 ? (
                  <Text style={styles.emptyText}>추출된 성분이 없습니다.</Text>
                ) : (
                  pendingCandidate!.ingredients.map((ing) => (
                    <View key={ing.id} style={styles.ingredientRow}>
                      <Text style={styles.ingredientName}>{ing.name}</Text>
                      <Text style={styles.ingredientValue}>
                        {ing.quantityText ? `${ing.quantityText} ${ing.unit ?? ''}`.trim() : '수량 없음'}
                      </Text>
                    </View>
                  ))
                )}
              </Card>

              {/* ── Section 2: What matters? ── */}
              <SectionHeader
                section="02"
                title="주요 성분"
                subtitle="각 성분을 현재 기준치와 비교한 결과입니다. 조정이 필요한 항목이 위에 표시됩니다."
              />
              {sortedClassifications.length === 0 ? (
                <Card style={styles.sectionCard} variant="soft">
                  <Text style={styles.emptyText}>분류할 수 있는 성분이 없습니다.</Text>
                </Card>
              ) : (
                sortedClassifications.map((item) => (
                  <ClassificationRow key={item.nutrient_entry_id} item={item} />
                ))
              )}

              {/* ── Section 3: Does it overlap? ── */}
              <SectionHeader
                section="03"
                title="현재 스택과 겹치나요?"
                subtitle="기존에 복용 중인 영양소와의 중복 여부입니다."
              />
              <OverlapCard items={overlapItems} />

              {/* ── Section 4: Should I be cautious? ── */}
              <SectionHeader
                section="04"
                title="주의할 점"
                subtitle="이 제품에서 확인이 필요한 항목입니다."
              />
              <CautionCard
                interactionWarnings={preview?.interaction_warnings ?? []}
                cautionItems={cautionItems}
              />

              {/* ── Section 5: What next? ── */}
              <SectionHeader
                section="05"
                title="다음 단계"
                subtitle="분석 결과를 바탕으로 한 제안입니다."
              />
              <NextStepsCard
                overallStatus={preview?.overall_status}
                candidateClassifications={candidateClassifications}
              />

              {/* ── Section 6: AI 어시스턴트 ── */}
              <SectionHeader
                section="06"
                title="AI 어시스턴트 설명"
                subtitle="규칙 기반 분석을 보완하는 부드러운 자연어 안내입니다."
              />
              <AiAssistantCard
                state={aiState}
                response={aiResponse}
                errorMessage={aiError}
                onFetch={handleFetchAi}
              />
            </View>
          </ScrollView>

          {/* ─── Sticky action bar ─── */}
          <View style={[styles.stickyBar, { paddingBottom: insets.bottom + 12 }]}>
            <Button
              title={primaryLabel}
              onPress={() => void handleSave()}
              disabled={isSaving}
            />
            <Button
              title="저장하지 않기"
              onPress={handleDiscard}
              variant="outline"
              disabled={isSaving}
            />
          </View>
        </>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────

function DecisionSummaryCard({
  overallStatus,
  hasDuplicate,
  hasOverLimit,
  hasMissingOrUnmatched,
}: {
  overallStatus: string | undefined;
  hasDuplicate: boolean;
  hasOverLimit: boolean;
  hasMissingOrUnmatched: boolean;
}) {
  const summary = buildDecisionSummary(overallStatus, hasDuplicate, hasOverLimit, hasMissingOrUnmatched);
  const isPositive = overallStatus === 'on_track';

  return (
    <Card
      style={[styles.summaryCard, isPositive ? styles.summaryCardPositive : styles.summaryCardCaution]}
      variant="floating"
    >
      <Ionicons
        name={isPositive ? 'checkmark-circle-outline' : 'information-circle-outline'}
        size={20}
        color={isPositive ? Colors.keep : Colors.warning}
      />
      <Text style={styles.summaryText}>{summary}</Text>
    </Card>
  );
}

function ClassificationRow({ item }: { item: AnalysisClassificationItem }) {
  return (
    <Card style={styles.classCard} variant="soft">
      <View style={styles.classRow}>
        <View style={styles.classLeft}>
          <Text style={styles.className}>{item.name}</Text>
          {item.quantity != null ? (
            <Text style={styles.classDetail}>
              {item.quantity} {item.unit}
            </Text>
          ) : null}
          <Text style={styles.classReason}>{reasonLabel(item.reason_code)}</Text>
        </View>
        <StatusBadge
          label={classificationLabel(item.classification)}
          tone={classificationTone(item.classification)}
          size="sm"
        />
      </View>
    </Card>
  );
}

function OverlapCard({ items }: { items: AnalysisClassificationItem[] }) {
  const duplicates = items.filter((c) => c.reason_code === 'DUPLICATE_NUTRIENT');
  const overLimit = items.filter((c) => c.reason_code === 'ABOVE_UPPER_LIMIT');

  if (duplicates.length === 0 && overLimit.length === 0) {
    return (
      <Card style={styles.sectionCard} variant="soft">
        <View style={styles.confirmRow}>
          <Ionicons name="checkmark-circle" size={20} color={Colors.keep} />
          <Text style={styles.confirmText}>현재 스택과 겹치는 성분이 없습니다.</Text>
        </View>
      </Card>
    );
  }

  return (
    <Card style={styles.sectionCard} variant="soft">
      {duplicates.length > 0 ? (
        <View style={styles.alertRow}>
          <Ionicons name="copy-outline" size={18} color={Colors.warning} />
          <Text style={styles.alertText}>
            <Text style={styles.alertBold}>{duplicates.length}개 성분</Text>이 현재 스택에 이미 포함돼 있습니다.{' '}
            {duplicates.map((d) => d.name).join(', ')}
          </Text>
        </View>
      ) : null}
      {overLimit.length > 0 ? (
        <View style={styles.alertRow}>
          <Ionicons name="alert-circle-outline" size={18} color={Colors.error} />
          <Text style={styles.alertText}>
            <Text style={styles.alertBold}>{overLimit.length}개 성분</Text>이 권장 상한치를 초과합니다.{' '}
            {overLimit.map((d) => d.name).join(', ')}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

function CautionCard({
  interactionWarnings,
  cautionItems,
}: {
  interactionWarnings: AnalysisPreviewResponse['interaction_warnings'];
  cautionItems: AnalysisClassificationItem[];
}) {
  const hasContent = interactionWarnings.length > 0 || cautionItems.length > 0;

  if (!hasContent) {
    return (
      <Card style={styles.sectionCard} variant="soft">
        <View style={styles.confirmRow}>
          <Ionicons name="shield-checkmark-outline" size={20} color={Colors.keep} />
          <Text style={styles.confirmText}>이 제품에서 추가 주의 항목이 발견되지 않았습니다.</Text>
        </View>
      </Card>
    );
  }

  return (
    <Card style={styles.sectionCard} variant="soft">
      {interactionWarnings.map((w, i) => (
        <View key={i} style={styles.alertRow}>
          <Ionicons
            name={w.severity === 'high' ? 'warning' : 'information-circle-outline'}
            size={18}
            color={w.severity === 'high' ? Colors.error : Colors.warning}
          />
          <Text style={styles.alertText}>
            <Text style={styles.alertBold}>
              {w.nutrient_a}{w.nutrient_b ? ` + ${w.nutrient_b}` : ''}
            </Text>{' '}
            상호작용이 있을 수 있습니다.
          </Text>
        </View>
      ))}
      {cautionItems.map((item) => (
        <View key={item.nutrient_entry_id} style={styles.alertRow}>
          <Ionicons name="help-circle-outline" size={18} color={Colors.textTertiary} />
          <Text style={styles.alertText}>
            <Text style={styles.alertBold}>{item.name}</Text>: {reasonLabel(item.reason_code)}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function NextStepsCard({
  overallStatus,
  candidateClassifications,
}: {
  overallStatus: string | undefined;
  candidateClassifications: AnalysisClassificationItem[];
}) {
  const hasDuplicate = candidateClassifications.some((c) => c.reason_code === 'DUPLICATE_NUTRIENT');
  const hasOverLimit = candidateClassifications.some((c) => c.reason_code === 'ABOVE_UPPER_LIMIT');
  const hasMissing = candidateClassifications.some((c) => c.reason_code === 'MISSING_QUANTITY');

  let headline: string;
  const steps: string[] = [];

  if (hasOverLimit) {
    headline = '상한치를 초과하는 성분이 있어 전문가 확인을 권장합니다.';
    steps.push('상한 초과 성분은 다른 제품과 동시 복용 전 반드시 확인하세요.');
  } else if (hasDuplicate) {
    headline = '중복 성분이 있어 기존 스택을 먼저 확인하세요.';
    steps.push('기존 제품 중 같은 성분이 포함된 항목과 함께 복용할지 검토하세요.');
  } else {
    headline = '이 제품은 현재 스택에 추가해도 무리가 없습니다.';
  }

  if (hasMissing) {
    steps.push('수량이 확인되지 않은 성분은 라벨 원문을 다시 확인해 보완하세요.');
  }

  return (
    <>
      <Card style={styles.nextCard} variant={overallStatus === 'on_track' ? 'floating' : 'soft'}>
        <Text style={styles.nextHeadline}>{headline}</Text>
        {steps.map((step, i) => (
          <View key={i} style={styles.stepRow}>
            <Ionicons name="chevron-forward-circle-outline" size={18} color={Colors.primary} />
            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}
      </Card>
      <Card style={styles.disclaimerCard} variant="soft">
        <Text style={styles.disclaimerText}>
          이 내용은 참고용입니다. 의약품이나 의료 결정에 대해서는 전문가와 상담하세요.
        </Text>
      </Card>
    </>
  );
}

function AiAssistantCard({
  state,
  response,
  errorMessage,
  onFetch,
}: {
  state: 'idle' | 'loading' | 'error';
  response: AIResponseBody | null;
  errorMessage: string | null;
  onFetch: () => void;
}) {
  if (response) {
    return (
      <>
        <Card style={styles.sectionCard} variant="soft">
          <View style={styles.aiHeaderRow}>
            <Ionicons name="sparkles-outline" size={18} color={Colors.primary} />
            <Text style={styles.aiSectionTitle}>요약</Text>
          </View>
          <Text style={styles.aiBodyText}>{response.summary}</Text>

          {response.caution_notes.length > 0 ? (
            <>
              <View style={[styles.aiHeaderRow, styles.aiSectionGap]}>
                <Ionicons name="warning-outline" size={18} color={Colors.warning} />
                <Text style={styles.aiSectionTitle}>주의사항</Text>
              </View>
              {response.caution_notes.map((note, i) => (
                <View key={i} style={styles.aiBulletRow}>
                  <Text style={styles.aiBulletDot}>•</Text>
                  <Text style={styles.aiBulletText}>{note}</Text>
                </View>
              ))}
            </>
          ) : null}

          {response.suggested_actions.length > 0 ? (
            <>
              <View style={[styles.aiHeaderRow, styles.aiSectionGap]}>
                <Ionicons name="bulb-outline" size={18} color={Colors.success} />
                <Text style={styles.aiSectionTitle}>권장 행동</Text>
              </View>
              {response.suggested_actions.map((step, i) => (
                <View key={i} style={styles.aiBulletRow}>
                  <Text style={styles.aiBulletDot}>•</Text>
                  <Text style={styles.aiBulletText}>{step}</Text>
                </View>
              ))}
            </>
          ) : null}

          <Text style={styles.aiModelNote}>모델: {response.model_version}</Text>
        </Card>
        <Card style={styles.disclaimerCard} variant="soft">
          <Text style={styles.disclaimerText}>{response.disclaimer}</Text>
        </Card>
      </>
    );
  }

  if (state === 'loading') {
    return (
      <Card style={styles.sectionCard} variant="soft">
        <View style={styles.aiLoadingRow}>
          <ActivityIndicator size="small" color={Colors.primary} />
          <Text style={styles.aiLoadingText}>AI 어시스턴트가 분석 결과를 정리 중입니다…</Text>
        </View>
      </Card>
    );
  }

  if (state === 'error') {
    return (
      <Card style={styles.sectionCard} variant="soft">
        <Text style={styles.aiErrorText}>{errorMessage}</Text>
        <TouchableOpacity onPress={onFetch} style={styles.aiRetryBtn}>
          <Ionicons name="refresh-outline" size={16} color={Colors.primary} />
          <Text style={styles.aiRetryText}>다시 시도</Text>
        </TouchableOpacity>
      </Card>
    );
  }

  return (
    <Card style={styles.sectionCard} variant="soft">
      <Text style={styles.aiPromptText}>
        AI에게 이 결과에 대한 부드러운 설명을 요청하세요. 분석 엔진의 판단을 보완하는 안내를 받아볼 수 있습니다.
      </Text>
      <TouchableOpacity onPress={onFetch} style={styles.aiCtaBtn}>
        <Ionicons name="sparkles-outline" size={18} color={Colors.textInverse} />
        <Text style={styles.aiCtaText}>AI 설명 보기</Text>
      </TouchableOpacity>
    </Card>
  );
}

// ─────────────────────────────────────────────
// Pure helpers
// ─────────────────────────────────────────────

function buildDecisionSummary(
  overallStatus: string | undefined,
  hasDuplicate: boolean,
  hasOverLimit: boolean,
  hasMissingOrUnmatched: boolean
): string {
  // incomplete — can't fully classify
  if (overallStatus === 'incomplete' || hasMissingOrUnmatched) {
    return '일부 성분을 분류하지 못했습니다. 수량 정보가 없거나 표준 성분과 매칭되지 않은 항목이 있습니다. 라벨 원문을 직접 확인하고 추가 여부를 판단하세요.';
  }

  // both duplicate and over limit
  if (hasDuplicate && hasOverLimit) {
    return '중복과 상한치 초과 성분이 모두 발견됐습니다. 기존 스택과 함께 복용할 경우 총 섭취량이 크게 늘어날 수 있습니다. 추가 전 전문가 상담을 권장합니다.';
  }

  // over limit only
  if (hasOverLimit) {
    return '일부 성분이 권장 상한치를 초과합니다. 단독으로도 기준을 넘기 때문에 주의가 필요합니다. 추가 전 전문가와 상담하거나 다른 제품을 검토하세요.';
  }

  // duplicate only
  if (hasDuplicate) {
    return '현재 스택과 겹치는 성분이 있습니다. 중복 복용 시 해당 성분의 총 섭취량이 늘어납니다. 기존 제품과의 조합을 확인한 뒤 추가 여부를 결정하세요.';
  }

  // on_track — safe to add
  return '이 제품은 현재 스택에 잘 맞습니다. 중복되거나 상한치를 초과하는 성분이 없습니다. 지금 바로 스택에 추가해도 무리가 없습니다.';
}

function parseQuantity(value: string): number | null {
  const parsed = parseFloat(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function sortByPriority(items: AnalysisClassificationItem[]): AnalysisClassificationItem[] {
  const order: Record<string, number> = { reduce: 0, unclassified: 1, consider_adding: 2, keep: 3 };
  return [...items].sort((a, b) => (order[a.classification] ?? 2) - (order[b.classification] ?? 2));
}

function buildPrimaryLabel(overallStatus: string | undefined, isSaving: boolean): string {
  if (isSaving) return '저장 중...';
  if (overallStatus === 'attention_needed') return '확인 후 저장';
  return '저장';
}

function heroGradient(status: string | undefined): [string, string] {
  if (status === 'on_track') return [Colors.keep, Colors.accent];
  if (status === 'attention_needed') return [Colors.warning, Colors.highlight];
  return ['#0A1D45', '#1B478B'];
}

function overallStatusLabel(status: string | undefined): string {
  if (status === 'on_track') return '복용 가능';
  if (status === 'attention_needed') return '주의 필요';
  return '분류 불완전';
}

function overallStatusTone(status: string | undefined): 'keep' | 'warning' | 'info' {
  if (status === 'on_track') return 'keep';
  if (status === 'attention_needed') return 'warning';
  return 'info';
}

function overallStatusIcon(status: string | undefined) {
  if (status === 'on_track') return 'checkmark-circle-outline' as const;
  if (status === 'attention_needed') return 'alert-circle-outline' as const;
  return 'help-circle-outline' as const;
}

function classificationLabel(classification: string): string {
  switch (classification) {
    case 'reduce': return '줄이기 권장';
    case 'keep': return '적정 범위';
    case 'consider_adding': return '추가 고려';
    default: return '미분류';
  }
}

function classificationTone(classification: string): 'reduce' | 'keep' | 'info' | 'warning' {
  switch (classification) {
    case 'reduce': return 'reduce';
    case 'keep': return 'keep';
    case 'consider_adding': return 'info';
    default: return 'warning';
  }
}

function reasonLabel(reasonCode: AnalysisClassificationItem['reason_code']): string {
  switch (reasonCode) {
    case 'DUPLICATE_NUTRIENT': return '현재 스택과 중복됩니다';
    case 'ABOVE_UPPER_LIMIT': return '권장 상한치를 초과합니다';
    case 'BELOW_REFERENCE_INTAKE': return '권장 섭취량보다 낮습니다';
    case 'MISSING_QUANTITY': return '수량 정보가 없어 확인이 필요합니다';
    case 'UNMATCHED_CATALOG': return '표준 성분으로 매칭되지 않았습니다';
    case 'WITHIN_RANGE': return '권장 범위 안에 있습니다';
  }
}

// ─────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.screen,
    paddingBottom: Spacing.md,
    backgroundColor: Colors.background,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...Typography.headingMedium,
    color: Colors.textPrimary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.screen,
    gap: Spacing.md,
  },
  loadingText: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginTop: Spacing.md,
  },
  errorTitle: {
    ...Typography.headingLarge,
    color: Colors.textPrimary,
    textAlign: 'center',
    marginTop: Spacing.md,
  },
  errorBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  hero: {
    paddingHorizontal: Spacing.screen,
    paddingVertical: Spacing.xl,
    gap: Spacing.md,
  },
  heroTitle: {
    ...Typography.titleL,
    color: Colors.textInverse,
  },
  content: {
    paddingHorizontal: Spacing.screen,
    paddingTop: Spacing.section,
    gap: Spacing.section,
  },
  sectionCard: {
    padding: Spacing.card,
    gap: Spacing.md,
  },
  emptyText: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  // Decision summary card
  summaryCard: {
    padding: Spacing.card,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  summaryCardPositive: {
    borderLeftWidth: 3,
    borderLeftColor: Colors.keep,
  },
  summaryCardCaution: {
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
  },
  summaryText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
    lineHeight: 24,
  },
  // Section 1 — ingredient list
  ingredientRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.divider,
  },
  ingredientName: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
    flex: 1,
  },
  ingredientValue: {
    ...Typography.bodySmall,
    color: Colors.textSecondary,
    marginLeft: Spacing.sm,
  },
  // Section 2 — classification rows
  classCard: {
    padding: Spacing.card,
  },
  classRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  classLeft: {
    flex: 1,
    gap: 2,
  },
  className: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  classDetail: {
    ...Typography.bodySmall,
    color: Colors.textSecondary,
  },
  classReason: {
    ...Typography.bodySmall,
    color: Colors.textTertiary,
    marginTop: 2,
  },
  // Shared alert/confirm rows
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  confirmText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  alertText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
    lineHeight: 22,
  },
  alertBold: {
    fontWeight: '600',
  },
  // Section 5 — next steps
  nextCard: {
    padding: Spacing.card,
    gap: Spacing.md,
  },
  nextHeadline: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  stepText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
  },
  disclaimerCard: {
    padding: Spacing.card,
  },
  disclaimerText: {
    ...Typography.bodySmall,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  aiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  aiSectionGap: { marginTop: Spacing.md },
  aiSectionTitle: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
  },
  aiBodyText: {
    ...Typography.body,
    color: Colors.textPrimary,
    lineHeight: 22,
    marginTop: Spacing.xs,
  },
  aiBulletRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 4,
  },
  aiBulletDot: {
    ...Typography.body,
    color: Colors.primary,
  },
  aiBulletText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
    lineHeight: 22,
  },
  aiModelNote: {
    ...Typography.caption,
    color: Colors.textTertiary,
    marginTop: Spacing.md,
  },
  aiLoadingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  aiLoadingText: { ...Typography.body, color: Colors.textSecondary },
  aiErrorText: { ...Typography.body, color: Colors.error },
  aiRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: Spacing.sm,
  },
  aiRetryText: { ...Typography.labelMedium, color: Colors.primary },
  aiPromptText: {
    ...Typography.body,
    color: Colors.textSecondary,
    lineHeight: 22,
    marginBottom: Spacing.sm,
  },
  aiCtaBtn: {
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: BorderRadius.md,
  },
  aiCtaText: { ...Typography.labelLarge, color: Colors.textInverse },
  // Sticky action bar
  stickyBar: {
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.screen,
    paddingTop: Spacing.md,
    gap: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
  },
});
