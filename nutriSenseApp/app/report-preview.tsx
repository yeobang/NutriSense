import React, { useEffect, useRef } from 'react';
import {
  Animated,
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
import { Card } from '@/components/shared/Card';
import { SectionHeader } from '@/components/shared/SectionHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { mockOverview, mockReportStory, mockWarnings } from '@/constants/mock-data';
import { Colors, Gradients, Spacing, Typography } from '@/constants/theme';
import { useLanguage } from '@/contexts/LanguageContext';

export default function ReportPreviewScreen() {
  const insets = useSafeAreaInsets();
  const { isKo } = useLanguage();
  const reveal = useRef(new Animated.Value(0)).current;
  const copy = isKo
    ? {
        preview: '상담용 미리보기',
        heroTitle: '논의와 검토를 위한 구조화된 요약입니다.',
        heroText: '이 화면은 일반 건강 앱 피드가 아니라 리포트 스냅샷처럼 읽히도록 설계되었습니다.',
        overall: '종합 평가',
        highlights: '리포트 핵심',
        highlightsSub: '전문 검토자가 몇 초 안에 훑어볼 수 있어야 합니다.',
        findings: '핵심 발견',
        findingsSub: '대화체 웰니스 문구보다 간결한 리포트 문장을 우선합니다.',
        warnings: '논의용 경고 요약',
        warningsSub: '신뢰가 필요한 리포트 화면에서는 가장 강한 주의사항이 쉽게 보이도록 해야 합니다.',
        discussion: '상담 준비 요약',
        discussionSub: '약사나 의료진과 상의할 때 가져갈 주제를 정리합니다.',
        high: '높은 우선순위',
        caution: '주의',
      }
    : {
        preview: 'Consultation-ready preview',
        heroTitle: 'Structured summary for discussion and review.',
        heroText: 'This preview is designed to read like a report snapshot, not a casual health app feed.',
        overall: 'Overall assessment',
        highlights: 'Report highlights',
        highlightsSub: 'A professional reviewer should be able to skim this in seconds.',
        findings: 'Key findings',
        findingsSub: 'Compact, report-style statements instead of conversational wellness copy.',
        warnings: 'Warnings included in discussion copy',
        warningsSub: 'High-trust report surfaces keep the strongest cautions easy to cite.',
        discussion: 'Discussion-ready summary',
        discussionSub: 'Suggested topics to bring into a pharmacist or clinician conversation.',
        high: 'High priority',
        caution: 'Caution',
      };

  useEffect(() => {
    Animated.timing(reveal, {
      toValue: 1,
      duration: 260,
      useNativeDriver: true,
    }).start();
  }, [reveal]);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <LinearGradient colors={Gradients.hero} style={[styles.hero, { paddingTop: insets.top + 14 }]}>
          <View style={styles.topRow}>
            <TouchableOpacity onPress={() => router.back()} style={styles.iconButton}>
              <Ionicons name="arrow-back" size={22} color={Colors.textInverse} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconButton}>
              <Ionicons name="share-outline" size={20} color={Colors.textInverse} />
            </TouchableOpacity>
          </View>

          <StatusBadge label={copy.preview} tone="info" icon="document-text-outline" />
          <Text style={styles.heroTitle}>{copy.heroTitle}</Text>
          <Text style={styles.heroText}>
            {copy.heroText}
          </Text>
        </LinearGradient>

        <Animated.View style={[styles.content, { opacity: reveal }]}>
          <Card style={styles.reportHeader} variant="floating">
            <View style={styles.reportHeaderTop}>
              <View>
                <Text style={styles.reportLabel}>{copy.overall}</Text>
                <Text style={styles.reportScore}>{mockOverview.score}</Text>
              </View>
              <View style={styles.reportMeta}>
                <StatusBadge label={mockReportStory.mainIssue.priority} tone="reduce" />
                <StatusBadge label={mockReportStory.mainIssue.confidence} tone="info" />
              </View>
            </View>
            <Text style={styles.reportHeadline}>{mockReportStory.mainIssue.headline}</Text>
            <Text style={styles.reportBody}>{mockReportStory.mainIssue.detail}</Text>
          </Card>

          <SectionHeader
            title={copy.highlights}
            subtitle={copy.highlightsSub}
          />
          <View style={styles.summaryGrid}>
            {mockReportStory.summaryBlocks.map((item) => (
              <Card key={item.id} style={styles.summaryCard} variant="soft">
                <StatusBadge
                  label={item.title}
                  tone={item.tone}
                  icon={
                    item.tone === 'reduce'
                      ? 'arrow-down-circle-outline'
                      : item.tone === 'timing'
                      ? 'time-outline'
                      : 'wallet-outline'
                  }
                  size="sm"
                />
                <Text style={styles.summaryCardText}>{item.body}</Text>
              </Card>
            ))}
          </View>

          <SectionHeader
            title={copy.findings}
            subtitle={copy.findingsSub}
          />
          <Card style={styles.findingsCard} variant="soft">
            {mockReportStory.keyFindings.map((finding, index) => (
              <View key={finding} style={[styles.findingRow, index < mockReportStory.keyFindings.length - 1 && styles.findingBorder]}>
                <View style={styles.findingDot} />
                <Text style={styles.findingText}>{finding}</Text>
              </View>
            ))}
          </Card>

          <SectionHeader
            title={copy.warnings}
            subtitle={copy.warningsSub}
          />
          <Card style={styles.warningCard} variant="floating">
            {mockWarnings.map((warning, index) => (
              <View key={warning.id} style={[styles.warningRow, index < mockWarnings.length - 1 && styles.findingBorder]}>
                <StatusBadge
                  label={warning.severity === 'high' ? copy.high : copy.caution}
                  tone={warning.severity === 'high' ? 'reduce' : 'warning'}
                  size="sm"
                />
                <View style={styles.warningCopy}>
                  <Text style={styles.warningTitle}>{warning.title}</Text>
                  <Text style={styles.warningText}>{warning.detail}</Text>
                </View>
              </View>
            ))}
          </Card>

          <SectionHeader
            title={copy.discussion}
            subtitle={copy.discussionSub}
          />
          <Card style={[styles.findingsCard, { marginBottom: Spacing.xxl }]} variant="soft">
            {mockReportStory.discussionPoints.map((point, index) => (
              <View key={point} style={[styles.findingRow, index < mockReportStory.discussionPoints.length - 1 && styles.findingBorder]}>
                <Ionicons name="chatbubble-ellipses-outline" size={16} color={Colors.primary} />
                <Text style={styles.findingText}>{point}</Text>
              </View>
            ))}
          </Card>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  hero: {
    paddingHorizontal: Spacing.screen,
    paddingBottom: Spacing.xl,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    ...Typography.titleL,
    color: Colors.textInverse,
    marginTop: Spacing.md,
  },
  heroText: {
    ...Typography.body,
    color: Colors.textSoftInverse,
    marginTop: 10,
  },
  content: {
    paddingTop: Spacing.section,
    paddingHorizontal: Spacing.screen,
    gap: Spacing.section,
  },
  reportHeader: {
    padding: Spacing.card,
    gap: Spacing.md,
  },
  reportHeaderTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  reportLabel: {
    ...Typography.captionStrong,
    color: Colors.textTertiary,
    textTransform: 'uppercase',
  },
  reportScore: {
    ...Typography.titleXL,
    color: Colors.primaryDark,
    marginTop: 8,
  },
  reportMeta: {
    gap: Spacing.badge,
    alignItems: 'flex-end',
  },
  reportHeadline: {
    ...Typography.titleL,
    color: Colors.textPrimary,
  },
  reportBody: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  summaryGrid: {
    gap: Spacing.stack,
  },
  summaryCard: {
    padding: Spacing.card,
    gap: Spacing.md,
  },
  summaryCardText: {
    ...Typography.body,
    color: Colors.textPrimary,
  },
  findingsCard: {
    padding: 0,
    overflow: 'hidden',
  },
  findingRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    alignItems: 'flex-start',
    padding: Spacing.card,
  },
  findingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
    backgroundColor: Colors.primary,
  },
  findingBorder: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  findingText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
  },
  warningCard: {
    padding: 0,
    overflow: 'hidden',
  },
  warningRow: {
    padding: Spacing.card,
    gap: 10,
  },
  warningCopy: {
    gap: 4,
  },
  warningTitle: {
    ...Typography.sectionHeader,
    color: Colors.textPrimary,
  },
  warningText: {
    ...Typography.bodySmall,
    color: Colors.textSecondary,
  },
});
