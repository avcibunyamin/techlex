import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  StyleSheet, Text, View, ScrollView, Pressable,
  TextInput, ActivityIndicator, Alert, Platform, I18nManager,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Flame, Target, BookCheck, Brain, ChevronRight,
  LogIn, LogOut, Globe, Sun, Moon, Monitor,
  Zap, Infinity, Crown, AtSign, Check, X, AlertCircle,
  Award, RotateCcw, Users, Heart, Sparkles, ChevronDown, Copy, Share2, Volume2,
  Layers, Trophy, Shield, Crosshair, Code, Network,
} from 'lucide-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTickOnReturn } from '@/lib/use-tick-on-return';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/lib/store';
import { useAuth } from '@/lib/useAuth';
import { useTheme, ThemeMode } from '@/lib/useTheme';
import { colors, spacing, radius, typography } from '@/constants/theme';
import { boxTermIds, getBoxDistribution, getStats } from '@/lib/spaced-repetition';
import { buildStudyDeckPlan } from '@/lib/bookmarks';
import { resolveBoxDeckLaunchOutcome, safeEnsurePacks } from '@/lib/box-deck-load';
import { categories } from '@/data/categories';
import { packIdOfTerm } from '@/data/packs';
import { changeLanguage } from '@/lib/i18n';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { buildShareSummary } from '@/lib/share-summary';
import { shareText, ShareTextResult } from '@/lib/share-text';
import { DAILY_GOAL_OPTIONS, effectiveTodayCount } from '@/lib/daily-goal';
import { getLocalDateString } from '@/lib/date-utils';
import { clampLevelProgress, shouldMirrorForwardChevron } from '@/lib/text-utils';
import { SPEECH_RATES } from '@/lib/speech-logic';
import { buildBadgeShowcase } from '@/lib/badge-showcase';
import { computeCategoryProgress } from '@/lib/category-progress';
import { Language, getTermLanguage } from '@/types';

const BADGE_ICON_MAP: Record<string, typeof Award> = {
  Flame,
  Layers,
  Award,
  Trophy,
  Shield,
  Crosshair,
  Code,
  Brain,
  Network,
  Moon,
  Sun,
};

