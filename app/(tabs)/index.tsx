import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, ScrollView, Pressable, I18nManager } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTickOnReturn } from '@/lib/use-tick-on-return';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, BookOpen, Flame, Zap, Infinity, CheckCircle, RotateCcw, Layers, Sparkles, Trophy } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/lib/store';
import { useTheme } from '@/lib/useTheme';
import { colors, spacing, radius, typography } from '@/constants/theme';
import { getStats } from '@/lib/spaced-repetition';
import { QUOTES, getDailyQuote } from '@/constants/quotes';
import WeeklyChart, { ChartPeriod } from '@/components/WeeklyChart';
import { buildHomeShortcut } from '@/lib/home-shortcut';
import { getTodayActivity, resolveLongestStreak } from '@/lib/daily-activity';
import { dailyGoalProgress, effectiveTodayCount } from '@/lib/daily-goal';
import { getLocalDateString } from '@/lib/date-utils';
import { getTermLanguage } from '@/types';
import type { Language } from '@/types';

type PushTarget = Parameters<ReturnType<typeof useRouter>['push']>[0];

export default function HomeScreen() {
  const { colors: t, isDark, accent } = useTheme();
  const router = useRouter();
  const { t: tr, i18n } = useTranslation();
  const { isLoaded, loadData, streak, longestStreak, dailyGoal, todayCount, lastActiveDate, dailyStats, progress, terms, selectedTags, language, energyLevel, hasActivePremium, displayName, getReviewNeededTerms, packs, packsLoaded, activePackId, getDailyReviewQueue, getPackProgress, refillEnergy, refreshStreak } = useAppStore();
  const isPremium = hasActivePremium();
  const [focusTick, setFocusTick] = useState(0);
  useTickOnReturn(setFocusTick);

  useEffect(() => {
    if (!isLoaded) loadData();
  }, [isLoaded]);

  useFocusEffect(
    useCallback(() => {
      refillEnergy();
      refreshStreak();
      setFocusTick((n) => n + 1);
    }, [refillEnergy, refreshStreak])
  );

  const progressValues = Object.values(progress);
  const stats = getStats(progressValues);
  const seenCount = progressValues.filter(p => p.timesSeen > 0).length;
  // Recomputed on focus too, because cards become due as time passes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reviewTerms = useMemo(() => getReviewNeededTerms(), [progress, terms, packsLoaded, focusTick]);

  // Shortcut card: daily review (same flow as the packs screen) + resume last pack.
  const activePack = activePackId ? packs.find((p) => p.id === activePackId) ?? null : null;
  const shortcut = useMemo(
    () =>
      buildHomeShortcut({
        hasProgress: progressValues.some((p) => Boolean(p && (p.timesSeen ?? 1) > 0)),
        totalDue: getDailyReviewQueue().totalDue,
        activePackId,
        activePackExists: Boolean(activePack?.load),
        activePackSeen: activePack ? getPackProgress(activePack.id).seen : 0,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [progress, terms, packsLoaded, activePackId, activePack, focusTick]
  );
  const continuePackTitle =
    shortcut.kind === 'study' && shortcut.continuePackId && activePack
      ? i18n.exists(`categories.${activePack.id}`)
        ? tr(`categories.${activePack.id}`)
        : activePack.title[getTermLanguage(language)]
      : null;
  const isArabic = language === 'ar';
  const shortcutRow = isArabic && !I18nManager.isRTL ? styles.rowReverse : styles.row;
  const shortcutText = isArabic ? ({ writingDirection: 'rtl', textAlign: 'right' } as const) : undefined;
  const ShortcutArrow = isArabic ? ArrowLeft : ArrowRight;

  function getGreeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return tr('home.greeting_morning');
    if (hour < 18) return tr('home.greeting_afternoon');
    return tr('home.greeting_evening');
  }

  const greetingText = displayName
    ? tr('home.greeting_name', { greeting: getGreeting(), name: displayName })
    : getGreeting();

  const [chartPeriod, setChartPeriod] = useState<ChartPeriod>('daily');
  // Evaluated on each render (including focusTick updates on focus) so midnight day rollover refreshes the chart.
  const today = getLocalDateString();
  // Recomputed on focus too so midnight day rollover updates today's summary.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayActivity = useMemo(() => getTodayActivity(dailyStats), [dailyStats, focusTick]);
  const bestStreak = resolveLongestStreak(streak, longestStreak);
  // Recomputed on focus too so midnight day rollover resets today's goal count.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const displayTodayCount = useMemo(
    () => effectiveTodayCount(todayCount, lastActiveDate, getLocalDateString()),
    [todayCount, lastActiveDate, focusTick]
  );
  const { ratio: goalProgress, complete: goalComplete } = dailyGoalProgress(displayTodayCount, dailyGoal);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]} edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* Header */}
        <View>
          <Text style={[typography.callout, { color: t.textTertiary, marginBottom: spacing.xs }]}>
            {greetingText}
          </Text>
          <Text style={[typography.largeTitle, { color: t.text }]}>
            {tr('home.continue')}
          </Text>
          <Text style={[typography.footnote, { color: t.textSecondary, marginTop: spacing.md, fontStyle: 'italic' }]}>
            {QUOTES[getDailyQuote()][language as keyof typeof QUOTES[0]]}
          </Text>
        </View>

        {/* Streak + Energy */}
        <View
          style={[styles.streakRow, shortcutRow, { borderColor: t.border }]}
        >
          <View style={[styles.streakCluster, shortcutRow]}>
            <View style={[styles.streakSubItem, shortcutRow]}>
              <Flame size={16} color={streak > 0 ? '#F97316' : t.textTertiary} strokeWidth={2} />
              <Text style={[typography.subhead, { color: t.text }, shortcutText]}>
                {tr('home.streak', { count: streak })}
              </Text>
            </View>
            <View style={[styles.recordBadge, shortcutRow, { backgroundColor: t.bgSubtle, borderColor: t.border }]}>
              <Trophy size={12} color={bestStreak > 0 ? colors.warning : t.textTertiary} strokeWidth={2} />
              <Text style={[typography.caption, { color: bestStreak > 0 ? t.textSecondary : t.textTertiary }, shortcutText]}>
                {tr('home.longestStreak', { count: bestStreak })}
              </Text>
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: t.border }]} />
          <View style={[styles.streakItem, shortcutRow]}>
            {isPremium
              ? <Infinity size={14} color={accent} strokeWidth={1.8} />
              : <Zap size={14} color={energyLevel > 0 ? colors.warning : colors.danger} strokeWidth={2} />}
            <Text style={[typography.subhead, { color: energyLevel > 0 || isPremium ? t.text : t.dangerText }, shortcutText]}>
              {isPremium ? tr('profile.unlimited') : `${energyLevel}/30`}
            </Text>
          </View>
        </View>

        {/* Daily Goal Progress */}
        <View
          style={[styles.dailyGoalCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}
        >
          <View style={[styles.dailyGoalHeader, shortcutRow]}>
            <Text style={[typography.caption, { color: t.textTertiary }, shortcutText]}>
              {tr('home.dailyGoalLabel')}
            </Text>
            {goalComplete && (
              <View style={[styles.goalCompleteBadge, shortcutRow]}>
                <CheckCircle size={12} color={colors.success} strokeWidth={2} />
                <Text style={[typography.footnote, { color: t.successText }, shortcutText]}>
                  {tr('home.dailyGoalComplete')}
                </Text>
              </View>
            )}
          </View>
          <View style={[styles.dailyGoalBarRow, shortcutRow]}>
            <View
              style={[
                styles.dailyGoalBar,
                {
                  backgroundColor: t.bgSubtle,
                  alignItems: isArabic && !I18nManager.isRTL ? 'flex-end' : 'flex-start',
                },
              ]}
            >
              <View
                style={[
                  styles.dailyGoalFill,
                  {
                    backgroundColor: goalComplete ? colors.success : accent,
                    width: `${goalProgress * 100}%`,
                  },
                ]}
              />
            </View>
            <Text style={[typography.subhead, { color: goalComplete ? t.successText : t.text, fontWeight: '600' }, shortcutText]}>
              {displayTodayCount}/{dailyGoal}
            </Text>
          </View>
          <View style={[styles.todayActivityRow, shortcutRow, { borderTopColor: t.border }]}>
            <View style={[styles.activityBadge, shortcutRow, { backgroundColor: t.bgSubtle, borderColor: t.border }]}>
              <Layers size={12} color={todayActivity.swipes > 0 ? accent : t.textTertiary} strokeWidth={2} />
              <Text style={[typography.caption, { color: todayActivity.swipes > 0 ? t.text : t.textTertiary }, shortcutText]}>
                {tr('home.todaySwipes', { count: todayActivity.swipes })}
              </Text>
            </View>
            <View style={[styles.activityBadge, shortcutRow, { backgroundColor: t.bgSubtle, borderColor: t.border }]}>
              <Sparkles size={12} color={todayActivity.newTerms > 0 ? colors.warning : t.textTertiary} strokeWidth={2} />
              <Text style={[typography.caption, { color: todayActivity.newTerms > 0 ? t.text : t.textTertiary }, shortcutText]}>
                {tr('home.todayNewTerms', { count: todayActivity.newTerms })}
              </Text>
            </View>
            <View style={[styles.activityBadge, shortcutRow, { backgroundColor: t.bgSubtle, borderColor: t.border }]}>
              <CheckCircle size={12} color={todayActivity.quizCorrect > 0 ? colors.success : t.textTertiary} strokeWidth={2} />
              <Text style={[typography.caption, { color: todayActivity.quizCorrect > 0 ? t.text : t.textTertiary }, shortcutText]}>
                {tr('home.todayQuizCorrect', { count: todayActivity.quizCorrect })}
              </Text>
            </View>
          </View>
        </View>

        {/* Continue Studying CTA */}
        <View>
          <Pressable
            style={[styles.continueBtn, shortcutRow, { backgroundColor: accent }]}
            onPress={() => router.push('/(tabs)/learn')}
            accessibilityRole="button"
          >
            <Text style={[typography.headline, { color: '#fff' }, shortcutText]}>
              {tr('home.continueStudying')}
            </Text>
            <ShortcutArrow size={16} color="#fff" strokeWidth={2} />
          </Pressable>
        </View>

        {/* Needs Review */}
        {reviewTerms.length > 0 && (
          <View>
            <Pressable
              style={[styles.reviewBtn, shortcutRow, { backgroundColor: colors.warning + '15', borderColor: colors.warning + '40' }]}
              onPress={() => {
                useAppStore.getState().setStudyDeck(null);
                useAppStore.getState().setReviewMode(true);
                router.push('/(tabs)/learn');
              }}
              accessibilityRole="button"
            >
              <RotateCcw size={16} color={colors.warning} strokeWidth={2} />
              <View style={{ flex: 1 }}>
                <Text style={[typography.headline, { color: t.warningText }, shortcutText]}>
                  {tr('home.reviewCta')}
                </Text>
                <Text style={[typography.footnote, { color: t.textTertiary, marginTop: 2 }, shortcutText]}>
                  {tr('home.conceptsToReview', { count: reviewTerms.length })}
                </Text>
              </View>
              <ShortcutArrow size={16} color={colors.warning} strokeWidth={2} />
            </Pressable>
          </View>
        )}

        {/* Daily review + last pack shortcuts */}
        <View style={[styles.shortcutCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
          {shortcut.kind === 'browse' ? (
            <Pressable
              style={[styles.shortcutRow, shortcutRow]}
              onPress={() => router.push('/packs' as unknown as PushTarget)}
              accessibilityRole="button"
            >
              <BookOpen size={16} color={accent} strokeWidth={2} />
              <Text style={[typography.headline, styles.shortcutLabel, { color: accent }, shortcutText]}>
                {tr('dailyReview.browsePacks')}
              </Text>
              <ShortcutArrow size={16} color={accent} strokeWidth={2} />
            </Pressable>
          ) : (
            <>
              <Text style={[typography.caption, { color: t.textTertiary }, shortcutText]}>
                {tr('dailyReview.title')}
              </Text>
              <Text style={[typography.footnote, { color: t.textSecondary, marginTop: spacing.xs }, shortcutText]}>
                {tr('dailyReview.subtitle', { count: shortcut.dueCount })}
              </Text>
              {shortcut.showDailyReview && (
                <Pressable
                  style={[styles.shortcutRow, shortcutRow, { borderTopColor: t.border }, styles.shortcutDivider]}
                  onPress={() => router.push('/packs?daily=1' as unknown as PushTarget)}
                  accessibilityRole="button"
                >
                  <RotateCcw size={16} color={accent} strokeWidth={2} />
                  <Text style={[typography.headline, styles.shortcutLabel, { color: accent }, shortcutText]}>
                    {tr('dailyReview.title')}
                  </Text>
                  <ShortcutArrow size={16} color={accent} strokeWidth={2} />
                </Pressable>
              )}
              {shortcut.continuePackId && continuePackTitle && (
                <Pressable
                  style={[styles.shortcutRow, shortcutRow, { borderTopColor: t.border }, styles.shortcutDivider]}
                  onPress={() =>
                    router.push(
                      `/packs?packId=${encodeURIComponent(shortcut.continuePackId ?? '')}&autostart=1` as unknown as PushTarget
                    )
                  }
                  accessibilityRole="button"
                >
                  <BookOpen size={16} color={accent} strokeWidth={2} />
                  <Text
                    style={[typography.headline, styles.shortcutLabel, { color: accent }, shortcutText]}
                    numberOfLines={1}
                  >
                    {tr('dailyReview.continuePack', { pack: continuePackTitle })}
                  </Text>
                  <ShortcutArrow size={16} color={accent} strokeWidth={2} />
                </Pressable>
              )}
            </>
          )}
        </View>

        {/* Quick Stats */}
        <View>
          <Text style={[typography.caption, { color: t.textTertiary, marginBottom: spacing.lg, marginTop: spacing['2xl'] }]}>
            {tr('home.progress')}
          </Text>
          <View style={styles.statsRow}>
            <View style={[styles.statItem, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
              <Text style={[typography.title, { color: t.text }]}>{seenCount}</Text>
              <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('home.seen')}</Text>
            </View>
            <View style={[styles.statItem, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
              <Text style={[typography.title, { color: t.successText }]}>{stats.mastered}</Text>
              <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('home.mastered')}</Text>
            </View>
            <View style={[styles.statItem, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
              <Text style={[typography.title, { color: t.warningText }]}>{stats.learning}</Text>
              <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('home.learning')}</Text>
            </View>
          </View>
        </View>

        {/* Analytics Chart */}
        <View>
          <View style={[styles.analyticsTabs, shortcutRow]} accessibilityRole="tablist">
            {(['daily', 'weekly', 'monthly'] as ChartPeriod[]).map(p => {
              const selected = chartPeriod === p;
              return (
                <Pressable
                  key={p}
                  style={[
                    styles.analyticsTab,
                    selected && { backgroundColor: accent + '20' },
                  ]}
                  onPress={() => setChartPeriod(p)}
                  accessibilityRole="tab"
                  aria-selected={selected}
                >
                  <Text style={[typography.footnote, { color: selected ? accent : t.textTertiary, fontWeight: selected ? '600' : '400' }]}>
                    {tr(`home.chart_${p}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={[styles.chartCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
            <WeeklyChart period={chartPeriod} today={today} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.xl, paddingBottom: spacing['6xl'], maxWidth: 800, alignSelf: 'center' as const, width: '100%' as any },
  streakRow: {
    alignItems: 'center',
    marginTop: spacing['2xl'],
    marginBottom: spacing.xl,
    paddingVertical: spacing.lg,
    borderTopWidth: 0.5,
    borderBottomWidth: 0.5,
  },
  streakCluster: {
    flex: 1,
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: spacing.sm,
    rowGap: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  streakSubItem: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  recordBadge: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: 0.5,
  },
  streakItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  divider: { width: 1, height: 20 },
  dailyGoalCard: {
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 0.5,
    marginBottom: spacing['2xl'],
  },
  dailyGoalHeader: {
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  goalCompleteBadge: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  dailyGoalBarRow: {
    alignItems: 'center',
    gap: spacing.lg,
  },
  todayActivityRow: {
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 0.5,
  },
  activityBadge: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 0.5,
  },
  dailyGoalBar: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  dailyGoalFill: {
    height: '100%',
    borderRadius: 3,
  },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg,
    marginBottom: spacing['2xl'],
  },
  reviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1,
    marginBottom: spacing['2xl'],
  },
  shortcutCard: {
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 0.5,
    marginBottom: spacing['2xl'],
  },
  row: { flexDirection: 'row' },
  rowReverse: { flexDirection: 'row-reverse' },
  shortcutRow: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.md,
  },
  shortcutDivider: {
    borderTopWidth: 0.5,
    marginTop: spacing.md,
  },
  shortcutLabel: { flex: 1 },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 0.5,
    gap: spacing.xs,
  },
  analyticsTabs: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing['2xl'],
    marginBottom: spacing.lg,
  },
  analyticsTab: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
  },
  chartCard: {
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 0.5,
  },
});
