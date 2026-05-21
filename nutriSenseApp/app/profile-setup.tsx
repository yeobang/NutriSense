import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Button } from '@/components/shared/Button';
import { Input } from '@/components/shared/Input';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  activityToFrequency,
  isValidIsoDate,
  parseLines,
  parsePositiveNumber,
} from '@/lib/profile-utils';
import { requestHealthKitScopes } from '@/lib/healthkit';

const { width } = Dimensions.get('window');

const GOAL_ICONS: Record<string, any> = {
  energy: 'flash-outline',
  immunity: 'shield-outline',
  sleep: 'moon-outline',
  fitness: 'fitness-outline',
  stress: 'leaf-outline',
  cognitive: 'bulb-outline',
  weight: 'body-outline',
  heart: 'heart-outline',
};

const ACTIVITY_IDS = ['sedentary', 'light', 'moderate', 'active'] as const;

const SPORT_IDS = ['running', 'cycling', 'strength', 'swimming', 'yoga', 'team', 'other'] as const;
type SportType = typeof SPORT_IDS[number];

const INTENSITY_IDS = ['light', 'moderate', 'hard', 'competitive'] as const;
type IntensityType = typeof INTENSITY_IDS[number];

const INTENSITY_LABELS: Record<IntensityType, { label: string; desc: string }> = {
  light:       { label: '가볍게',  desc: '워밍업, 산책, 스트레칭 위주' },
  moderate:    { label: '적당히',  desc: '주 3–4회 유산소·근력' },
  hard:        { label: '강하게',  desc: 'HIIT, 인터벌, 주 5회 이상' },
  competitive: { label: '선수급', desc: '대회 준비, 고강도 반복 훈련' },
};

const SPORT_ICONS: Record<string, string> = {
  running: 'walk-outline',
  cycling: 'bicycle-outline',
  strength: 'barbell-outline',
  swimming: 'water-outline',
  yoga: 'leaf-outline',
  team: 'people-outline',
  other: 'ellipsis-horizontal-outline',
};

type Gender = 'male' | 'female' | 'other' | 'prefer_not_to_say';
const GENDER_IDS: Gender[] = ['male', 'female', 'other', 'prefer_not_to_say'];

type PregnancyStatus = 'not_applicable' | 'pregnant' | 'breastfeeding' | 'prefer_not_to_say';
const PREGNANCY_IDS: PregnancyStatus[] = ['not_applicable', 'pregnant', 'breastfeeding', 'prefer_not_to_say'];

type ReferenceSource = 'kdca' | 'nih' | 'cns' | 'mhlw';
const REFERENCE_SOURCES: { id: ReferenceSource; label: string; sub: string }[] = [
  { id: 'kdca', label: '한국 (KDCA)', sub: '한국영양학회 · 보건복지부 KDRI 2020' },
  { id: 'nih',  label: '미국 (NIH)',  sub: 'NIH Office of Dietary Supplements · IOM DRI' },
  { id: 'cns',  label: '중국 (CNS)',  sub: '중국영양학회 DRIs 2023' },
  { id: 'mhlw', label: '일본 (MHLW)', sub: '후생노동성 식사섭취기준 2025' },
];

