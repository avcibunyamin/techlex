import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  useWindowDimensions,
  I18nManager,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import {
  ArrowRight,
  Layers,
  Brain,
  Repeat,
  Sun,
  Moon,
  Monitor,
  ChevronLeft,
  Check,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/lib/store';
import { useTheme } from '@/lib/useTheme';
import { ThemeMode } from '@/lib/useTheme';
import { colors, spacing, radius, typography } from '@/constants/theme';
import { categories } from '@/data/categories';
import {
  ONBOARDING_CATEGORIES_PAGE,
  ONBOARDING_TOTAL_PAGES,
  evaluatePendingNavScroll,
  isRecentArrivalOnLastPage,
  maxAllowedOnboardingPage,
  offsetForPage,
  resolveOnboardingScroll,
  resolveOnboardingStep,
  type OnboardingPendingNav,
} from '@/lib/onboarding-page';
import { getTermLanguage } from '@/types';

export default function OnboardingScreen() {
  const { width } = useWindowDimensions();
  const { colors: t, accent, themeMode: currentTheme } = useTheme();
  const router = useRouter();
  const { t: tr } = useTranslation();
  const scrollRef = useRef<ScrollView>(null);
  const currentPageRef = useRef(0);
  const pendingNavRef = useRef<OnboardingPendingNav | null>(null);
  const lastNavRef = useRef<OnboardingPendingNav | null>(null);
  const prevWidthRef = useRef(width);
  const {
    dailyGoal,
    setSelectedTags,
    setDailyGoal,
    setThemeMode,
    completeOnboarding,
    language,
  } = useAppStore();
  const [currentPage, setCurrentPage] = useState(0);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedGoal, setSelectedGoal] = useState(dailyGoal);
  const [selectedTheme, setSelectedTheme] = useState<ThemeMode>(currentTheme);

  const tl = getTermLanguage(language);
  const totalPages = ONBOARDING_TOTAL_PAGES;
  const canAdvancePastCategories = selectedCategories.length > 0;
  const maxAllowedPage = maxAllowedOnboardingPage(
    totalPages,
    ONBOARDING_CATEGORIES_PAGE,
    selectedCategories.length
  );

  const isArabic = language === 'ar';
  const shouldMirror = isArabic && !I18nManager.isRTL;
  const rowDir = shouldMirror ? ('row-reverse' as const) : ('row' as const);
  const textDirStyle = isArabic
    ? ({ writingDirection: 'rtl' as const, textAlign: (shouldMirror ? 'right' : 'left') as 'right' | 'left' })
    : undefined;

  useEffect(() => {
    if (prevWidthRef.current === width) return;
    prevWidthRef.current = width;
    pendingNavRef.current = null;
    lastNavRef.current = null;
    if (width > 0) {
      scrollRef.current?.scrollTo({
        x: offsetForPage(Math.min(currentPageRef.current, maxAllowedPage), width, totalPages),
        animated: false,
      });
    }
  }, [width, maxAllowedPage, totalPages]);

  const syncPage = (page: number) => {
    currentPageRef.current = page;
    setCurrentPage((prev) => (prev === page ? prev : page));
  };

  const stepPage = (direction: 1 | -1) => {
    if (width <= 0) return;
    const res = resolveOnboardingStep(
      currentPageRef.current,
      direction,
      totalPages,
      maxAllowedPage,
      lastNavRef.current,
      Date.now()
    );
    if (!res.shouldScroll) return;
    lastNavRef.current = res.nextPending;
    pendingNavRef.current = res.nextPending;
    syncPage(res.nextPage);
    scrollRef.current?.scrollTo({
      x: offsetForPage(res.nextPage, width, totalPages),
      animated: true,
    });
  };

  const goNext = () => stepPage(1);

  const goBack = () => stepPage(-1);

  const handleFinish = () => {
    if (isRecentArrivalOnLastPage(lastNavRef.current, totalPages, Date.now())) {
      return;
    }
    if (selectedCategories.length > 0) {
      setSelectedTags(selectedCategories);
    }
    setDailyGoal(selectedGoal);
    completeOnboarding();
    router.replace('/(auth)/login');
  };

  const handleSkip = () => {
    if (selectedCategories.length > 0) {
      setSelectedTags(selectedCategories);
    }
    completeOnboarding();
    router.replace('/(auth)/login');
  };

  const toggleCategory = (id: string) => {
    setSelectedCategories((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const handleThemeSelect = (mode: ThemeMode) => {
    setSelectedTheme(mode);
    setThemeMode(mode);
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (prevWidthRef.current !== width) return;
    const offsetX = e.nativeEvent.contentOffset.x;
    const { page, clampOffsetX } = resolveOnboardingScroll(
      offsetX,
      width,
      totalPages,
      maxAllowedPage
    );
    if (clampOffsetX !== null) {
      pendingNavRef.current = null;
      scrollRef.current?.scrollTo({ x: clampOffsetX, animated: false });
      syncPage(page);
      return;
    }
    const pendingCheck = evaluatePendingNavScroll(
      offsetX,
      width,
      totalPages,
      pendingNavRef.current,
      Date.now()
    );
    if (pendingCheck.clearPending) {
      pendingNavRef.current = null;
    }
    if (pendingCheck.ignore) return;
    syncPage(page);
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (prevWidthRef.current !== width) return;
    const offsetX = e.nativeEvent.contentOffset.x;
    const { page, clampOffsetX } = resolveOnboardingScroll(
      offsetX,
      width,
      totalPages,
      maxAllowedPage
    );
    if (clampOffsetX !== null) {
      pendingNavRef.current = null;
      scrollRef.current?.scrollTo({ x: clampOffsetX, animated: false });
      syncPage(page);
      return;
    }
    const pendingCheck = evaluatePendingNavScroll(
      offsetX,
      width,
      totalPages,
      pendingNavRef.current,
      Date.now()
    );
    if (pendingCheck.clearPending) {
      pendingNavRef.current = null;
    }
    if (!pendingCheck.ignore) {
      syncPage(page);
    }
  };

  const isLastPage = currentPage === totalPages - 1;
  const isContinueDisabled =
    currentPage === ONBOARDING_CATEGORIES_PAGE && !canAdvancePastCategories;

  const DAILY_GOAL_OPTIONS = [
    { value: 5, label: tr('onboarding.goalCasual'), sublabel: tr('onboarding.conceptsPerDay', { count: 5 }) },
    { value: 10, label: tr('onboarding.goalRegular'), sublabel: tr('onboarding.conceptsPerDay', { count: 10 }) },
    { value: 20, label: tr('onboarding.goalSerious'), sublabel: tr('onboarding.conceptsPerDay', { count: 20 }) },
    { value: 30, label: tr('onboarding.goalIntense'), sublabel: tr('onboarding.conceptsPerDay', { count: 30 }) },
  ];

  const THEME_OPTIONS: { mode: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { mode: 'light', label: tr('onboarding.themeLight'), icon: <Sun size={20} color={selectedTheme === 'light' ? accent : t.textSecondary} strokeWidth={1.5} /> },
    { mode: 'dark', label: tr('onboarding.themeDark'), icon: <Moon size={20} color={selectedTheme === 'dark' ? accent : t.textSecondary} strokeWidth={1.5} /> },
    { mode: 'system', label: tr('onboarding.themeSystem'), icon: <Monitor size={20} color={selectedTheme === 'system' ? accent : t.textSecondary} strokeWidth={1.5} /> },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]}>
      {/* Top bar */}
      <View style={[styles.topBar, { flexDirection: rowDir }]}>
        {currentPage > 0 ? (
          <Pressable
            onPress={goBack}
            style={styles.topBarAction}
            accessibilityRole="button"
            accessibilityLabel={tr('common.back')}
          >
            <ChevronLeft
              size={20}
              color={t.textSecondary}
              strokeWidth={1.5}
              style={isArabic ? { transform: [{ rotate: '180deg' }] } : undefined}
            />
          </Pressable>
        ) : (
          <View style={styles.topBarSpacer} />
        )}
        <View style={[styles.dots, { flexDirection: rowDir }]}>
          {Array.from({ length: totalPages }).map((_, i) => (
            <View
              key={i}
              style={[
                styles.pageDot,
                {
                  backgroundColor: i === currentPage ? accent : t.bgSubtle,
                  width: i === currentPage ? 20 : 6,
                },
              ]}
            />
          ))}
        </View>
        <Pressable
          onPress={handleSkip}
          style={styles.topBarAction}
          accessibilityRole="button"
          accessibilityLabel={tr('onboarding.skip')}
        >
          <Text style={[typography.subhead, { color: t.textTertiary }, isArabic && { writingDirection: 'rtl' }]}>
            {tr('onboarding.skip')}
          </Text>
        </Pressable>
      </View>

      {/* Pages */}
      <ScrollView
        ref={scrollRef}
        style={styles.pager}
        contentContainerStyle={styles.pagerContent}
        horizontal
        pagingEnabled
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          pendingNavRef.current = null;
          lastNavRef.current = null;
        }}
        onScrollEndDrag={onScrollEnd}
        onMomentumScrollEnd={onScrollEnd}
        scrollEventThrottle={16}
        bounces={false}
      >
        {/* Page 1: Welcome */}
        <View style={[styles.page, { width }]}>
          <ScrollView
            style={styles.pageScroll}
            contentContainerStyle={styles.scrollablePageContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <Animated.View
              entering={FadeInDown.delay(200).duration(600)}
              style={[
                styles.iconCircle,
                { backgroundColor: colors.accentSubtle },
                shouldMirror && { alignSelf: 'flex-end' },
              ]}
            >
              <Layers size={32} color={accent} strokeWidth={1.5} />
            </Animated.View>
            <Animated.Text
              entering={FadeInDown.delay(400).duration(600)}
              style={[styles.pageTitle, { color: t.text }, textDirStyle]}
            >
              {tr('onboarding.welcome')}
            </Animated.Text>
            <Animated.Text
              entering={FadeInDown.delay(600).duration(600)}
              style={[styles.pageDesc, { color: t.textSecondary }, textDirStyle]}
            >
              {tr('onboarding.welcomeDesc')}
            </Animated.Text>
          </ScrollView>
        </View>

        {/* Page 2: How it works */}
        <View style={[styles.page, { width }]}>
          <ScrollView
            style={styles.pageScroll}
            contentContainerStyle={styles.scrollablePageContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <Animated.View
              entering={FadeIn.duration(400)}
              style={[
                styles.iconCircle,
                { backgroundColor: colors.accentSubtle },
                shouldMirror && { alignSelf: 'flex-end' },
              ]}
            >
              <Brain size={32} color={accent} strokeWidth={1.5} />
            </Animated.View>
            <Text style={[styles.pageTitle, { color: t.text }, textDirStyle]}>
              {tr('onboarding.howItWorks')}
            </Text>
            <Text style={[styles.pageDesc, { color: t.textSecondary }, textDirStyle]}>
              {tr('onboarding.howItWorksDesc')}
            </Text>

            <View style={styles.mechanicsList}>
              <View style={[styles.mechanicRow, { borderColor: t.border, flexDirection: rowDir }]}>
                <View style={[styles.mechanicIcon, { backgroundColor: colors.successMuted }]}>
                  <ArrowRight size={16} color={colors.success} strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.headline, { color: t.text }, textDirStyle]}>{tr('onboarding.swipeRight')}</Text>
                  <Text style={[typography.callout, { color: t.textTertiary }, textDirStyle]}>{tr('onboarding.swipeRightDesc')}</Text>
                </View>
              </View>
              <View style={[styles.mechanicRow, { borderColor: t.border, flexDirection: rowDir }]}>
                <View style={[styles.mechanicIcon, { backgroundColor: colors.dangerMuted }]}>
                  <ArrowRight
                    size={16}
                    color={colors.danger}
                    strokeWidth={2}
                    style={{ transform: [{ rotate: '180deg' }] }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.headline, { color: t.text }, textDirStyle]}>{tr('onboarding.swipeLeft')}</Text>
                  <Text style={[typography.callout, { color: t.textTertiary }, textDirStyle]}>{tr('onboarding.swipeLeftDesc')}</Text>
                </View>
              </View>
              <View style={[styles.mechanicRow, { borderColor: t.border, flexDirection: rowDir }]}>
                <View style={[styles.mechanicIcon, { backgroundColor: colors.accentMuted }]}>
                  <Repeat size={16} color={accent} strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.headline, { color: t.text }, textDirStyle]}>{tr('onboarding.tapFlip')}</Text>
                  <Text style={[typography.callout, { color: t.textTertiary }, textDirStyle]}>{tr('onboarding.tapFlipDesc')}</Text>
                </View>
              </View>
            </View>
          </ScrollView>
        </View>

        {/* Page 3: Theme toggle */}
        <View style={[styles.page, { width }]}>
          <ScrollView
            style={styles.pageScroll}
            contentContainerStyle={styles.scrollablePageContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: colors.accentSubtle },
                shouldMirror && { alignSelf: 'flex-end' },
              ]}
            >
              <Sun size={32} color={accent} strokeWidth={1.5} />
            </View>
            <Text style={[styles.pageTitle, { color: t.text }, textDirStyle]}>
              {tr('onboarding.themeTitle')}
            </Text>
            <Text style={[styles.pageDesc, { color: t.textSecondary }, textDirStyle]}>
              {tr('onboarding.themeSubtitle')}
            </Text>

            <View
              style={styles.themeList}
              accessibilityRole="radiogroup"
              accessibilityLabel={tr('onboarding.themeTitle')}
            >
              {THEME_OPTIONS.map((opt) => {
                const active = selectedTheme === opt.mode;
                return (
                  <Pressable
                    key={opt.mode}
                    style={[
                      styles.themeRow,
                      {
                        backgroundColor: active ? colors.accentMuted : t.bgElevated,
                        borderColor: active ? accent : t.border,
                        flexDirection: rowDir,
                      },
                    ]}
                    accessibilityRole="radio"
                    aria-checked={active}
                    accessibilityLabel={opt.label}
                    onPress={() => handleThemeSelect(opt.mode)}
                  >
                    {opt.icon}
                    <Text style={[typography.headline, { color: t.text, flex: 1 }, textDirStyle]}>
                      {opt.label}
                    </Text>
                    {active && (
                      <View style={[styles.checkMark, { backgroundColor: accent }]}>
                        <Check size={12} color="#fff" strokeWidth={2.5} />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>

        {/* Page 4: Pick interests */}
        <View style={[styles.page, { width }]}>
          <ScrollView
            style={styles.pageScroll}
            contentContainerStyle={styles.scrollablePageContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            <Text style={[styles.pageTitle, { color: t.text }, textDirStyle]}>
              {tr('onboarding.interestsTitle')}
            </Text>
            <Text style={[styles.pageDesc, { color: t.textSecondary }, textDirStyle]}>
              {tr('onboarding.interestsSubtitle')}
            </Text>

            <Pressable
              style={[
                styles.selectAllBtn,
                { borderColor: t.border },
                shouldMirror && { alignSelf: 'flex-start' },
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                selectedCategories.length === categories.length
                  ? tr('common.deselectAll')
                  : tr('common.selectAll')
              }
              onPress={() => {
                if (selectedCategories.length === categories.length) {
                  setSelectedCategories([]);
                } else {
                  setSelectedCategories(categories.map(c => c.id));
                }
              }}
            >
              <Text style={[typography.subhead, { color: accent, fontWeight: '600' }, isArabic && { writingDirection: 'rtl' }]}>
                {selectedCategories.length === categories.length
                  ? tr('common.deselectAll')
                  : tr('common.selectAll')}
              </Text>
            </Pressable>

            <View style={[styles.categoryList, { flexDirection: rowDir }]}>
              {categories.map((cat) => {
                const selected = selectedCategories.includes(cat.id);
                return (
                  <Pressable
                    key={cat.id}
                    style={[
                      styles.categoryCard,
                      {
                        backgroundColor: selected ? colors.accentMuted : t.bgElevated,
                        borderColor: selected ? accent : t.border,
                      },
                    ]}
                    accessibilityRole="checkbox"
                    aria-checked={selected}
                    accessibilityLabel={tr('categories.' + cat.id)}
                    onPress={() => toggleCategory(cat.id)}
                  >
                    <View style={[styles.categoryCardTop, { flexDirection: rowDir }]}>
                      <View style={[styles.catDot, { backgroundColor: cat.color }]} />
                      {selected && (
                        <View style={[styles.checkMark, { backgroundColor: accent }]}>
                          <Check size={12} color="#fff" strokeWidth={2.5} />
                        </View>
                      )}
                    </View>
                    <Text style={[typography.headline, { color: t.text, marginTop: spacing.md }, textDirStyle]}>
                      {tr('categories.' + cat.id)}
                    </Text>
                    <Text style={[typography.footnote, { color: t.textTertiary, marginTop: spacing.xs }, textDirStyle]}>
                      {tr('onboarding.subcategories', { count: cat.subcategories?.length ?? 0 })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>

        {/* Page 5: Daily goal (mounted only after selecting >= 1 category so horizontal swipe cannot bypass the gate) */}
        {canAdvancePastCategories && (
          <View style={[styles.page, { width }]}>
            <ScrollView
              style={styles.pageScroll}
              contentContainerStyle={styles.scrollablePageContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              <Text style={[styles.pageTitle, { color: t.text }, textDirStyle]}>
                {tr('onboarding.paceTitle')}
              </Text>
              <Text style={[styles.pageDesc, { color: t.textSecondary }, textDirStyle]}>
                {tr('onboarding.paceSubtitle')}
              </Text>

              <View
                style={styles.goalList}
                accessibilityRole="radiogroup"
                accessibilityLabel={tr('onboarding.paceTitle')}
              >
                {DAILY_GOAL_OPTIONS.map((opt) => {
                  const active = selectedGoal === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      style={[
                        styles.goalRow,
                        {
                          backgroundColor: active ? colors.accentMuted : t.bgElevated,
                          borderColor: active ? accent : t.border,
                          flexDirection: rowDir,
                        },
                      ]}
                      accessibilityRole="radio"
                      aria-checked={active}
                      accessibilityLabel={`${opt.label}, ${opt.sublabel}`}
                      onPress={() => setSelectedGoal(opt.value)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[typography.headline, { color: t.text }, textDirStyle]}>
                          {opt.label}
                        </Text>
                        <Text style={[typography.footnote, { color: t.textTertiary }, textDirStyle]}>
                          {opt.sublabel}
                        </Text>
                      </View>
                      {active && (
                        <View style={[styles.checkMark, { backgroundColor: accent }]}>
                          <Check size={12} color="#fff" strokeWidth={2.5} />
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        )}
      </ScrollView>

      {/* Bottom button */}
      <View style={styles.bottomBar}>
        {isContinueDisabled && (
          <Text
            style={[
              typography.footnote,
              { color: colors.warning, textAlign: 'center', marginBottom: spacing.sm },
              isArabic && { writingDirection: 'rtl' },
            ]}
          >
            {tr('onboarding.selectAtLeast')}
          </Text>
        )}
        <Pressable
          style={[
            styles.continueBtn,
            { backgroundColor: accent, flexDirection: rowDir },
            isContinueDisabled && { opacity: 0.5 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            isLastPage ? tr('onboarding.startLearning') : tr('onboarding.continue')
          }
          onPress={isLastPage ? handleFinish : goNext}
          disabled={isContinueDisabled}
          aria-disabled={isContinueDisabled}
        >
          <Text style={[typography.headline, { color: '#fff' }, isArabic && { writingDirection: 'rtl' }]}>
            {isLastPage ? tr('onboarding.startLearning') : tr('onboarding.continue')}
          </Text>
          {!isLastPage && (
            <ArrowRight
              size={18}
              color="#fff"
              strokeWidth={2}
              style={isArabic ? { transform: [{ rotate: '180deg' }] } : undefined}
            />
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xs,
  },
  topBarAction: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topBarSpacer: {
    width: 44,
    height: 44,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pageDot: {
    height: 6,
    borderRadius: 3,
  },
  pager: {
    flex: 1,
  },
  pagerContent: {
    flexGrow: 1,
    height: '100%',
  },
  page: {
    height: '100%',
    flexShrink: 0,
  },
  pageScroll: {
    flex: 1,
  },
  scrollablePageContent: {
    flexGrow: 1,
    paddingHorizontal: spacing['2xl'],
    paddingTop: spacing['3xl'],
    paddingBottom: spacing['3xl'],
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing['2xl'],
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    lineHeight: 36,
  },
  pageDesc: {
    ...typography.body,
    lineHeight: 24,
    marginTop: spacing.lg,
  },
  mechanicsList: {
    marginTop: spacing['3xl'],
    gap: spacing.sm,
  },
  mechanicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    borderBottomWidth: 0.5,
    gap: spacing.lg,
  },
  mechanicIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeList: {
    marginTop: spacing['3xl'],
    gap: spacing.md,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.lg,
  },
  selectAllBtn: {
    alignSelf: 'flex-end',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 0.5,
  },
  categoryList: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  categoryCard: {
    flex: 1,
    minWidth: '44%',
    minHeight: 44,
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  categoryCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  checkMark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  goalList: {
    marginTop: spacing['2xl'],
    gap: spacing.md,
  },
  goalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.md,
  },
  bottomBar: {
    paddingHorizontal: spacing['2xl'],
    paddingBottom: spacing.xl,
  },
  continueBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 52,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    gap: spacing.sm,
  },
});
