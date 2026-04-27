import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '@/constants/theme';
import { Card } from '@/components/shared/Card';
import { Input } from '@/components/shared/Input';
import { Button } from '@/components/shared/Button';
import { useLanguage } from '@/contexts/LanguageContext';

const EXTRACTED_NUTRIENTS = [
  { name: 'Vitamin D3', amount: '2000', unit: 'IU', dailyValue: 125 },
  { name: 'Calcium', amount: '220', unit: 'mg', dailyValue: 17 },
  { name: 'Phosphorus', amount: '170', unit: 'mg', dailyValue: 14 },
];

export default function OCRReviewScreen() {
  const { t } = useLanguage();
  const [isProcessing, setIsProcessing] = useState(true);
  const [supplementName, setSupplementName] = useState('Vitamin D3 + Calcium');
  const [brand, setBrand] = useState('Nature Made');
  const [servingSize, setServingSize] = useState('2 softgels');
  const [nutrients, setNutrients] = useState(EXTRACTED_NUTRIENTS);

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const scanLineAnim = useRef(new Animated.Value(0)).current;
  const successAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Pulse animation
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.05, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    ).start();

    // Scan line
    Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, { toValue: 1, duration: 1500, useNativeDriver: true }),
        Animated.timing(scanLineAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    ).start();

    // Simulate processing
    setTimeout(() => {
      setIsProcessing(false);
      Animated.spring(successAnim, { toValue: 1, tension: 60, friction: 8, useNativeDriver: true }).start();
    }, 2000);
  }, []);

  if (isProcessing) {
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
              {/* Simulated scan image placeholder */}
              <View style={styles.scanImagePlaceholder}>
                <View style={styles.scanCornerTL} />
                <View style={styles.scanCornerTR} />
                <View style={styles.scanCornerBL} />
                <View style={styles.scanCornerBR} />
                <Animated.View style={[styles.scanLine, {
                  transform: [{
                    translateY: scanLineAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-80, 80],
                    })
                  }]
                }]} />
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

  return (
    <View style={styles.container}>
      <View style={styles.handleBar} />

      {/* Header */}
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

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Confidence indicator */}
        <Card style={styles.confidenceCard} variant="filled">
          <View style={styles.confidenceRow}>
            <Ionicons name="shield-checkmark-outline" size={20} color={Colors.success} />
            <View style={styles.confidenceText}>
              <Text style={styles.confidenceTitle}>{t.ocr.confidenceTitle}</Text>
              <Text style={styles.confidenceDesc}>{t.ocr.confidenceDesc}</Text>
            </View>
            <Text style={styles.confidencePct}>95%</Text>
          </View>
        </Card>

        {/* Basic info */}
        <Text style={styles.sectionTitle}>{t.ocr.supplementDetails}</Text>
        <Input label={t.ocr.productName} value={supplementName} onChangeText={setSupplementName} leftIcon="medical-outline" />
        <Input label={t.ocr.brand} value={brand} onChangeText={setBrand} leftIcon="business-outline" />
        <Input label={t.ocr.servingSize} value={servingSize} onChangeText={setServingSize} leftIcon="flask-outline" />

        {/* Extracted nutrients */}
        <View style={styles.nutrientsHeader}>
          <Text style={styles.sectionTitle}>{t.ocr.extractedNutrients}</Text>
          <TouchableOpacity style={styles.addNutrientBtn}>
            <Ionicons name="add" size={16} color={Colors.primary} />
            <Text style={styles.addNutrientText}>{t.ocr.addNutrient}</Text>
          </TouchableOpacity>
        </View>

        <Card style={styles.nutrientsCard} padding={0}>
          {nutrients.map((n, idx) => (
            <View key={idx} style={[styles.nutrientRow, idx < nutrients.length - 1 && styles.rowBorder]}>
              <View style={styles.nutrientDot} />
              <View style={styles.nutrientInfo}>
                <Text style={styles.nutrientName}>{n.name}</Text>
                <Text style={styles.nutrientAmount}>{n.amount} {n.unit}</Text>
              </View>
              <View style={styles.nutrientDV}>
                <Text style={styles.dvText}>{n.dailyValue}% {t.ocr.dailyValue}</Text>
              </View>
              <TouchableOpacity style={styles.editNutrientBtn}>
                <Ionicons name="pencil-outline" size={14} color={Colors.textTertiary} />
              </TouchableOpacity>
            </View>
          ))}
        </Card>

        <View style={styles.buttons}>
          <Button
            title={t.ocr.confirmSave}
            onPress={() => router.replace('/(tabs)/supplements')}
            icon={<Ionicons name="checkmark" size={18} color="#fff" />}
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
  }, [active]);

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
    alignItems: 'center',
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: Colors.divider },
  nutrientDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.primary,
  },
  nutrientInfo: { flex: 1 },
  nutrientName: { ...Typography.labelLarge, color: Colors.textPrimary },
  nutrientAmount: { ...Typography.bodySmall, color: Colors.textSecondary, marginTop: 2 },
  nutrientDV: {
    backgroundColor: Colors.primaryMuted,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
  },
  dvText: { ...Typography.labelSmall, color: Colors.primary },
  editNutrientBtn: { padding: 4 },
  buttons: { gap: Spacing.sm, marginTop: Spacing.sm },
});