export default function ProfileSetupScreen() {
  const { t } = useLanguage();
  const { session } = useAuth();
  const STEPS = [t.profileSetup.stepBasic, t.profileSetup.stepGoals, t.profileSetup.stepLifestyle, t.profileSetup.stepHealth];
  const GOAL_IDS = ['energy', 'immunity', 'sleep', 'fitness', 'stress', 'cognitive', 'weight', 'heart'];

  const [step, setStep] = useState(0);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [gender, setGender] = useState<Gender | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [activity, setActivity] = useState<string | null>(null);
  const [sportType, setSportType] = useState<SportType | null>(null);
  const [intensity, setIntensity] = useState<IntensityType | null>(null);
  const [healthKitConnected, setHealthKitConnected] = useState(false);
  const [pregnancyStatus, setPregnancyStatus] = useState<PregnancyStatus>('not_applicable');
  const [referenceSource, setReferenceSource] = useState<ReferenceSource>('kdca');
  const [conditionsText, setConditionsText] = useState('');
  const [medicationsText, setMedicationsText] = useState('');
  const [allergiesText, setAllergiesText] = useState('');
  const [nextEventDate, setNextEventDate] = useState('');
  const [eventLabel, setEventLabel] = useState('');
  const [saving, setSaving] = useState(false);

  const toggleGoal = (id: string) => {
    setGoals(prev =>
      prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id]
    );
  };

  const handleNext = async () => {
    if (step < STEPS.length - 1) {
      setStep(s => s + 1);
      return;
    }
    // Final step — save to Supabase
    if (!session?.user?.id) {
      router.replace('/(tabs)');
      return;
    }
    const trimmedDateOfBirth = dateOfBirth.trim();
    if (trimmedDateOfBirth && !isValidIsoDate(trimmedDateOfBirth)) {
      Alert.alert(
        t.profileSetup.dateOfBirthInvalidTitle,
        t.profileSetup.dateOfBirthInvalidMessage
      );
      return;
    }
    const trimmedEventDate = nextEventDate.trim();
    if (trimmedEventDate && !isValidIsoDate(trimmedEventDate)) {
      Alert.alert('날짜 형식 오류', '대회 날짜는 YYYY-MM-DD 형식으로 입력해주세요.');
      return;
    }
    setSaving(true);
    try {
      // height_cm / weight_kg arrive as free-form strings. Parse defensively
      // — any non-numeric input (or out-of-range value the DB CHECK would
      // reject anyway) becomes null so the row save still succeeds. Range
      // bounds match the migration: height 50-250 cm, weight 20-250 kg.
      const parsedHeight = parsePositiveNumber(height, 50, 250);
      const parsedWeight = parsePositiveNumber(weight, 20, 250);
      const updates: Record<string, unknown> = {
        date_of_birth: trimmedDateOfBirth || null,
        gender: gender ?? null,
        pregnancy_status: pregnancyStatus,
        reference_source: referenceSource,
        conditions: parseLines(conditionsText),
        medications: parseLines(medicationsText),
        allergies: parseLines(allergiesText),
        goals,
        height_cm: parsedHeight,
        weight_kg: parsedWeight,
        training_frequency_per_week: activityToFrequency(activity),
        training_type: sportType ?? null,
        training_intensity_preference: intensity ?? null,
        next_event_date: trimmedEventDate || null,
        event_label: eventLabel.trim() || null,
      };
      // supabase-js types aren't generated for this project's schema, so cast.
      await (supabase.from('profiles') as any).update(updates).eq('id', session.user.id);
    } catch {
      Alert.alert('저장 실패', '프로필 저장 중 오류가 발생했습니다. 나중에 설정에서 다시 시도하세요.');
    } finally {
      setSaving(false);
      router.replace('/(tabs)');
    }
  };

  const handleBack = () => {
    if (step > 0) setStep(s => s - 1);
    else router.back();
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <LinearGradient colors={['#1F3329', '#3F7D58']} style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.headerTitle}>{t.profileSetup.title}</Text>
          <Text style={styles.headerSubtitle}>
            {t.profileSetup.step} {step + 1} {t.profileSetup.of} {STEPS.length}
          </Text>
        </View>
        <TouchableOpacity onPress={() => router.replace('/(tabs)')} style={styles.skipBtn}>
          <Text style={styles.skipText}>{t.profileSetup.skip}</Text>
        </TouchableOpacity>
      </LinearGradient>

      {/* Progress bar */}
      <View style={styles.progressBar}>
        <View style={[styles.progressFill, { width: `${((step + 1) / STEPS.length) * 100}%` }]} />
      </View>

      {/* Step tabs */}
      <View style={styles.stepTabs}>
        {STEPS.map((s, i) => (
          <View key={i} style={styles.stepTab}>
            <View style={[
              styles.stepDot,
              i <= step && styles.stepDotActive,
              i < step && styles.stepDotDone,
            ]}>
              {i < step
                ? <Ionicons name="checkmark" size={12} color="#fff" />
                : <Text style={[styles.stepNum, i <= step && styles.stepNumActive]}>{i + 1}</Text>
              }
            </View>
            <Text style={[styles.stepLabel, i <= step && styles.stepLabelActive]}>{s}</Text>
          </View>
        ))}
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false} contentContainerStyle={styles.contentInner}>
        {step === 0 && (
          <View>
            <Text style={styles.sectionTitle}>{t.profileSetup.basicTitle}</Text>
            <Text style={styles.sectionSubtitle}>{t.profileSetup.basicSubtitle}</Text>

            <Text style={styles.fieldLabel}>{t.profileSetup.gender}</Text>
            <View style={styles.genderRow}>
              {GENDER_IDS.map(g => (
                <TouchableOpacity
                  key={g}
                  style={[styles.genderBtn, gender === g && styles.genderBtnActive]}
                  onPress={() => setGender(g)}
                >
                  <Text style={[styles.genderText, gender === g && styles.genderTextActive]}>
                    {t.profileSetup[`${g}` as keyof typeof t.profileSetup] as string}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Input
              label={t.profileSetup.dateOfBirth}
              placeholder={t.profileSetup.dateOfBirthPlaceholder}
              value={dateOfBirth}
              onChangeText={setDateOfBirth}
              autoCapitalize="none"
              leftIcon="calendar-outline"
              hint={t.profileSetup.dateOfBirthHint}
            />
            <Input label={t.profileSetup.weight} placeholder={t.profileSetup.weightPlaceholder} value={weight} onChangeText={setWeight} keyboardType="numeric" leftIcon="barbell-outline" />
            <Input label={t.profileSetup.height} placeholder={t.profileSetup.heightPlaceholder} value={height} onChangeText={setHeight} keyboardType="numeric" leftIcon="resize-outline" />
          </View>
        )}

        {step === 1 && (
          <View>
            <Text style={styles.sectionTitle}>{t.profileSetup.goalsTitle}</Text>
            <Text style={styles.sectionSubtitle}>{t.profileSetup.goalsSubtitle}</Text>
            <View style={styles.goalsGrid}>
              {GOAL_IDS.map(id => (
                <TouchableOpacity
                  key={id}
                  style={[styles.goalCard, goals.includes(id) && styles.goalCardActive]}
                  onPress={() => toggleGoal(id)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={GOAL_ICONS[id]}
                    size={28}
                    color={goals.includes(id) ? Colors.primary : Colors.textSecondary}
                  />
                  <Text style={[styles.goalLabel, goals.includes(id) && styles.goalLabelActive]}>
                    {t.profileSetup[`goal_${id}` as keyof typeof t.profileSetup] as string}
                  </Text>
                  {goals.includes(id) && (
                    <View style={styles.goalCheck}>
                      <Ionicons name="checkmark-circle" size={18} color={Colors.primary} />
                    </View>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {step === 2 && (
          <View>
            <Text style={styles.sectionTitle}>{t.profileSetup.lifestyleTitle}</Text>
            <Text style={styles.sectionSubtitle}>{t.profileSetup.lifestyleSubtitle}</Text>
            <View style={styles.activityList}>
              {ACTIVITY_IDS.map(id => (
                <TouchableOpacity
                  key={id}
                  style={[styles.activityCard, activity === id && styles.activityCardActive]}
                  onPress={() => setActivity(id)}
                  activeOpacity={0.8}
                >
                  <View style={styles.activityInfo}>
                    <Text style={[styles.activityLabel, activity === id && styles.activityLabelActive]}>
                      {t.profileSetup[`activity_${id}` as keyof typeof t.profileSetup] as string}
                    </Text>
                    <Text style={styles.activityDesc}>
                      {t.profileSetup[`activity_${id}_desc` as keyof typeof t.profileSetup] as string}
                    </Text>
                  </View>
                  <View style={[styles.radio, activity === id && styles.radioActive]}>
                    {activity === id && <View style={styles.radioDot} />}
                  </View>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: Spacing.xl }]}>
              {t.profileSetup.sportTypeTitle as string}
            </Text>
            <Text style={styles.fieldHint}>
              {t.profileSetup.sportTypeSubtitle as string}
            </Text>
            <View style={styles.sportGrid}>
              {SPORT_IDS.map(id => (
                <TouchableOpacity
                  key={id}
                  style={[styles.sportChip, sportType === id && styles.sportChipActive]}
                  onPress={() => setSportType(sportType === id ? null : id)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={SPORT_ICONS[id] as any}
                    size={20}
                    color={sportType === id ? Colors.primary : Colors.textSecondary}
                  />
                  <Text style={[styles.sportChipLabel, sportType === id && styles.sportChipLabelActive]}>
                    {t.profileSetup[`sport_${id}` as keyof typeof t.profileSetup] as string}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: Spacing.xl }]}>운동 강도</Text>
            <Text style={styles.fieldHint}>평소 훈련의 전반적인 강도를 선택하세요.</Text>
            <View style={styles.intensityGrid}>
              {INTENSITY_IDS.map(id => {
                const { label, desc } = INTENSITY_LABELS[id];
                return (
                  <TouchableOpacity
                    key={id}
                    style={[styles.intensityChip, intensity === id && styles.intensityChipActive]}
                    onPress={() => setIntensity(intensity === id ? null : id)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.intensityChipLabel, intensity === id && styles.intensityChipLabelActive]}>
                      {label}
                    </Text>
                    <Text style={[styles.intensityChipDesc, intensity === id && styles.intensityChipDescActive]}>
                      {desc}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: Spacing.xl }]}>다음 대회 / 목표 이벤트</Text>
            <Text style={styles.fieldHint}>입력하면 대회 일정에 맞춘 주기화 코칭을 제공합니다. 선택 사항입니다.</Text>
            <Input
              label="대회 날짜"
              placeholder="YYYY-MM-DD"
              value={nextEventDate}
              onChangeText={setNextEventDate}
              autoCapitalize="none"
              leftIcon="calendar-outline"
              hint="예: 2026-10-18"
            />
            <Input
              label="이벤트 이름"
              placeholder="예: 서울 마라톤, IRONMAN 70.3"
              value={eventLabel}
              onChangeText={t => setEventLabel(t.slice(0, 100))}
              autoCapitalize="none"
              leftIcon="flag-outline"
            />
          </View>
        )}
        {step === 3 && (
          <View>
            <Text style={styles.sectionTitle}>{t.profileSetup.healthTitle}</Text>
            <Text style={styles.sectionSubtitle}>{t.profileSetup.healthSubtitle}</Text>

            {/* HealthKit connect card */}
            <View style={styles.healthKitCard}>
              <View style={styles.healthKitIcon}>
                <Ionicons name="watch-outline" size={28} color="#0369A1" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.healthKitTitle}>{t.profileSetup.healthKitTitle as string}</Text>
                <Text style={styles.healthKitDesc}>{t.profileSetup.healthKitDesc as string}</Text>
              </View>
              <TouchableOpacity
                style={[styles.healthKitBtn, healthKitConnected && styles.healthKitBtnDone]}
                onPress={async () => {
                  if (healthKitConnected) return;
                  await requestHealthKitScopes();
                  setHealthKitConnected(true);
                }}
              >
                <Text style={[styles.healthKitBtnText, healthKitConnected && styles.healthKitBtnTextDone]}>
                  {healthKitConnected
                    ? (t.profileSetup.healthKitConnected as string)
                    : (t.profileSetup.healthKitConnect as string)}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>{t.profileSetup.pregnancyStatus}</Text>
            <View style={styles.pregnancyGrid}>
              {PREGNANCY_IDS.map(id => (
                <TouchableOpacity
                  key={id}
                  style={[styles.pregnancyBtn, pregnancyStatus === id && styles.pregnancyBtnActive]}
                  onPress={() => setPregnancyStatus(id)}
                >
                  <Text style={[styles.pregnancyText, pregnancyStatus === id && styles.pregnancyTextActive]}>
                    {t.profileSetup[`pregnancy_${id}` as keyof typeof t.profileSetup] as string}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>건강 정보 기준</Text>
            <Text style={styles.fieldHint}>
              영양제 분석에 사용할 권장 섭취 기준입니다. 언제든 변경할 수 있습니다.
            </Text>
            <View style={styles.referenceGrid}>
              {REFERENCE_SOURCES.map(({ id, label, sub }) => (
                <TouchableOpacity
                  key={id}
                  style={[styles.referenceBtn, referenceSource === id && styles.referenceBtnActive]}
                  onPress={() => setReferenceSource(id)}
                >
                  <Text style={[styles.referenceLabel, referenceSource === id && styles.referenceLabelActive]}>
                    {label}
                  </Text>
                  <Text style={[styles.referenceSub, referenceSource === id && styles.referenceSubActive]}>
                    {sub}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Input
              label={t.profileSetup.conditions}
              placeholder={t.profileSetup.conditionsPlaceholder}
              value={conditionsText}
              onChangeText={setConditionsText}
              multiline
            />
            <Input
              label={t.profileSetup.medications}
              placeholder={t.profileSetup.medicationsPlaceholder}
              value={medicationsText}
              onChangeText={setMedicationsText}
              multiline
            />
            <Input
              label={t.profileSetup.allergies}
              placeholder={t.profileSetup.allergiesPlaceholder}
              value={allergiesText}
              onChangeText={setAllergiesText}
              multiline
            />

            <View style={styles.healthNote}>
              <Ionicons name="information-circle-outline" size={16} color={Colors.textSecondary} />
              <Text style={styles.healthNoteText}>{t.profileSetup.healthNote}</Text>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Footer */}
      <View style={styles.footer}>
        <Button
          title={step === STEPS.length - 1 ? t.profileSetup.completeSetup : t.profileSetup.continue}
          onPress={handleNext}
          disabled={saving}
          icon={<Ionicons name={step === STEPS.length - 1 ? 'checkmark' : 'arrow-forward'} size={18} color="#fff" />}
          iconPosition="right"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 56,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  backBtn: { padding: 8 },
  headerText: { flex: 1 },
  headerTitle: { ...Typography.headingMedium, color: '#fff' },
  headerSubtitle: { ...Typography.caption, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  skipBtn: { padding: 8 },
  skipText: { ...Typography.labelMedium, color: 'rgba(255,255,255,0.7)' },
  progressBar: {
    height: 3,
    backgroundColor: Colors.border,
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.accent,
  },
  stepTabs: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  stepTab: { alignItems: 'center', gap: 4 },
  stepDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotActive: { borderColor: Colors.primary },
  stepDotDone: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  stepNum: { ...Typography.labelSmall, color: Colors.textTertiary },
  stepNumActive: { color: Colors.primary },
  stepLabel: { ...Typography.caption, color: Colors.textTertiary },
  stepLabelActive: { color: Colors.primary },
  content: { flex: 1 },
  contentInner: { padding: Spacing.lg, paddingBottom: Spacing.xxl },
  sectionTitle: { ...Typography.headingLarge, color: Colors.textPrimary, marginBottom: Spacing.sm },
  sectionSubtitle: { ...Typography.bodyMedium, color: Colors.textSecondary, marginBottom: Spacing.xl },
  fieldLabel: { ...Typography.labelLarge, color: Colors.textPrimary, marginBottom: Spacing.sm },
  genderRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.lg },
  genderBtn: {
    flexBasis: (width - Spacing.lg * 2 - Spacing.sm) / 2,
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    alignItems: 'center',
    backgroundColor: Colors.surface,
  },
  genderBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  genderText: { ...Typography.labelMedium, color: Colors.textSecondary },
  genderTextActive: { color: Colors.primary },
  goalsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  goalCard: {
    width: (width - Spacing.lg * 2 - Spacing.sm * 3) / 4,
    aspectRatio: 0.9,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Colors.border,
    padding: Spacing.sm,
    position: 'relative',
    ...(Shadows.small as object),
  },
  goalCardActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  goalLabel: { ...Typography.caption, color: Colors.textSecondary, textAlign: 'center', marginTop: 4 },
  goalLabelActive: { color: Colors.primary },
  goalCheck: { position: 'absolute', top: 4, right: 4 },
  activityList: { gap: Spacing.sm },
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    ...(Shadows.small as object),
  },
  activityCardActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  activityInfo: { flex: 1 },
  activityLabel: { ...Typography.headingSmall, color: Colors.textPrimary },
  activityLabelActive: { color: Colors.primary },
  activityDesc: { ...Typography.bodySmall, color: Colors.textSecondary, marginTop: 2 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: Colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.primary },
  footer: {
    padding: Spacing.lg,
    paddingBottom: 34,
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  sportGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  sportChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.full,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  sportChipActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  sportChipLabel: { ...Typography.labelMedium, color: Colors.textSecondary },
  sportChipLabelActive: { color: Colors.primary },
  intensityGrid: {
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  intensityChip: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  intensityChipActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  intensityChipLabel: { ...Typography.labelLarge, color: Colors.textPrimary },
  intensityChipLabelActive: { color: Colors.primary },
  intensityChipDesc: { ...Typography.bodySmall, color: Colors.textTertiary, marginTop: 2 },
  intensityChipDescActive: { color: Colors.primary },
  healthKitCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: '#E0F2FE',
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.xl,
  },
  healthKitIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  healthKitTitle: { ...Typography.labelLarge, color: '#0C4A6E', marginBottom: 2 },
  healthKitDesc: { ...Typography.bodySmall, color: '#075985', lineHeight: 18 },
  healthKitBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: BorderRadius.full,
    backgroundColor: '#0369A1',
  },
  healthKitBtnDone: { backgroundColor: '#166534' },
  healthKitBtnText: { ...Typography.labelMedium, color: '#fff', fontSize: 13 },
  healthKitBtnTextDone: { color: '#fff' },
  pregnancyGrid: { gap: Spacing.sm, marginBottom: Spacing.lg },
  pregnancyBtn: {
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  pregnancyBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  pregnancyText: { ...Typography.bodyMedium, color: Colors.textSecondary },
  pregnancyTextActive: { color: Colors.primary },
  fieldHint: {
    ...Typography.bodySmall,
    color: Colors.textTertiary,
    marginBottom: Spacing.sm,
    marginTop: -2,
  },
  referenceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  referenceBtn: {
    flexBasis: '48%',
    flexGrow: 1,
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  referenceBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryMuted },
  referenceLabel: { ...Typography.labelLarge, color: Colors.textPrimary },
  referenceLabelActive: { color: Colors.primary },
  referenceSub: { ...Typography.bodySmall, color: Colors.textTertiary, marginTop: 2 },
  referenceSubActive: { color: Colors.primary },
  healthNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
    marginTop: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  healthNoteText: { ...Typography.caption, color: Colors.textSecondary, flex: 1 },
});
