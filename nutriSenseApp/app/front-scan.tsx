import React, { useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/shared/Button';
import { Card } from '@/components/shared/Card';
import { Input } from '@/components/shared/Input';
import { useScanContext } from '@/contexts/ScanContext';
import { BorderRadius, Colors, Gradients, Spacing, Typography } from '@/constants/theme';

type UiState = 'idle' | 'captured';

export default function FrontScanScreen() {
  const insets = useSafeAreaInsets();
  const { setFrontScan } = useScanContext();
  const [uiState, setUiState] = useState<UiState>('idle');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [productName, setProductName] = useState('');

  const handleImage = (uri: string) => {
    setImageUri(uri);
    setUiState('captured');
  };

  const captureImage = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('권한 필요', '제품을 촬영하려면 카메라 접근 권한이 필요합니다.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.85,
    });
    if (!result.canceled) {
      handleImage(result.assets[0].uri);
    }
  };

  const pickImage = async () => {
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
    if (!result.canceled) {
      handleImage(result.assets[0].uri);
    }
  };

  const goNext = () => {
    if (!imageUri) return;
    const name = productName.trim() || '새 제품';
    setFrontScan({ imageUri, productName: name });
    router.push('/ocr-review' as never);
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.headerButton}>
          <Ionicons name="close" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>라벨 스캔</Text>
        <View style={styles.stepBadge}>
          <Text style={styles.stepText}>1 / 2</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={Gradients.hero} style={styles.hero}>
          <View style={styles.stepIndicator}>
            <StepDot active label="앞면" />
            <View style={styles.stepLine} />
            <StepDot active={false} label="성분 라벨" />
            <View style={styles.stepLine} />
            <StepDot active={false} label="분석 결과" />
          </View>
          <Text style={styles.heroTitle}>제품 앞면을 촬영해주세요</Text>
          <Text style={styles.heroText}>
            제품명과 브랜드를 확인합니다. 다음 단계에서 성분 라벨을 촬영합니다.
          </Text>
          <Button
            title="카메라로 촬영"
            onPress={captureImage}
            icon={<Ionicons name="camera-outline" size={18} color={Colors.textInverse} />}
          />
          <TouchableOpacity style={styles.secondaryAction} onPress={() => void pickImage()}>
            <Ionicons name="images-outline" size={16} color={Colors.textInverse} />
            <Text style={styles.secondaryActionText}>사진첩에서 선택</Text>
          </TouchableOpacity>
        </LinearGradient>

        <View style={styles.content}>
          {imageUri ? (
            <Card style={styles.imageCard} variant="soft">
              <Image source={{ uri: imageUri }} style={styles.previewImage} />
              <TouchableOpacity style={styles.retakeRow} onPress={() => void captureImage()}>
                <Ionicons name="refresh-outline" size={14} color={Colors.primary} />
                <Text style={styles.retakeText}>다시 촬영</Text>
              </TouchableOpacity>
            </Card>
          ) : null}

          {uiState === 'captured' ? (
            <>
              <Input
                label="제품명"
                value={productName}
                onChangeText={setProductName}
                placeholder="예: 종근당 비타민C 1000"
                leftIcon="medical-outline"
              />

              <Button
                title="다음 — 성분 라벨 스캔"
                onPress={goNext}
                icon={
                  <Ionicons name="arrow-forward-outline" size={18} color={Colors.textInverse} />
                }
                style={{ marginTop: Spacing.sm }}
              />

              <View style={styles.nextHint}>
                <Ionicons name="information-circle-outline" size={14} color={Colors.textTertiary} />
                <Text style={styles.nextHintText}>
                  다음 단계에서 성분 표시 라벨을 촬영합니다. OCR이 성분을 자동으로 추출합니다.
                </Text>
              </View>
            </>
          ) : null}

          {uiState === 'idle' ? (
            <Card style={styles.guideCard} variant="soft">
              <Text style={styles.guideTitle}>이렇게 촬영하세요</Text>
              <View style={styles.guideRow}>
                <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
                <Text style={styles.guideText}>제품 앞면 전체가 화면에 들어오도록</Text>
              </View>
              <View style={styles.guideRow}>
                <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
                <Text style={styles.guideText}>브랜드명과 제품명이 선명하게 보이도록</Text>
              </View>
              <View style={styles.guideRow}>
                <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} />
                <Text style={styles.guideText}>밝은 조명, 흔들림 없이</Text>
              </View>
            </Card>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

function StepDot({ active, label }: { active: boolean; label: string }) {
  return (
    <View style={stepStyles.wrapper}>
      <View style={[stepStyles.dot, active && stepStyles.dotActive]}>
        {active ? (
          <Ionicons name="camera" size={12} color={Colors.textInverse} />
        ) : (
          <View style={stepStyles.dotInner} />
        )}
      </View>
      <Text style={[stepStyles.label, active && stepStyles.labelActive]}>{label}</Text>
    </View>
  );
}

const stepStyles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotActive: {
    backgroundColor: Colors.accent,
  },
  dotInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  label: {
    ...Typography.labelSmall,
    color: 'rgba(255,255,255,0.5)',
  },
  labelActive: {
    color: Colors.textInverse,
  },
});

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
  stepBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primaryMuted,
  },
  stepText: {
    ...Typography.labelSmall,
    color: Colors.primary,
  },
  hero: {
    paddingHorizontal: Spacing.screen,
    paddingVertical: Spacing.xl,
    gap: Spacing.md,
  },
  stepIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  stepLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginHorizontal: Spacing.xs,
  },
  heroTitle: {
    ...Typography.titleL,
    color: Colors.textInverse,
  },
  heroText: {
    ...Typography.body,
    color: Colors.textSoftInverse,
  },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  secondaryActionText: {
    ...Typography.labelSmall,
    color: Colors.textInverse,
  },
  content: {
    paddingHorizontal: Spacing.screen,
    paddingTop: Spacing.section,
    gap: Spacing.section,
  },
  imageCard: {
    padding: Spacing.sm,
    gap: Spacing.sm,
  },
  previewImage: {
    width: '100%',
    height: 240,
    borderRadius: 12,
    backgroundColor: Colors.surfaceMuted,
  },
  retakeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.xs,
  },
  retakeText: {
    ...Typography.labelSmall,
    color: Colors.primary,
  },
  guideCard: {
    padding: Spacing.card,
    gap: Spacing.md,
  },
  guideTitle: {
    ...Typography.headingSmall,
    color: Colors.textPrimary,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  guideText: {
    ...Typography.body,
    color: Colors.textSecondary,
    flex: 1,
  },
  nextHint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm,
  },
  nextHintText: {
    ...Typography.bodySmall,
    color: Colors.textTertiary,
    flex: 1,
    lineHeight: 18,
  },
});