export default function ProfileScreen() {
  const { colors: t, accent, themeMode } = useTheme();
  const router = useRouter();
  const { t: tr, i18n } = useTranslation();
  const { user, signOut, deleteAccount } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const {
    streak, longestStreak, language, setLanguage, progress, terms,
    dailyGoal, setDailyGoal, todayCount, lastActiveDate,
    setThemeMode, speechRate, setSpeechRate, subscriptionTier, energyLevel, refillEnergy, refreshStreak,
    totalSwipes, xp, earnedBadges, getLevel, getLeague, hasActivePremium,
    cancelAtPeriodEnd, currentPeriodEnd, setCancelAtPeriodEnd,
    packs, packsLoaded, ensurePacks, getTermById, getPackTerms,
    getAllPacksProgress, getShareSummaryInput,
    setSelectedTags, setReviewMode, setStudyDeck, getReviewNeededTerms,
  } = useAppStore();

  const isArabic = language === 'ar';
  const rowDir = isArabic && !I18nManager.isRTL ? 'row-reverse' : 'row';
  const textDirStyle = isArabic ? ({ writingDirection: 'rtl', textAlign: 'right' } as const) : undefined;
  const forwardChevronStyle = shouldMirrorForwardChevron(rowDir, I18nManager.isRTL)
    ? { transform: [{ scaleX: -1 }] }
    : undefined;
  const rowForwardChevronStyle = shouldMirrorForwardChevron('row', I18nManager.isRTL)
    ? { transform: [{ scaleX: -1 }] }
    : undefined;

  const progressValues = Object.values(progress);
  const stats = getStats(progressValues);
  const mountedRef = useRef(true);
  const focusedRef = useRef(false);
  const boxDeckRunIdRef = useRef(0);
  const startingBoxDeckRef = useRef(false);
  const [startingBoxDeck, setStartingBoxDeck] = useState<number | null>(null);
  const [boxDeckLoadError, setBoxDeckLoadError] = useState(false);
  useEffect(() => () => {
    mountedRef.current = false;
    focusedRef.current = false;
    boxDeckRunIdRef.current += 1;
    startingBoxDeckRef.current = false;
  }, []);

  const [focusTick, setFocusTick] = useState(0);
  useTickOnReturn(setFocusTick);
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      refillEnergy();
      refreshStreak();
      setFocusTick((n) => n + 1);
      return () => {
        focusedRef.current = false;
        boxDeckRunIdRef.current += 1;
        startingBoxDeckRef.current = false;
        if (mountedRef.current) {
          setStartingBoxDeck(null);
        }
      };
    }, [refillEnergy, refreshStreak])
  );
  // Recomputed on focus too so midnight day rollover resets today's goal count.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const displayTodayCount = useMemo(
    () => effectiveTodayCount(todayCount, lastActiveDate, getLocalDateString()),
    [todayCount, lastActiveDate, focusTick]
  );
  const isPremium = hasActivePremium();
  const levelInfo = getLevel();
  const league = getLeague();
  const levelProgress = clampLevelProgress(levelInfo.currentXp, levelInfo.nextLevelXp);

  const localeMap: Record<string, string> = {
    tr: 'tr-TR', en: 'en-US', de: 'de-DE', fr: 'fr-FR',
    es: 'es-ES', pt: 'pt-BR', ru: 'ru-RU', ar: 'ar-SA',
    ja: 'ja-JP', ko: 'ko-KR',
  };
  const periodEndDate = currentPeriodEnd
    ? new Date(currentPeriodEnd).toLocaleDateString(localeMap[language] || 'en-US', {
        day: 'numeric', month: 'long', year: 'numeric',
      })
    : '';

  const [showUsernameEdit, setShowUsernameEdit] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [usernameLoading, setUsernameLoading] = useState(false);
  const [usernameMsg, setUsernameMsg] = useState('');
  const [usernameSuccess, setUsernameSuccess] = useState(false);
  const [cooldownDays, setCooldownDays] = useState<number | null>(null);
  const usernameTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [showPlans, setShowPlans] = useState(false);
  const [subscribingPlan, setSubscribingPlan] = useState<string | null>(null);

  async function handleSubscribe(planId: string) {
    if (subscribingPlan) return;
    setSubscribingPlan(planId);
    try {
      await new Promise(resolve => setTimeout(resolve, 1500));
      Alert.alert(tr('paywall.comingSoon'), tr('paywall.comingSoonDesc'));
    } finally {
      setSubscribingPlan(null);
    }
  }

  useEffect(() => {
    if (!showUsernameEdit || !newUsername || newUsername.length < 3 || !/^[a-z0-9]+$/.test(newUsername)) {
      setUsernameStatus('idle');
      return;
    }
    setUsernameStatus('checking');
    clearTimeout(usernameTimer.current);
    usernameTimer.current = setTimeout(async () => {
      if (!isSupabaseConfigured) return;
      const { data } = await getSupabase().rpc('is_username_available', { uname: newUsername });
      setUsernameStatus(data ? 'available' : 'taken');
    }, 500);
    return () => clearTimeout(usernameTimer.current);
  }, [newUsername, showUsernameEdit]);

  const handleChangeUsername = async () => {
    if (!isSupabaseConfigured || usernameStatus !== 'available') return;
    setUsernameLoading(true);
    const { data, error } = await getSupabase().rpc('change_username', { new_username: newUsername });
    setUsernameLoading(false);

    if (error) {
      setUsernameMsg(error.message);
      setUsernameSuccess(false);
      return;
    }
    const result = data as { success: boolean; error?: string; days_left?: number };
    if (!result.success) {
      if (result.days_left) {
        setCooldownDays(result.days_left);
      } else {
        setUsernameMsg(result.error || 'Error');
      }
      setUsernameSuccess(false);
      return;
    }
    setUsernameMsg(tr('profile.usernameChanged'));
    setUsernameSuccess(true);
    setShowUsernameEdit(false);
    setNewUsername('');
  };

  const handleCancelSubscription = () => {
    Alert.alert(
      tr('profile.confirmCancel'),
      tr('profile.confirmCancelSub'),
      [
        { text: tr('common.cancel'), style: 'cancel' },
        {
          text: tr('profile.confirm'),
          style: 'destructive',
          onPress: async () => {
            setCancelLoading(true);
            if (isSupabaseConfigured) {
              const { data } = await getSupabase().rpc('cancel_subscription');
              const result = data as { success: boolean; period_end?: string } | null;
              if (result?.success && result.period_end) {
                setCancelAtPeriodEnd(true, new Date(result.period_end).getTime());
              }
            } else {
              const periodEnd = Date.now() + 30 * 24 * 60 * 60 * 1000;
              setCancelAtPeriodEnd(true, periodEnd);
            }
            setCancelLoading(false);
          },
        },
      ]
    );
  };

  const handleResumeSubscription = async () => {
    setCancelLoading(true);
    if (isSupabaseConfigured) {
      const { data } = await getSupabase().rpc('resume_subscription');
      const result = data as { success: boolean } | null;
      if (result?.success) {
        setCancelAtPeriodEnd(false);
      }
    } else {
      setCancelAtPeriodEnd(false);
    }
    setCancelLoading(false);
  };

  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);

  const languageOptions: { code: Language; label: string; flag: string }[] = [
    { code: 'tr', label: 'Türkçe', flag: 'TR' },
    { code: 'en', label: 'English', flag: 'EN' },
    { code: 'de', label: 'Deutsch', flag: 'DE' },
    { code: 'fr', label: 'Français', flag: 'FR' },
    { code: 'es', label: 'Español', flag: 'ES' },
    { code: 'pt', label: 'Português', flag: 'PT' },
    { code: 'ru', label: 'Русский', flag: 'RU' },
    { code: 'ar', label: 'العربية', flag: 'AR' },
    { code: 'ja', label: '日本語', flag: 'JA' },
    { code: 'ko', label: '한국어', flag: 'KO' },
  ];

  const handleLanguageSelect = async (code: Language) => {
    await changeLanguage(code);
    setLanguage(code);
  };

  const themeOptions: { mode: ThemeMode; label: string; Icon: typeof Sun }[] = [
    { mode: 'system', label: tr('profile.themeSystem'), Icon: Monitor },
    { mode: 'light', label: tr('profile.themeLight'), Icon: Sun },
    { mode: 'dark', label: tr('profile.themeDark'), Icon: Moon },
  ];

  const handleThemeSelect = (mode: ThemeMode) => {
    setThemeMode(mode);
  };

  const ThemeIcon = themeMode === 'light' ? Sun : themeMode === 'dark' ? Moon : Monitor;

  const categoryProgress = useMemo(
    () => computeCategoryProgress(categories, terms, progress),
    [terms, progress]
  );

  const handleStudyCategory = (categoryId: string) => {
    setReviewMode(false);
    setStudyDeck(null);
    setSelectedTags([categoryId]);
    router.navigate('/(tabs)/learn' as unknown as Parameters<typeof router.navigate>[0]);
  };

  const boxDistribution = useMemo(
    () => getBoxDistribution(Object.values(progress)),
    [progress]
  );
  const totalBoxedWords = useMemo(
    () => boxDistribution.reduce((sum, count) => sum + count, 0),
    [boxDistribution]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reviewBox1Count = useMemo(
    () => getReviewNeededTerms().length,
    [progress, packsLoaded, terms, getReviewNeededTerms, focusTick]
  );

  const handleStartBoxDeck = useCallback(async (box: number) => {
    if (startingBoxDeckRef.current || !focusedRef.current) return;
    setBoxDeckLoadError(false);
    const latestIds = boxTermIds(useAppStore.getState().progress, box);
    if (latestIds.length === 0) return;

    const initialPlan = buildStudyDeckPlan(latestIds, {
      getTermById,
      packIdOfTerm,
      isPackLoaded: (packId) => getPackTerms(packId).length > 0,
    });
    if (!initialPlan.canStart) return;

    const runId = ++boxDeckRunIdRef.current;
    startingBoxDeckRef.current = true;
    setStartingBoxDeck(box);
    try {
      let packLoadSucceeded = true;
      if (initialPlan.needsPackLoad) {
        packLoadSucceeded = await safeEnsurePacks(initialPlan.packIdsToLoad, ensurePacks);
        if (!mountedRef.current) return;
      }

      const isFocused = focusedRef.current;
      const isCurrentRun = boxDeckRunIdRef.current === runId;
      const finalTerms = isFocused && isCurrentRun && (!initialPlan.needsPackLoad || packLoadSucceeded)
        ? buildStudyDeckPlan(boxTermIds(useAppStore.getState().progress, box), {
            getTermById,
            packIdOfTerm,
            isPackLoaded: (packId) => getPackTerms(packId).length > 0,
          }).terms
        : [];

      const outcome = resolveBoxDeckLaunchOutcome({
        isFocused,
        isCurrentRun,
        needsPackLoad: initialPlan.needsPackLoad,
        packLoadSucceeded,
        finalTermsCount: finalTerms.length,
      });
      if (outcome === 'error') {
        setBoxDeckLoadError(true);
        return;
      }
      if (outcome !== 'start') return;

      setBoxDeckLoadError(false);
      setReviewMode(false);
      setStudyDeck({ terms: finalTerms, label: tr('profile.boxDeckTitle', { box }) });
      router.navigate('/(tabs)/learn' as unknown as Parameters<typeof router.navigate>[0]);
    } finally {
      if (boxDeckRunIdRef.current === runId) {
        startingBoxDeckRef.current = false;
        if (mountedRef.current) {
          setStartingBoxDeck(null);
        }
      }
    }
  }, [ensurePacks, getPackTerms, getTermById, router, setReviewMode, setStudyDeck, tr]);

  const handleReviewBox1 = () => {
    setStudyDeck(null);
    setReviewMode(true);
    router.navigate('/(tabs)/learn' as unknown as Parameters<typeof router.navigate>[0]);
  };

  const boxBarColors = [colors.danger, colors.warning, accent, colors.success, colors.success] as const;

  const badgeShowcase = useMemo(() => buildBadgeShowcase(earnedBadges), [earnedBadges]);
  const earnedBadgeCount = useMemo(
    () => badgeShowcase.filter(b => b.earned).length,
    [badgeShowcase]
  );

  const termLang = getTermLanguage(language);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seenPacks = useMemo(() => {
    const allProg = getAllPacksProgress();
    return packs
      .map(pack => {
        const prog = allProg[pack.id];
        const seen = prog?.seen ?? 0;
        const learned = prog?.learned ?? 0;
        const total = prog?.total ?? pack.size;
        const title = i18n.exists(`categories.${pack.id}`)
          ? tr(`categories.${pack.id}`)
          : pack.title[termLang];
        return { packId: pack.id, title, seen, learned, total };
      })
      .filter(item => item.seen > 0);
  }, [packs, progress, packsLoaded, language, termLang, i18n, tr, getAllPacksProgress]);

  const isWeb = Platform.OS === 'web';
  const [summaryStatus, setSummaryStatus] = useState<ShareTextResult | null>(null);
  const summaryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(summaryTimer.current), []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const summaryText = useMemo(() => {
    const input = getShareSummaryInput();
    return buildShareSummary({
      ...input,
      packs: input.packs.map(p => ({
        ...p,
        title: i18n.exists(`categories.${p.id}`) ? tr(`categories.${p.id}`) : p.title,
      })),
    });
  }, [progress, streak, xp, earnedBadges, language, packs, packsLoaded]);

  const handleShareSummary = async () => {
    const result = await shareText(summaryText);
    if (!mountedRef.current) return;
    clearTimeout(summaryTimer.current);
    const nextStatus = result === 'dismissed' ? null : result;
    setSummaryStatus(nextStatus);
    if (nextStatus !== null) {
      summaryTimer.current = setTimeout(() => {
        if (mountedRef.current) setSummaryStatus(null);
      }, 3000);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <Text style={[typography.largeTitle, { color: t.text }]}>{tr('profile.title')}</Text>

        {/* Level + XP */}
        <View style={[styles.levelCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
          <View style={styles.levelHeader}>
            <View style={[styles.levelBadge, { backgroundColor: league.color + '20' }]}>
              <Award size={20} color={league.color} strokeWidth={1.8} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[typography.headline, { color: t.text }]}>
                {tr('profile.level')} {levelInfo.level}
              </Text>
              <Text style={[typography.footnote, { color: t.textTertiary }]}>
                {xp.toLocaleString(localeMap[language])} XP  ·  {tr('profile.league.' + league.id)}
              </Text>
            </View>
          </View>
          <View style={[styles.levelBar, { backgroundColor: t.bgSubtle }]}>
            <View style={[styles.levelBarFill, { backgroundColor: league.color, width: `${levelProgress * 100}%` }]} />
          </View>
          <Text style={[typography.footnote, { color: t.textTertiary, marginTop: spacing.sm, textAlign: 'right' }]}>
            {levelInfo.currentXp} / {levelInfo.nextLevelXp} XP
          </Text>
        </View>

        {/* Stats Grid */}
        <View style={styles.statsGrid}>
          <View style={[styles.statCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
            <Flame size={18} color={streak > 0 ? '#F97316' : t.textTertiary} strokeWidth={1.8} />
            <Text style={[typography.title, { color: t.text, marginTop: spacing.sm }]}>{streak}</Text>
            <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('profile.dayStreak')}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
            <BookCheck size={18} color={colors.success} strokeWidth={1.8} />
            <Text style={[typography.title, { color: t.text, marginTop: spacing.sm }]}>{stats.mastered}</Text>
            <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('profile.mastered')}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
            <Brain size={18} color={accent} strokeWidth={1.8} />
            <Text style={[typography.title, { color: t.text, marginTop: spacing.sm }]}>
              {progressValues.filter(p => p.timesSeen > 0).length}
            </Text>
            <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('profile.seen')}</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
            <Target size={18} color={colors.warning} strokeWidth={1.8} />
            <Text style={[typography.title, { color: t.text, marginTop: spacing.sm }]}>{displayTodayCount}/{dailyGoal}</Text>
            <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('profile.today')}</Text>
          </View>
        </View>

        {/* Box Distribution */}
        <View style={[styles.boxDistCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
          <Text style={[typography.caption, { color: t.textTertiary }, textDirStyle]}>
            {tr('profile.boxDistributionTitle')}
          </Text>
          {totalBoxedWords === 0 ? (
            <Text style={[typography.callout, { color: t.textSecondary, marginTop: spacing.sm }, textDirStyle]}>
              {tr('profile.boxDistributionEmpty')}
            </Text>
          ) : (
            <View style={styles.boxDistList}>
              {boxDistribution.map((count, idx) => {
                const box = idx + 1;
                const ratio = totalBoxedWords > 0 ? Math.min(1, Math.max(0, count / totalBoxedWords)) : 0;
                const isStartingThisBox = startingBoxDeck === box;
                const rowContent = (
                  <>
                    <Text
                      style={[typography.footnote, styles.boxDistLabel, { color: t.textSecondary }, textDirStyle]}
                      numberOfLines={1}
                    >
                      {tr('profile.boxLabel', { box })}
                    </Text>
                    <View
                      style={[
                        styles.boxDistBarTrack,
                        {
                          backgroundColor: t.bgSubtle,
                          alignItems: isArabic && !I18nManager.isRTL ? 'flex-end' : 'flex-start',
                        },
                      ]}
                    >
                      {count > 0 && (
                        <View
                          style={[
                            styles.boxDistBarFill,
                            {
                              backgroundColor: boxBarColors[idx],
                              width: `${ratio * 100}%`,
                            },
                          ]}
                        />
                      )}
                    </View>
                    <Text
                      style={[
                        typography.footnote,
                        styles.boxDistCount,
                        {
                          color: count > 0 ? t.text : t.textMuted,
                          textAlign: isArabic && !I18nManager.isRTL ? 'left' : 'right',
                        },
                      ]}
                    >
                      {count}
                    </Text>
                    <View style={styles.boxDistChevronSlot}>
                      {count > 0 && (
                        isStartingThisBox ? (
                          <ActivityIndicator size="small" color={accent} />
                        ) : (
                          <ChevronRight
                            size={14}
                            color={t.textTertiary}
                            strokeWidth={2}
                            style={forwardChevronStyle}
                          />
                        )
                      )}
                    </View>
                  </>
                );

                if (count > 0) {
                  return (
                    <Pressable
                      key={box}
                      onPress={() => {
                        void handleStartBoxDeck(box);
                      }}
                      disabled={startingBoxDeck !== null}
                      accessibilityRole="button"
                      accessibilityLabel={tr('profile.boxRowA11y', { box, count })}
                      accessibilityHint={tr('profile.boxDeckHint')}
                      aria-busy={isStartingThisBox}
                      style={({ pressed }) => [
                        styles.boxDistRow,
                        styles.boxDistRowPressable,
                        {
                          flexDirection: rowDir,
                          backgroundColor: pressed ? t.bgSubtle : 'transparent',
                          opacity: pressed || isStartingThisBox ? 0.7 : 1,
                        },
                      ]}
                    >
                      {rowContent}
                    </Pressable>
                  );
                }

                return (
                  <View
                    key={box}
                    accessible
                    accessibilityLabel={tr('profile.boxRowA11y', { box, count })}
                    style={[styles.boxDistRow, { flexDirection: rowDir }]}
                  >
                    {rowContent}
                  </View>
                );
              })}
            </View>
          )}
          {boxDeckLoadError && (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[styles.boxDeckErrorRow, { flexDirection: rowDir }]}
            >
              <AlertCircle size={14} color={colors.danger} strokeWidth={2} />
              <Text style={[typography.footnote, { color: t.dangerText, flex: 1 }, textDirStyle]}>
                {tr('packs.loadError')}
              </Text>
            </View>
          )}
          {reviewBox1Count > 0 && (
            <Pressable
              onPress={handleReviewBox1}
              accessibilityRole="button"
              accessibilityLabel={tr('profile.reviewBox1', { count: reviewBox1Count })}
              style={({ pressed }) => [
                styles.reviewBox1Btn,
                {
                  backgroundColor: colors.accentSubtle,
                  flexDirection: rowDir,
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <RotateCcw size={15} color={accent} strokeWidth={2} />
              <Text style={[typography.subhead, { color: accent, fontWeight: '600' }, textDirStyle]}>
                {tr('profile.reviewBox1', { count: reviewBox1Count })}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Badges Showcase */}
        <View style={[styles.sectionHeaderRow, { flexDirection: rowDir }]}>
          <Text style={[typography.caption, { color: t.textTertiary }, textDirStyle]}>
            {tr('badges.title')}
          </Text>
          <Text style={[typography.footnote, { color: t.textTertiary }, textDirStyle]}>
            {tr('badges.earnedCount', { earned: earnedBadgeCount, total: badgeShowcase.length })}
          </Text>
        </View>
        <View style={[styles.badgesGrid, { flexDirection: rowDir }]}>
          {badgeShowcase.map(badge => {
            const BadgeIcon = BADGE_ICON_MAP[badge.icon] ?? Award;
            const badgeName = tr(`badges.names.${badge.id}`);
            const tagLabel = badge.display.tag ? tr(`categories.${badge.display.tag}`) : undefined;
            const condText = tr(`badges.cond.${badge.display.cond}`, {
              count: badge.display.count,
              tag: tagLabel,
            });
            const xpText = tr('badges.xpReward', { xp: badge.xpReward });
            const a11yLabel = badge.earned
              ? `${badgeName}, ${condText}, ${xpText}`
              : `${badgeName}, ${condText}, ${xpText}, ${tr('badges.locked')}`;

            return (
              <View
                key={badge.id}
                accessible
                accessibilityLabel={a11yLabel}
                style={[
                  styles.badgeCard,
                  {
                    backgroundColor: t.bgElevated,
                    borderColor: badge.earned ? accent + '45' : t.border,
                    opacity: badge.earned ? 1 : 0.48,
                  },
                ]}
              >
                <View style={[styles.badgeCardTop, { flexDirection: rowDir }]}>
                  <View
                    style={[
                      styles.badgeIconWrap,
                      { backgroundColor: badge.earned ? accent + '18' : t.bgSubtle },
                    ]}
                  >
                    <BadgeIcon
                      size={16}
                      color={badge.earned ? accent : t.textMuted}
                      strokeWidth={1.8}
                    />
                  </View>
                  <Text
                    style={[
                      typography.footnote,
                      { color: badge.earned ? accent : t.textTertiary, fontWeight: '600' },
                      textDirStyle,
                    ]}
                  >
                    {xpText}
                  </Text>
                </View>
                <Text
                  style={[
                    typography.subhead,
                    { color: badge.earned ? t.text : t.textSecondary, fontWeight: '600' },
                    textDirStyle,
                  ]}
                  numberOfLines={2}
                >
                  {badgeName}
                </Text>
                <Text
                  style={[
                    typography.footnote,
                    { color: badge.earned ? t.textSecondary : t.textTertiary },
                    textDirStyle,
                  ]}
                >
                  {condText}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Pack Progress (packs with at least one seen word) */}
        {seenPacks.length > 0 && (
          <>
            <Text
              style={[
                typography.caption,
                { color: t.textTertiary, marginTop: spacing['2xl'], marginBottom: spacing.sm },
                textDirStyle,
              ]}
            >
              {tr('profile.packProgress')}
            </Text>
            <View style={[styles.packProgressGroup, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
              {seenPacks.map((item, idx) => {
                const { packId } = item;
                const learnedText = tr('packs.learnedCount', {
                  learned: item.learned,
                  total: item.total,
                });
                const ratio = item.total > 0 ? Math.min(1, Math.max(0, item.learned / item.total)) : 0;
                const isLast = idx === seenPacks.length - 1;
                return (
                  <Pressable
                    key={packId}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}, ${learnedText}`}
                    onPress={() => router.push({ pathname: '/packs', params: { packId } })}
                    style={[
                      styles.packProgressRow,
                      {
                        borderColor: t.border,
                        borderBottomWidth: isLast ? 0 : 0.5,
                        flexDirection: rowDir,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={[styles.catHeader, { flexDirection: rowDir }]}>
                        <Text
                          style={[typography.subhead, { color: t.text, flex: 1 }, textDirStyle]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                        <Text style={[typography.footnote, { color: t.textTertiary }, textDirStyle]}>
                          {learnedText}
                        </Text>
                      </View>
                      <View style={[styles.catBar, { backgroundColor: t.bgSubtle }]}>
                        <View
                          style={[
                            styles.catBarFill,
                            {
                              backgroundColor: accent,
                              width: `${ratio * 100}%`,
                            },
                          ]}
                        />
                      </View>
                    </View>
                    <ChevronRight
                      size={14}
                      color={t.textTertiary}
                      strokeWidth={1.5}
                      style={forwardChevronStyle}
                    />
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        {/* Energy bar */}
        <View style={[styles.energyBar, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            {isPremium
              ? <Infinity size={18} color={accent} strokeWidth={1.8} />
              : <Zap size={18} color={colors.warning} strokeWidth={1.8} />}
            <Text style={[typography.headline, { color: t.text }]}>
              {isPremium ? tr('profile.unlimited') : `${energyLevel}/30`}
            </Text>
            <Text style={[typography.callout, { color: t.textTertiary }]}>{tr('profile.energy')}</Text>
          </View>
          {!isPremium && (
            <Pressable
              style={[styles.upgradeChip, { backgroundColor: colors.accentSubtle }]}
              onPress={() => router.push('/paywall')}
            >
              <Crown size={12} color={accent} strokeWidth={2} />
              <Text style={[typography.subhead, { color: accent, fontWeight: '600' }]}>{tr('profile.upgrade')}</Text>
            </Pressable>
          )}
        </View>

        {/* Shareable progress summary (plain text, no image) */}
        <View style={[styles.summaryCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
          <Text style={[typography.caption, { color: t.textTertiary }]}>{tr('profile.summaryTitle')}</Text>
          <Text
            style={[
              typography.callout,
              { color: t.textSecondary, marginTop: spacing.sm },
              language === 'ar' ? { writingDirection: 'rtl' } : undefined,
            ]}
            selectable
          >
            {summaryText}
          </Text>
          <View style={styles.summaryActions}>
            <Pressable
              style={[styles.upgradeChip, { backgroundColor: colors.accentSubtle }]}
              onPress={handleShareSummary}
              accessibilityRole="button"
            >
              {isWeb
                ? <Copy size={12} color={accent} strokeWidth={2} />
                : <Share2 size={12} color={accent} strokeWidth={2} />}
              <Text style={[typography.subhead, { color: accent, fontWeight: '600' }]}>
                {isWeb ? tr('profile.summaryCopy') : tr('profile.summaryShare')}
              </Text>
            </Pressable>
            {summaryStatus && (
              <Text
                style={[typography.footnote, { color: summaryStatus === 'failed' ? colors.danger : colors.success, flexShrink: 1 }]}
                accessibilityLiveRegion="polite"
              >
                {summaryStatus === 'copied'
                  ? tr('profile.summaryCopied')
                  : summaryStatus === 'shared'
                    ? tr('profile.summaryShared')
                    : tr('profile.summaryFailed')}
              </Text>
            )}
          </View>
        </View>

        {/* Category Progress */}
        {categoryProgress.length > 0 && (
          <>
            <Text style={[typography.caption, { color: t.textTertiary, marginTop: spacing['3xl'], marginBottom: spacing.lg }, textDirStyle]}>
              {tr('profile.masteryByCategory')}
            </Text>
            {categoryProgress.map(cat => {
              const catTitle = i18n.exists('categories.' + cat.id) ? tr('categories.' + cat.id) : cat.name[termLang];
              const countsText = tr('profile.categoryProgressCounts', {
                seen: cat.seen,
                mastered: cat.mastered,
                total: cat.total,
              });
              const seenRatio = cat.total > 0 ? Math.min(1, Math.max(0, cat.seen / cat.total)) : 0;
              const masteredRatio = cat.total > 0 ? Math.min(1, Math.max(0, cat.mastered / cat.total)) : 0;
              const barAnchor = isArabic && !I18nManager.isRTL ? ({ right: 0 } as const) : ({ left: 0 } as const);
              return (
                <Pressable
                  key={cat.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${catTitle}, ${countsText}`}
                  onPress={() => handleStudyCategory(cat.id)}
                  style={({ pressed }) => [
                    styles.categoryRow,
                    { borderColor: t.border, flexDirection: rowDir, opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <View style={[styles.catDot, { backgroundColor: cat.color }]} />
                  <View style={{ flex: 1 }}>
                    <View style={[styles.catHeader, { flexDirection: rowDir, alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs }]}>
                      <Text style={[typography.subhead, { color: t.text }, textDirStyle]}>{catTitle}</Text>
                      <Text style={[typography.footnote, { color: t.textTertiary }, textDirStyle]}>
                        {countsText}
                      </Text>
                    </View>
                    <View style={[styles.catBar, { backgroundColor: t.bgSubtle }]}>
                      <View
                        style={[
                          styles.catBarLayer,
                          barAnchor,
                          {
                            backgroundColor: cat.color + '40',
                            width: `${seenRatio * 100}%`,
                            minWidth: 2,
                          },
                        ]}
                      />
                      {cat.mastered > 0 && (
                        <View
                          style={[
                            styles.catBarLayer,
                            barAnchor,
                            {
                              backgroundColor: cat.color,
                              width: `${masteredRatio * 100}%`,
                              minWidth: 2,
                            },
                          ]}
                        />
                      )}
                    </View>
                  </View>
                  <ChevronRight
                    size={14}
                    color={t.textTertiary}
                    strokeWidth={1.5}
                    style={forwardChevronStyle}
                  />
                </Pressable>
              );
            })}
          </>
        )}

        {/* ==================== HESAP AYARLARI ==================== */}
        <Text style={[typography.caption, { color: t.textTertiary, marginTop: spacing['3xl'], marginBottom: spacing.lg }]}>
          {tr('profile.accountSettings')}
        </Text>
        <View style={[styles.settingsGroup, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
          {/* Subscription — accordion */}
          <Pressable
            style={[styles.settingRow, { borderColor: t.border }]}
            onPress={() => setShowPlans(!showPlans)}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Crown size={14} color={accent} strokeWidth={1.5} />
              <Text style={[typography.body, { color: t.text }]}>{tr('profile.subscription')}</Text>
            </View>
            <View style={styles.settingValue}>
              <Text style={[typography.subhead, { color: isPremium ? accent : t.textSecondary, fontWeight: isPremium ? '600' : '500' }]}>
                {subscriptionTier === 'free' ? tr('profile.tierFree') : tr('profile.tierPremium')}
              </Text>
              <ChevronDown
                size={14}
                color={t.textTertiary}
                strokeWidth={1.5}
                style={{ transform: [{ rotate: showPlans ? '180deg' : '0deg' }] }}
              />
            </View>
          </Pressable>
          {showPlans && (
            <View style={[styles.plansContainer, { borderColor: t.border }]}>
              {([
                { id: 'free', icon: Zap, color: '#6B7280', price: '₺0', popular: false, current: true, features: ['limitedEnergy', 'basicCategories'] },
                { id: 'individual', icon: Crown, color: '#6366F1', price: '₺39,90', popular: false, current: false, features: ['unlimitedEnergy', 'allCategories', 'advancedAnalysis', 'relatedTermsMap'] },
                { id: 'duo', icon: Users, color: '#3B82F6', price: '₺59,90', popular: true, current: false, features: ['unlimitedEnergy', 'allCategories', 'advancedAnalysis', 'relatedTermsMap', 'shareWith'] },
                { id: 'family', icon: Heart, color: '#EC4899', price: '₺99,90', popular: false, current: false, features: ['unlimitedEnergy', 'allCategories', 'advancedAnalysis', 'relatedTermsMap', 'familySharing'] },
              ] as const).map((plan) => {
                const Icon = plan.icon;
                const isCurrent = plan.current && subscriptionTier === 'free';
                return (
                  <Pressable
                    key={plan.id}
                    style={[
                      styles.planCard,
                      {
                        borderColor: isCurrent ? t.textTertiary : plan.popular ? plan.color : t.border,
                        borderWidth: plan.popular || isCurrent ? 2 : 1,
                        backgroundColor: plan.popular ? plan.color + '08' : isCurrent ? t.bgSubtle : t.bg,
                      },
                    ]}
                    onPress={plan.current ? undefined : () => handleSubscribe(plan.id)}
                    disabled={!!subscribingPlan}
                  >
                    <View style={styles.planCardHeader}>
                      <View style={[styles.planIconCircle, { backgroundColor: plan.color + '15' }]}>
                        <Icon size={18} color={plan.color} strokeWidth={1.5} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                          <Text style={[typography.headline, { color: t.text }]}>
                            {tr(`paywall.${plan.id}`)}
                          </Text>
                          {plan.popular && (
                            <View style={[styles.planBadgeInline, { backgroundColor: plan.color }]}>
                              <Sparkles size={8} color="#fff" strokeWidth={2} />
                              <Text style={styles.planBadgeText}>{tr('paywall.popular')}</Text>
                            </View>
                          )}
                        </View>
                        <Text style={[typography.subhead, { color: plan.color, fontWeight: '700' }]}>
                          {plan.price}{plan.id !== 'free' && <Text style={[typography.footnote, { color: t.textTertiary }]}>{tr('paywall.perMonth')}</Text>}
                        </Text>
                      </View>
                      {isCurrent ? (
                        <View style={[styles.planSelectBtn, { backgroundColor: t.textTertiary }]}>
                          <Text style={[typography.footnote, { color: '#fff', fontWeight: '600' }]}>
                            {tr('paywall.current')}
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.planSelectBtn, { backgroundColor: plan.color, opacity: subscribingPlan === plan.id ? 0.7 : 1 }]}>
                          {subscribingPlan === plan.id ? (
                            <ActivityIndicator size="small" color="#fff" />
                          ) : (
                            <Text style={[typography.footnote, { color: '#fff', fontWeight: '600' }]}>
                              {tr('profile.upgrade')}
                            </Text>
                          )}
                        </View>
                      )}
                    </View>
                    <View style={styles.planFeatures}>
                      {plan.features.map((f) => (
                        <View key={f} style={styles.planFeatureRow}>
                          <Check size={12} color={colors.success} strokeWidth={2.5} />
                          <Text style={[{ fontSize: 12, color: t.textSecondary }]}>
                            {tr(`paywall.features.${f}`, { count: plan.id === 'duo' ? 2 : 6 })}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* Cancellation banner */}
          {cancelAtPeriodEnd && subscriptionTier !== 'free' && (
            <View style={[styles.cancelBanner, { backgroundColor: colors.warningMuted, borderColor: t.border }]}>
              <AlertCircle size={14} color={colors.warning} strokeWidth={2} />
              <Text style={[typography.footnote, { color: t.textSecondary, flex: 1 }]}>
                {tr('profile.subscriptionCancelled', { date: periodEndDate })}
              </Text>
            </View>
          )}

          {/* Cancel / Resume subscription */}
          {subscriptionTier !== 'free' && (
            <Pressable
              style={[styles.settingRow, { borderColor: t.border }]}
              onPress={cancelAtPeriodEnd ? handleResumeSubscription : handleCancelSubscription}
              disabled={cancelLoading}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <RotateCcw size={14} color={cancelAtPeriodEnd ? accent : colors.danger} strokeWidth={1.5} />
                <Text style={[typography.body, { color: cancelAtPeriodEnd ? accent : colors.danger }]}>
                  {cancelAtPeriodEnd ? tr('profile.resumeSubscription') : tr('profile.cancelSubscription')}
                </Text>
              </View>
              {cancelLoading && <ActivityIndicator size="small" color={t.textTertiary} />}
            </Pressable>
          )}

          {/* Auth section */}
          {user ? (
            <>
              <View style={[styles.settingRow, { borderColor: t.border }]}>
                <Text style={[typography.body, { color: t.text }]}>{tr('profile.account')}</Text>
                <Text style={[typography.footnote, { color: t.textTertiary }]} numberOfLines={1}>
                  {user.email}
                </Text>
              </View>

              <Pressable
                style={[styles.settingRow, { borderColor: t.border }]}
                onPress={() => setShowUsernameEdit(!showUsernameEdit)}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <AtSign size={14} color={accent} strokeWidth={1.5} />
                  <Text style={[typography.body, { color: t.text }]}>{tr('profile.username')}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Text style={[typography.subhead, { color: t.textSecondary }]}>
                    {user.user_metadata?.username || '---'}
                  </Text>
                  <ChevronRight size={14} color={t.textTertiary} strokeWidth={1.5} style={rowForwardChevronStyle} />
                </View>
              </Pressable>

              {showUsernameEdit && (
                <View style={[styles.usernameEdit, { borderColor: t.border }]}>
                  <Text style={[typography.footnote, { color: t.textTertiary, marginBottom: spacing.sm }]}>
                    {tr('profile.usernameLimit')}
                  </Text>
                  {cooldownDays !== null && cooldownDays > 0 && (
                    <View style={[styles.cooldownBanner, { backgroundColor: colors.warningMuted }]}>
                      <AlertCircle size={12} color={colors.warning} strokeWidth={2} />
                      <Text style={[typography.footnote, { color: colors.warning }]}>
                        {tr('profile.cooldown', { days: cooldownDays })}
                      </Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                    <View style={[styles.usernameInput, { backgroundColor: t.bgSubtle, borderColor: t.border, flex: 1 }]}>
                      <TextInput
                        style={[typography.body, { color: t.text, flex: 1, padding: 0 }]}
                        placeholder={tr('profile.usernamePlaceholder')}
                        placeholderTextColor={t.textMuted}
                        value={newUsername}
                        onChangeText={(v) => setNewUsername(v.toLowerCase().replace(/[^a-z0-9]/g, ''))}
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxLength={20}
                      />
                      {usernameStatus === 'checking' && <ActivityIndicator size="small" color={t.textTertiary} />}
                      {usernameStatus === 'available' && <Check size={14} color={colors.success} strokeWidth={2.5} />}
                      {usernameStatus === 'taken' && <X size={14} color={colors.danger} strokeWidth={2.5} />}
                    </View>
                    <Pressable
                      style={[styles.usernameBtn, {
                        backgroundColor: usernameStatus === 'available' ? accent : t.bgSubtle,
                        opacity: usernameStatus === 'available' && !usernameLoading ? 1 : 0.5,
                      }]}
                      onPress={handleChangeUsername}
                      disabled={usernameStatus !== 'available' || usernameLoading}
                    >
                      {usernameLoading
                        ? <ActivityIndicator size="small" color="#fff" />
                        : <Check size={16} color={usernameStatus === 'available' ? '#fff' : t.textMuted} strokeWidth={2} />}
                    </Pressable>
                  </View>
                  {usernameMsg ? (
                    <Text style={[typography.footnote, {
                      color: usernameSuccess ? colors.success : colors.danger,
                      marginTop: spacing.xs,
                    }]}>
                      {usernameMsg}
                    </Text>
                  ) : null}
                </View>
              )}

              <Pressable
                style={styles.settingRow}
                onPress={signOut}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <LogOut size={14} color={colors.danger} strokeWidth={1.5} />
                  <Text style={[typography.body, { color: colors.danger }]}>{tr('profile.signOut')}</Text>
                </View>
              </Pressable>

              <Pressable
                style={styles.settingRow}
                disabled={deleting}
                onPress={() => {
                  Alert.alert(
                    tr('profile.deleteAccount'),
                    tr('profile.deleteAccountConfirm'),
                    [
                      { text: tr('common.cancel'), style: 'cancel' },
                      {
                        text: tr('profile.deleteAccount'),
                        style: 'destructive',
                        onPress: async () => {
                          setDeleting(true);
                          const { error } = await deleteAccount();
                          setDeleting(false);
                          if (error) Alert.alert(tr('common.error'), error.message);
                        },
                      },
                    ]
                  );
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <X size={14} color={colors.danger} strokeWidth={1.5} />
                  <Text style={[typography.body, { color: colors.danger }]}>
                    {deleting ? tr('common.loading') : tr('profile.deleteAccount')}
                  </Text>
                </View>
              </Pressable>
            </>
          ) : (
            <Pressable
              style={styles.settingRow}
              onPress={() => router.push({ pathname: '/(auth)/login', params: { mode: 'signup' } })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <LogIn size={14} color={accent} strokeWidth={1.5} />
                <Text style={[typography.body, { color: t.text }]}>{tr('profile.signUpToSync')}</Text>
              </View>
              <ChevronRight size={14} color={t.textTertiary} strokeWidth={1.5} style={rowForwardChevronStyle} />
            </Pressable>
          )}
        </View>

        {/* ==================== UYGULAMA AYARLARI ==================== */}
        <Text style={[typography.caption, { color: t.textTertiary, marginTop: spacing['3xl'], marginBottom: spacing.lg }, textDirStyle]}>
          {tr('profile.appSettings')}
        </Text>
        <View style={[styles.settingsGroup, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
          <Pressable
            style={[styles.settingRow, { borderColor: t.border, flexDirection: rowDir }]}
            onPress={() => { setShowLangPicker(!showLangPicker); setShowThemePicker(false); }}
            accessibilityRole="button"
            aria-expanded={showLangPicker}
          >
            <View style={[styles.settingLabelGroup, { flexDirection: rowDir }]}>
              <Globe size={14} color={accent} strokeWidth={1.5} />
              <Text style={[typography.body, { color: t.text }, textDirStyle]}>{tr('profile.language')}</Text>
            </View>
            <View style={[styles.settingValue, { flexDirection: rowDir }]}>
              <Text style={[typography.subhead, { color: t.textSecondary }, textDirStyle]}>
                {languageOptions.find(l => l.code === i18n.language)?.label ?? i18n.language}
              </Text>
              <ChevronRight
                size={14}
                color={t.textTertiary}
                strokeWidth={1.5}
                style={{ transform: [{ rotate: showLangPicker ? '90deg' : '0deg' }] }}
              />
            </View>
          </Pressable>
          {showLangPicker && (
            <View
              style={[styles.pickerList, { borderColor: t.border }]}
              accessibilityRole="radiogroup"
              accessibilityLabel={tr('profile.language')}
            >
              {languageOptions.map(opt => {
                const active = i18n.language === opt.code;
                return (
                  <Pressable
                    key={opt.code}
                    style={[styles.pickerItem, { backgroundColor: active ? accent + '12' : 'transparent' }]}
                    onPress={() => handleLanguageSelect(opt.code)}
                    accessibilityRole="radio"
                    aria-checked={active}
                  >
                    <Text style={[typography.subhead, { color: t.textTertiary, width: 28 }]}>{opt.flag}</Text>
                    <Text style={[typography.body, { color: t.text, flex: 1, textAlign: 'left' }]}>{opt.label}</Text>
                    {active && <Check size={14} color={accent} strokeWidth={2.5} />}
                  </Pressable>
                );
              })}
            </View>
          )}

          <Pressable
            style={[styles.settingRow, { borderColor: t.border, flexDirection: rowDir }]}
            onPress={() => { setShowThemePicker(!showThemePicker); setShowLangPicker(false); }}
            accessibilityRole="button"
            aria-expanded={showThemePicker}
          >
            <View style={[styles.settingLabelGroup, { flexDirection: rowDir }]}>
              <ThemeIcon size={14} color={accent} strokeWidth={1.5} />
              <Text style={[typography.body, { color: t.text }, textDirStyle]}>{tr('profile.theme')}</Text>
            </View>
            <View style={[styles.settingValue, { flexDirection: rowDir }]}>
              <Text style={[typography.subhead, { color: t.textSecondary }, textDirStyle]}>
                {tr(`profile.theme${themeMode.charAt(0).toUpperCase() + themeMode.slice(1)}`)}
              </Text>
              <ChevronRight
                size={14}
                color={t.textTertiary}
                strokeWidth={1.5}
                style={{ transform: [{ rotate: showThemePicker ? '90deg' : '0deg' }] }}
              />
            </View>
          </Pressable>
          {showThemePicker && (
            <View
              style={[styles.pickerList, { borderColor: t.border }]}
              accessibilityRole="radiogroup"
              accessibilityLabel={tr('profile.theme')}
            >
              {themeOptions.map(opt => {
                const active = themeMode === opt.mode;
                return (
                  <Pressable
                    key={opt.mode}
                    style={[styles.pickerItem, { backgroundColor: active ? accent + '12' : 'transparent' }]}
                    onPress={() => handleThemeSelect(opt.mode)}
                    accessibilityRole="radio"
                    aria-checked={active}
                  >
                    <opt.Icon size={16} color={active ? accent : t.textTertiary} strokeWidth={1.5} />
                    <Text style={[typography.body, { color: t.text, flex: 1 }]}>{opt.label}</Text>
                    {active && <Check size={14} color={accent} strokeWidth={2.5} />}
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* Daily goal selector (10 / 20 / 30 / 50 cards) */}
          <View style={[styles.settingSegmentBlock, { borderColor: t.border }]}>
            <View style={[styles.settingSegmentHeader, { flexDirection: rowDir }]}>
              <View style={[styles.settingLabelGroup, { flexDirection: rowDir }]}>
                <Target size={14} color={accent} strokeWidth={1.5} />
                <Text style={[typography.body, { color: t.text }, textDirStyle]}>
                  {tr('profile.dailyGoal')}
                </Text>
              </View>
              <Text style={[typography.subhead, { color: t.textSecondary }, textDirStyle]}>
                {tr('profile.dailyGoalCards', { count: dailyGoal })}
              </Text>
            </View>
            <View
              style={[styles.segmentGroup, { flexDirection: rowDir, backgroundColor: t.bgSubtle }]}
              accessibilityRole="radiogroup"
              accessibilityLabel={tr('profile.dailyGoal')}
            >
              {DAILY_GOAL_OPTIONS.map(goal => {
                const active = dailyGoal === goal;
                return (
                  <Pressable
                    key={goal}
                    onPress={() => setDailyGoal(goal)}
                    accessibilityRole="radio"
                    accessibilityLabel={tr('profile.dailyGoalCards', { count: goal })}
                    aria-checked={active}
                    style={[
                      styles.segmentOption,
                      active && { backgroundColor: t.bgElevated, borderColor: accent },
                    ]}
                  >
                    <Text
                      style={[
                        typography.subhead,
                        { color: active ? accent : t.textSecondary, fontWeight: active ? '600' : '500' },
                      ]}
                    >
                      {goal}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Speech rate selector (existing SpeechRate values) */}
          <View style={[styles.settingSegmentBlock, { borderColor: t.border }]}>
            <View style={[styles.settingSegmentHeader, { flexDirection: rowDir }]}>
              <View style={[styles.settingLabelGroup, { flexDirection: rowDir }]}>
                <Volume2 size={14} color={accent} strokeWidth={1.5} />
                <Text style={[typography.body, { color: t.text }, textDirStyle]}>
                  {tr('speech.rateLabel')}
                </Text>
              </View>
              <Text style={[typography.subhead, { color: t.textSecondary }, textDirStyle]}>
                {tr(speechRate === 'slow' ? 'speech.rateSlow' : 'speech.rateNormal')}
              </Text>
            </View>
            <View
              style={[styles.segmentGroup, { flexDirection: rowDir, backgroundColor: t.bgSubtle }]}
              accessibilityRole="radiogroup"
              accessibilityLabel={tr('speech.rateLabel')}
            >
              {SPEECH_RATES.map(rate => {
                const active = speechRate === rate;
                const label = tr(rate === 'slow' ? 'speech.rateSlow' : 'speech.rateNormal');
                return (
                  <Pressable
                    key={rate}
                    onPress={() => setSpeechRate(rate)}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    aria-checked={active}
                    style={[
                      styles.segmentOption,
                      active && { backgroundColor: t.bgElevated, borderColor: accent },
                    ]}
                  >
                    <Text
                      style={[
                        typography.subhead,
                        { color: active ? accent : t.textSecondary, fontWeight: active ? '600' : '500' },
                        textDirStyle,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.settingRow, { flexDirection: rowDir, borderBottomWidth: 0 }]}>
            <Text style={[typography.body, { color: t.text }, textDirStyle]}>{tr('profile.version')}</Text>
            <Text style={[typography.subhead, { color: t.textTertiary }]}>1.0.0</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.xl, paddingBottom: spacing['6xl'], maxWidth: 800, alignSelf: 'center' as const, width: '100%' as any },
  levelCard: {
    marginTop: spacing['2xl'],
    padding: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 0.5,
  },
  levelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginBottom: spacing.lg,
  },
  levelBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  levelBar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  levelBarFill: { height: '100%', borderRadius: 2, minWidth: 2 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  statCard: {
    flex: 1,
    minWidth: '45%',
    alignItems: 'center',
    paddingVertical: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 0.5,
  },
  boxDistCard: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 0.5,
  },
  boxDistList: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  boxDistRow: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  boxDistRowPressable: {
    minHeight: 44,
    borderRadius: radius.md,
  },
  boxDistChevronSlot: {
    width: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxDistLabel: {
    width: 78,
  },
  boxDistBarTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  boxDistBarFill: {
    height: '100%',
    borderRadius: 4,
    minWidth: 4,
  },
  boxDistCount: {
    minWidth: 36,
    fontWeight: '600',
  },
  boxDeckErrorRow: {
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  reviewBox1Btn: {
    minHeight: 44,
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  sectionHeaderRow: {
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing['2xl'],
    marginBottom: spacing.sm,
  },
  badgesGrid: {
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  badgeCard: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 145,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 0.5,
    gap: spacing.xs,
  },
  badgeCardTop: {
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  badgeIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  packProgressGroup: {
    borderRadius: radius.lg,
    borderWidth: 0.5,
    overflow: 'hidden',
  },
  packProgressRow: {
    alignItems: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  energyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 0.5,
    marginTop: spacing.md,
  },
  upgradeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
  },
  summaryCard: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 0.5,
    marginTop: spacing.md,
  },
  summaryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.lg,
    borderBottomWidth: 0.5,
    gap: spacing.md,
  },
  catDot: { width: 8, height: 8, borderRadius: 4 },
  catHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  catBar: { height: 3, borderRadius: 2, overflow: 'hidden', position: 'relative' },
  catBarFill: { height: '100%', borderRadius: 2, minWidth: 2 },
  catBarLayer: { position: 'absolute', top: 0, bottom: 0, borderRadius: 2 },
  settingsGroup: { borderRadius: radius.lg, borderWidth: 0.5, overflow: 'hidden' },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.lg,
    borderBottomWidth: 0.5,
  },
  settingLabelGroup: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  settingValue: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  settingSegmentBlock: {
    padding: spacing.lg,
    borderBottomWidth: 0.5,
    gap: spacing.md,
  },
  settingSegmentHeader: {
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  segmentGroup: {
    padding: 3,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  segmentOption: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  cancelBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.lg,
    borderBottomWidth: 0.5,
  },
  usernameEdit: {
    padding: spacing.lg,
    borderBottomWidth: 0.5,
  },
  cooldownBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
    marginBottom: spacing.sm,
  },
  usernameInput: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
    borderRadius: radius.md,
    borderWidth: 0.5,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  usernameBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerList: {
    borderBottomWidth: 0.5,
    paddingVertical: spacing.xs,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.sm,
    marginHorizontal: spacing.sm,
    writingDirection: 'ltr',
  } as any,
  plansContainer: {
    gap: spacing.sm,
    padding: spacing.md,
    borderBottomWidth: 0.5,
  },
  planCard: {
    borderRadius: radius.md,
    padding: spacing.md,
    overflow: 'hidden',
  },
  planCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  planBadgeInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  planBadgeText: {
    color: '#fff',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  planIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  planSelectBtn: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  planFeatures: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 0.5,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  planFeatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    width: '48%',
  },
});
