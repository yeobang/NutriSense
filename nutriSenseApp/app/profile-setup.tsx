import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Button } from '@/components/shared/Button';
import { Input } from '@/components/shared/Input';
import { useLanguage } from '@/contexts/LanguageContext';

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

export default function ProfileSetupScreen() {
  const { t } = useLanguage();
  const STEPS = [t.profileSetup.stepBasic, t.profileSetup.stepGoals, t.profileSetup.stepLifestyle];
  const GOAL_IDS = ['energy', 'immunity', 'sleep', 'fitness', 'stress', 'cognitive', 'weight', 'heart'];

  const [step, setStep] = useState(0);
  const [age, setAge] = useState('');
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'other' | null>(null);
  const [goals, setGoals] = useState<string[]>([]);
  const [activity, setActivity] = useState<string | null>(null);

  const toggleGoal = (id: string) => {
    setGoals(prev =>
      prev.includes(id) ? prev.filter(g => g !== id) : [...prev, id]
    );
  };

  const handleNext = () => {
    if (step < STEPS.length - 1) {
      setStep(s => s + 1);
    } else {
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
      <LinearGradient colors={['#0A1E45', '#1B4080']} style={styles.header}>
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
              {(['male', 'female', 'other'] as const).map(g => (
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

            <Input label={t.profileSetup.age} placeholder={t.profileSetup.agePlaceholder} value={age} onChangeText={setAge} keyboardType="numeric" leftIcon="calendar-outline" />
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
          </View>
        )}
      </ScrollView>

      {/* Footer */}
      <View style={styles.footer}>
        <Button
          title={step === STEPS.length - 1 ? t.profileSetup.completeSetup : t.profileSetup.continue}
          onPress={handleNext}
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
  genderRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  genderBtn: {
    flex: 1,
    paddingVertical: 12,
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
});
