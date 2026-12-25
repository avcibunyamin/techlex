import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, ScrollView, Pressable, TextInput, FlatList, I18nManager, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, X, ChevronRight, ArrowUpRight, Shuffle, Check, BookOpen, Bookmark, BookmarkCheck, Target } from 'lucide-react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAppStore, MIN_SCOPED_QUIZ_SIZE } from '@/lib/store';
import { useTheme } from '@/lib/useTheme';
import { colors, spacing, radius, typography } from '@/constants/theme';
import { categories, Category, getAllTags, findCategoryById, getDescendantIds, findParentCategory } from '@/data/categories';
import { packIdOfTerm } from '@/data/packs';
import { Term, Language, getTermLanguage } from '@/types';
import { toLocaleUpper } from '@/lib/text-utils';
import { tokenizeQuery } from '@/lib/pack-filter';
import {
  SAVED_WORDS_PREVIEW_LIMIT,
  buildStudyDeckPlan,
  getFailedBookmarkPackIds,
  getUnloadedBookmarkPackIds,
  resolveSavedWordsSection,
} from '@/lib/bookmarks';
import {
  GLOBAL_SEARCH_DEBOUNCE_MS,
  GLOBAL_SEARCH_LIMIT,
  GLOBAL_SEARCH_PACK_BATCH_SIZE,
  getUnloadedPackIds,
  loadSearchPacksInBatches,
  searchGlobalTerms,
  shouldLoadPacksForQuery,
  type GlobalSearchItem,
  type GlobalSearchSource,
} from '@/lib/global-search';
import {
  computeCategoryNodeStats,
  evaluateCategoryQuizSelection,
  type CategoryNodeStats,
} from '@/lib/category-quiz';
import {
  resolveSavedStudyLaunchOutcome,
  safeEnsureSavedStudyPacks,
  shouldResetExhaustedSearchPacks,
  shouldStartSearchPackLoad,
} from '@/lib/explore-saved-study';

function CategoryCheckbox({
  category,
  depth,
  selectedIds,
  onToggle,
  statsMap,
  rowDir,
  shouldMirror,
  textDirStyle,
  t,
  accent,
  tr,
}: {
  category: Category;
  depth: number;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  statsMap: Record<string, CategoryNodeStats>;
  rowDir: 'row' | 'row-reverse';
  shouldMirror: boolean;
  textDirStyle?: { writingDirection: 'rtl'; textAlign: 'right' };
  t: ReturnType<typeof useTheme>['colors'];
  accent: string;
  tr: (key: string, opts?: any) => string;
}) {
  const [expanded, setExpanded] = useState(depth === 0);
  const hasSubs = category.subcategories && category.subcategories.length > 0;
  const isSelected = selectedIds.has(category.id);
  const stats = statsMap[category.id] ?? { learned: 0, total: 0 };
  const isComplete = stats.total > 0 && stats.learned === stats.total;
  const hasProgress = stats.learned > 0;
  const isRTL = shouldMirror || I18nManager.isRTL;
  const categoryLabel = tr('categories.' + category.id);

  return (
    <View style={depth > 0 ? (shouldMirror ? { marginRight: spacing.xl } : { marginLeft: spacing.xl }) : undefined}>
      <View style={[styles.nodeRow, { borderColor: t.border, flexDirection: rowDir }]}>
        {depth > 0 && (
          <View
            style={[
              styles.treeLine,
              shouldMirror ? styles.treeLineRtl : styles.treeLineLtr,
              { backgroundColor: t.border },
            ]}
          />
        )}

        <Pressable
          style={[styles.nodeRowMain, { flexDirection: rowDir }]}
          onPress={() => onToggle(category.id)}
          accessibilityRole="checkbox"
          aria-checked={isSelected}
          accessibilityLabel={categoryLabel}
        >
          <View style={[
            styles.checkbox,
            {
              borderColor: isSelected ? accent : t.textTertiary,
              backgroundColor: isSelected ? accent : 'transparent',
            },
          ]}>
            {isSelected && <Check size={10} color="#fff" strokeWidth={3} />}
          </View>

          <View style={[styles.nodeDot, { backgroundColor: category.color }]} />
          <Text style={[
            depth === 0 ? typography.headline : typography.subhead,
            { color: t.text, flex: 1 },
            textDirStyle,
          ]}>
            {categoryLabel}
          </Text>
          <View
            style={[
              styles.catProgressBadge,
              {
                backgroundColor: isComplete
                  ? colors.successMuted
                  : hasProgress
                    ? colors.accentMuted
                    : t.bgSubtle,
                borderColor: isComplete
                  ? colors.success + '40'
                  : hasProgress
                    ? accent + '40'
                    : t.border,
              },
            ]}
            accessibilityLabel={tr('explore.categoryProgressA11y', {
              learned: stats.learned,
              total: stats.total,
            })}
          >
            <Text
              style={[
                typography.footnote,
                {
                  color: isComplete ? t.successText : hasProgress ? accent : t.textTertiary,
                  fontWeight: '600',
                  writingDirection: 'ltr',
                },
              ]}
            >
              {stats.learned}/{stats.total}
            </Text>
          </View>
        </Pressable>

        {hasSubs && (
          <Pressable
            onPress={() => setExpanded((prev) => !prev)}
            style={styles.expandBtn}
            accessibilityRole="button"
            aria-expanded={expanded}
            accessibilityLabel={tr('explore.toggleSubcategories', { category: categoryLabel })}
          >
            <ChevronRight
              size={14}
              color={t.textTertiary}
              strokeWidth={1.5}
              style={{ transform: [{ rotate: expanded ? '90deg' : isRTL ? '180deg' : '0deg' }] }}
            />
          </Pressable>
        )}
      </View>
      {expanded && hasSubs && category.subcategories!.map((sub: Category) => (
        <CategoryCheckbox
          key={sub.id}
          category={sub}
          depth={depth + 1}
          selectedIds={selectedIds}
          onToggle={onToggle}
          statsMap={statsMap}
          rowDir={rowDir}
          shouldMirror={shouldMirror}
          textDirStyle={textDirStyle}
          t={t}
          accent={accent}
          tr={tr}
        />
      ))}
    </View>
  );
}

export default function ExploreScreen() {
  const { colors: t, accent } = useTheme();
  const router = useRouter();
  const { t: tr, i18n } = useTranslation();
  const {
    terms,
    language,
    selectedTags,
    setSelectedTags,
    packs,
    packsLoaded,
    activePackId,
    ensurePacks,
    getTermById,
    getPackTerms,
    getPackProgress,
    progress,
    bookmarkedIds,
    toggleBookmark,
    countScopedQuizReady,
    setQuizScope,
    setReviewMode,
    setStudyDeck,
  } = useAppStore();
  const bookmarkedIdSet = useMemo(() => new Set(bookmarkedIds), [bookmarkedIds]);
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isLoadingPacks, setIsLoadingPacks] = useState(false);
  const [searchPacksFailed, setSearchPacksFailed] = useState(false);
  const [savedPacksFailed, setSavedPacksFailed] = useState(false);
  const [isStartingSavedStudy, setIsStartingSavedStudy] = useState(false);
  const [savedStudyError, setSavedStudyError] = useState<string | null>(null);
  const [showAllSaved, setShowAllSaved] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const exhaustedPackIdsRef = useRef<Set<string>>(new Set());
  const requestedBookmarkPacksRef = useRef<Set<string>>(new Set());
  const startingSavedStudyRef = useRef(false);
  const savedStudyRunIdRef = useRef(0);
  const focusedRef = useRef(false);
  const mountedRef = useRef(true);
  const loadRunIdRef = useRef(0);
  const shuffleSeqRef = useRef(0);

  useEffect(() => () => {
    mountedRef.current = false;
  }, []);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      if (shouldResetExhaustedSearchPacks('focus')) {
        exhaustedPackIdsRef.current.clear();
      }
      setFocusTick((n) => n + 1);
      return () => {
        focusedRef.current = false;
        savedStudyRunIdRef.current += 1;
        startingSavedStudyRef.current = false;
        loadRunIdRef.current += 1;
        if (mountedRef.current) {
          setIsStartingSavedStudy(false);
          setIsLoadingPacks(false);
        }
      };
    }, [])
  );

  useEffect(() => {
    if (bookmarkedIds.length === 0 && savedStudyError) {
      setSavedStudyError(null);
    }
  }, [bookmarkedIds.length, savedStudyError]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (bookmarkedIds.length === 0) return;
    const packIdsToLoad = getUnloadedBookmarkPackIds(bookmarkedIds, {
      getTermById,
      packIdOfTerm,
      isPackLoaded: (packId) => getPackTerms(packId).length > 0,
      requestedPackIds: requestedBookmarkPacksRef.current,
    });
    if (packIdsToLoad.length === 0) return;
    setSavedPacksFailed(false);
    for (const packId of packIdsToLoad) {
      requestedBookmarkPacksRef.current.add(packId);
    }
    const clearFailedPacks = (ok: boolean) => {
      if (!mountedRef.current) return;
      const failedIds = getFailedBookmarkPackIds(
        packIdsToLoad,
        ok,
        (packId) => getPackTerms(packId).length > 0
      );
      for (const packId of failedIds) {
        requestedBookmarkPacksRef.current.delete(packId);
      }
      setSavedPacksFailed(failedIds.length > 0);
    };
    void ensurePacks(packIdsToLoad).then(clearFailedPacks, () => clearFailedPacks(false));
  }, [bookmarkedIds, focusTick, getTermById, getPackTerms, ensurePacks]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const savedWordsView = useMemo(
    () =>
      resolveSavedWordsSection(bookmarkedIds, {
        getTermById,
        packIdOfTerm,
        isPackLoaded: (packId) => getPackTerms(packId).length > 0,
        showAll: showAllSaved,
        previewLimit: SAVED_WORDS_PREVIEW_LIMIT,
      }),
    [bookmarkedIds, getTermById, getPackTerms, showAllSaved, terms, packsLoaded]
  );

  useEffect(() => {
    if (savedWordsView.totalCount <= SAVED_WORDS_PREVIEW_LIMIT && showAllSaved) {
      setShowAllSaved(false);
    }
  }, [savedWordsView.totalCount, showAllSaved]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const savedStudyPlan = useMemo(
    () =>
      buildStudyDeckPlan(bookmarkedIds, {
        getTermById,
        packIdOfTerm,
        isPackLoaded: (packId) => getPackTerms(packId).length > 0,
      }),
    [bookmarkedIds, getTermById, getPackTerms, terms, packsLoaded]
  );
  const canStudySaved = savedStudyPlan.canStart && !isStartingSavedStudy;

  const handleStudySaved = useCallback(async () => {
    if (startingSavedStudyRef.current) return;
    setSavedStudyError(null);
    const latestIds = useAppStore.getState().bookmarkedIds;
    if (latestIds.length === 0) return;

    const initialPlan = buildStudyDeckPlan(latestIds, {
      getTermById,
      packIdOfTerm,
      isPackLoaded: (packId) => getPackTerms(packId).length > 0,
    });
    if (!initialPlan.canStart) return;

    const runId = ++savedStudyRunIdRef.current;
    startingSavedStudyRef.current = true;
    setIsStartingSavedStudy(true);
    try {
      const packsOk = initialPlan.needsPackLoad
        ? await safeEnsureSavedStudyPacks(ensurePacks, initialPlan.packIdsToLoad)
        : true;

      const finalPlan = buildStudyDeckPlan(useAppStore.getState().bookmarkedIds, {
        getTermById,
        packIdOfTerm,
        isPackLoaded: (packId) => getPackTerms(packId).length > 0,
      });

      const outcome = resolveSavedStudyLaunchOutcome({
        isMounted: mountedRef.current,
        isFocused: focusedRef.current,
        isCurrentRun: savedStudyRunIdRef.current === runId,
        packsLoaded: packsOk && !finalPlan.needsPackLoad,
        resolvedTermCount: finalPlan.terms.length,
      });

      if (outcome === 'ignore') return;
      if (outcome === 'error') {
        setSavedStudyError(tr('packs.loadError'));
        return;
      }

      setReviewMode(false);
      setStudyDeck({ terms: finalPlan.terms, label: tr('explore.savedTitle') });
      router.navigate('/(tabs)/learn' as unknown as Parameters<typeof router.navigate>[0]);
    } finally {
      if (savedStudyRunIdRef.current === runId) {
        startingSavedStudyRef.current = false;
        if (mountedRef.current) {
          setIsStartingSavedStudy(false);
        }
      }
    }
  }, [ensurePacks, getPackTerms, getTermById, router, setReviewMode, setStudyDeck, tr]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const savedQuizReadyCount = useMemo(
    () => countScopedQuizReady(bookmarkedIds),
    [countScopedQuizReady, bookmarkedIds, progress, terms, packsLoaded]
  );
  const canQuizSaved = savedQuizReadyCount >= MIN_SCOPED_QUIZ_SIZE;

  const handleQuizSaved = useCallback(() => {
    if (countScopedQuizReady(bookmarkedIds) < MIN_SCOPED_QUIZ_SIZE) return;
    setQuizScope({ ids: bookmarkedIds, label: tr('explore.savedTitle') });
    router.navigate('/(tabs)/quiz' as unknown as Parameters<typeof router.navigate>[0]);
  }, [bookmarkedIds, countScopedQuizReady, setQuizScope, tr, router]);

  useEffect(() => {
    if (shouldResetExhaustedSearchPacks('queryChange', queryInput)) {
      exhaustedPackIdsRef.current.clear();
      setDebouncedQuery('');
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery(queryInput);
    }, GLOBAL_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [queryInput]);

  const isArabic = language === 'ar';
  const shouldMirror = isArabic && !I18nManager.isRTL;
  const rowDir = shouldMirror ? ('row-reverse' as const) : ('row' as const);
  const textDirStyle = isArabic
    ? ({ writingDirection: 'rtl' as const, textAlign: 'right' as const })
    : undefined;
  const wordDirStyle = isArabic
    ? ({ writingDirection: 'ltr' as const, textAlign: 'right' as const })
    : undefined;

  const featuredPack = useMemo(
    () => packs.find(p => p.id === activePackId && getPackProgress(p.id).loaded > 0) ?? packs[0] ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [packs, activePackId, progress, packsLoaded]
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const featuredProgress = useMemo(
    () => (featuredPack ? getPackProgress(featuredPack.id) : null),
    [featuredPack, progress, packsLoaded]
  );

  const selectedSet = useMemo(() => new Set(selectedTags), [selectedTags]);

  const categoryStats = useMemo(
    () => computeCategoryNodeStats(categories, terms, progress),
    [terms, progress]
  );

  const categoryQuiz = useMemo(
    () =>
      evaluateCategoryQuizSelection(
        selectedTags,
        categories,
        terms,
        progress,
        MIN_SCOPED_QUIZ_SIZE
      ),
    [selectedTags, terms, progress]
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selectedQuizReadyCount = useMemo(
    () => countScopedQuizReady(categoryQuiz.termIds),
    [countScopedQuizReady, categoryQuiz.termIds, progress, terms]
  );
  const canQuizSelected =
    selectedTags.length > 0 && selectedQuizReadyCount >= MIN_SCOPED_QUIZ_SIZE;

  const selectedQuizHint = useMemo(() => {
    if (selectedTags.length === 0) {
      return tr('explore.selectedQuizSelectHint');
    }
    if (selectedQuizReadyCount < MIN_SCOPED_QUIZ_SIZE) {
      return tr('explore.selectedQuizNeedMore', {
        ready: selectedQuizReadyCount,
        count: MIN_SCOPED_QUIZ_SIZE,
      });
    }
    return null;
  }, [selectedTags.length, selectedQuizReadyCount, tr]);

  const handleQuizSelected = useCallback(() => {
    if (selectedTags.length === 0) return;
    if (countScopedQuizReady(categoryQuiz.termIds) < MIN_SCOPED_QUIZ_SIZE) return;
    const label =
      selectedTags.length === 1 && i18n.exists(`categories.${selectedTags[0]}`)
        ? tr(`categories.${selectedTags[0]}`)
        : tr('explore.selectedQuizScope', { count: selectedTags.length });
    setQuizScope({ ids: categoryQuiz.termIds, label });
    router.navigate('/(tabs)/quiz' as unknown as Parameters<typeof router.navigate>[0]);
  }, [selectedTags, categoryQuiz.termIds, countScopedQuizReady, i18n, tr, setQuizScope, router]);

  const handleSmartToggle = useCallback((id: string) => {
    const category = findCategoryById(id);
    if (!category) return;

    const current = new Set(selectedTags);
    const isSelected = current.has(id);
    const descendants = getDescendantIds(category);

    if (isSelected) {
      current.delete(id);
      descendants.forEach(d => current.delete(d));
    } else {
      current.add(id);
      descendants.forEach(d => current.add(d));
    }

    let parent = findParentCategory(id);
    while (parent) {
      const siblings = parent.subcategories ?? [];
      const allSiblingsSelected = siblings.every(s => current.has(s.id));
      if (allSiblingsSelected) {
        current.add(parent.id);
      } else {
        current.delete(parent.id);
      }
      parent = findParentCategory(parent.id);
    }

    setSelectedTags(Array.from(current));
  }, [selectedTags, setSelectedTags]);

  const searchSources = useMemo<GlobalSearchSource<Term>[]>(() => {
    const sources: GlobalSearchSource<Term>[] = [{ packId: null, terms }];
    for (const pack of packs) {
      const packTerms = getPackTerms(pack.id);
      if (packTerms.length > 0) {
        sources.push({ packId: pack.id, terms: packTerms });
      }
    }
    return sources;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terms, packs, packsLoaded, getPackTerms]);

  const effectiveQuery = queryInput.trim().length === 0 ? '' : debouncedQuery;
  const showSearch = useMemo(() => tokenizeQuery(effectiveQuery).length > 0, [effectiveQuery]);
  const shouldLoadPacks = useMemo(
    () => shouldLoadPacksForQuery(queryInput) && shouldLoadPacksForQuery(effectiveQuery),
    [queryInput, effectiveQuery]
  );

  useEffect(() => {
    if (!shouldLoadPacks) {
      setIsLoadingPacks(false);
      return;
    }

    const packIds = packs.map((p) => p.id);
    const isPackLoaded = (packId: string) => getPackTerms(packId).length > 0;
    const unloadedIds = getUnloadedPackIds(packIds, isPackLoaded, exhaustedPackIdsRef.current);
    if (
      !shouldStartSearchPackLoad({
        isFocused: focusedRef.current,
        shouldLoadPacks,
        unloadedPackCount: unloadedIds.length,
      })
    ) {
      setIsLoadingPacks(false);
      return;
    }

    let cancelled = false;
    const runId = ++loadRunIdRef.current;
    setIsLoadingPacks(true);
    setSearchPacksFailed(false);

    void loadSearchPacksInBatches({
      packIds,
      isPackLoaded,
      ensurePacks,
      batchSize: GLOBAL_SEARCH_PACK_BATCH_SIZE,
      exhaustedPackIds: exhaustedPackIdsRef.current,
      shouldCancel: () => cancelled || !focusedRef.current || loadRunIdRef.current !== runId,
    }).then(() => {
      if (!cancelled && loadRunIdRef.current === runId) {
        setIsLoadingPacks(false);
        setSearchPacksFailed(exhaustedPackIdsRef.current.size > 0);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [shouldLoadPacks, packs, ensurePacks, getPackTerms, focusTick]);

  // Both loads run again when focusTick changes.
  const packLoadErrorRow = (
    <View
      style={[
        styles.loadingPacksRow,
        { backgroundColor: t.bgSubtle, borderColor: t.border, flexDirection: rowDir },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Text style={[typography.footnote, { color: t.dangerText, flex: 1 }, textDirStyle]}>
        {tr('packs.loadError')}
      </Text>
      <Pressable
        onPress={() => {
          exhaustedPackIdsRef.current.clear();
          setFocusTick((n) => n + 1);
        }}
        hitSlop={12}
        accessibilityRole="button"
      >
        <Text style={[typography.footnote, { color: accent, fontWeight: '600' }]}>{tr('quiz.retry')}</Text>
      </Pressable>
    </View>
  );

  const searchResult = useMemo(
    () => searchGlobalTerms(searchSources, progress, effectiveQuery, GLOBAL_SEARCH_LIMIT),
    [searchSources, progress, effectiveQuery]
  );

  const resolveSourceLabel = useCallback(
    (item: GlobalSearchItem<Term>): string => {
      if (item.packId) {
        if (i18n.exists(`categories.${item.packId}`)) {
          return tr(`categories.${item.packId}`);
        }
        const pack = packs.find((p) => p.id === item.packId);
        return pack ? pack.title[getTermLanguage(language)] : item.packId;
      }
      const tag = item.sourceKey;
      if (tag && i18n.exists(`categories.${tag}`)) {
        return tr(`categories.${tag}`);
      }
      return toLocaleUpper(tag.replace(/-/g, ' '), language);
    },
    [i18n, tr, packs, language]
  );

  const handleClearSearch = useCallback(() => {
    if (shouldResetExhaustedSearchPacks('clear')) {
      exhaustedPackIdsRef.current.clear();
    }
    setQueryInput('');
    setDebouncedQuery('');
  }, []);

  const handleShuffle = () => {
    if (selectedTags.length === 0) {
      setSelectedTags(getAllTags());
    }
    setStudyDeck(null);
    setReviewMode(false);
    shuffleSeqRef.current += 1;
    const token = `${Date.now()}-${shuffleSeqRef.current}`;
    router.navigate(
      `/(tabs)/learn?shuffle=${encodeURIComponent(token)}` as unknown as Parameters<typeof router.navigate>[0]
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[typography.largeTitle, { color: t.text }, textDirStyle]}>{tr('explore.title')}</Text>
        <View
          style={[
            styles.searchContainer,
            { backgroundColor: t.bgElevated, borderColor: t.border, flexDirection: rowDir },
          ]}
        >
          <Search size={16} color={t.textTertiary} strokeWidth={1.8} />
          <TextInput
            style={[
              typography.body,
              styles.searchInput,
              shouldMirror ? { marginRight: spacing.md, marginLeft: 0 } : null,
              { color: t.text },
              textDirStyle,
            ]}
            placeholder={tr('explore.search')}
            placeholderTextColor={t.textMuted}
            value={queryInput}
            onChangeText={setQueryInput}
            autoCorrect={false}
            autoCapitalize="none"
          />
          {queryInput.length > 0 && (
            <Pressable
              onPress={handleClearSearch}
              accessibilityRole="button"
              accessibilityLabel={tr('packs.clearSearch')}
              hitSlop={8}
            >
              <X size={16} color={t.textTertiary} strokeWidth={1.8} />
            </Pressable>
          )}
        </View>
      </View>

      {showSearch ? (
        <FlatList
          data={searchResult.items}
          extraData={bookmarkedIds}
          keyExtractor={item => item.term.id}
          contentContainerStyle={styles.resultsList}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            isLoadingPacks ? (
              <View
                style={[
                  styles.loadingPacksRow,
                  { backgroundColor: t.bgSubtle, borderColor: t.border, flexDirection: rowDir },
                ]}
                accessibilityLiveRegion="polite"
              >
                <ActivityIndicator size="small" color={accent} />
                <Text
                  style={[typography.footnote, { color: t.textSecondary, flex: 1 }, textDirStyle]}
                  numberOfLines={1}
                >
                  {tr('explore.loadingPacks')}
                </Text>
              </View>
            ) : searchPacksFailed ? packLoadErrorRow : null
          }
          renderItem={({ item }) => {
            const isMastered = item.box !== null && item.box >= 3;
            const isLearning = item.box !== null && item.box < 3;
            const boxBg = isMastered
              ? colors.successMuted
              : isLearning
                ? colors.accentMuted
                : t.bgSubtle;
            const boxColor = isMastered
              ? colors.success
              : isLearning
                ? accent
                : t.textTertiary;
            const boxLabel =
              item.box !== null ? tr('packs.filterBox', { box: item.box }) : tr('packs.filterNew');
            const isBookmarked = bookmarkedIdSet.has(item.term.id);

            return (
              <View style={[styles.resultItem, { borderColor: t.border, flexDirection: rowDir }]}>
                <Pressable
                  style={[styles.resultItemMain, { flexDirection: rowDir }]}
                  onPress={() => router.push(`/term/${item.term.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={tr('packs.openWordDetail', { term: item.term.term })}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.headline, { color: t.text }, wordDirStyle]}>
                      {item.term.term}
                    </Text>
                    <View style={[styles.resultMetaRow, { flexDirection: rowDir }]}>
                      <View style={[styles.sourceBadge, { backgroundColor: t.bgSubtle, borderColor: t.border }]}>
                        <Text
                          style={[typography.footnote, { color: t.textSecondary }, textDirStyle]}
                          numberOfLines={1}
                        >
                          {resolveSourceLabel(item)}
                        </Text>
                      </View>
                      <View style={[styles.boxBadge, { backgroundColor: boxBg }]}>
                        <Text style={[typography.footnote, { color: boxColor, fontWeight: '600' }, textDirStyle]}>
                          {boxLabel}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[typography.callout, { color: t.textSecondary, marginTop: spacing.sm }, wordDirStyle]}
                      numberOfLines={2}
                    >
                      {item.term.translations[getTermLanguage(language)].definition}
                    </Text>
                  </View>
                  <ArrowUpRight size={16} color={t.textTertiary} strokeWidth={1.5} />
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.rowBookmarkBtn, pressed && { opacity: 0.6 }]}
                  onPress={() => toggleBookmark(item.term.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isBookmarked }}
                  {...({ 'aria-pressed': isBookmarked } as object)}
                  accessibilityLabel={tr(isBookmarked ? 'term.unbookmarkTerm' : 'term.bookmarkTerm', {
                    term: item.term.term,
                  })}
                >
                  {isBookmarked ? (
                    <BookmarkCheck size={18} color={accent} strokeWidth={1.8} />
                  ) : (
                    <Bookmark size={18} color={t.textSecondary} strokeWidth={1.5} />
                  )}
                </Pressable>
              </View>
            );
          }}
          ListFooterComponent={
            searchResult.hasMore ? (
              <View style={[styles.moreResultsFooter, { borderColor: t.border }]}>
                <Text style={[typography.footnote, { color: t.textTertiary, textAlign: 'center' }, textDirStyle]}>
                  {tr('explore.moreResults', {
                    limit: GLOBAL_SEARCH_LIMIT,
                    count: searchResult.hiddenCount,
                  })}
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            isLoadingPacks || searchPacksFailed ? null : (
              <View style={styles.emptySearch}>
                <Text style={[typography.body, { color: t.textTertiary }, textDirStyle]}>
                  {tr('home.noResults', { query: effectiveQuery.trim() })}
                </Text>
              </View>
            )
          }
        />
      ) : (
        <>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.mapContent}
          >
            {featuredPack && featuredProgress && (
              <View style={styles.packsSection}>
                <View style={[styles.sectionHeader, { flexDirection: rowDir }]}>
                  <Text style={[typography.caption, { color: t.textTertiary }, textDirStyle]}>
                    {tr('packs.sectionLabel')}
                  </Text>
                  <Pressable
                    onPress={() => router.push('/packs' as unknown as Parameters<typeof router.push>[0])}
                    accessibilityRole="button"
                  >
                    <Text style={[typography.caption, { color: accent }]}>
                      {tr('packs.seeAll')}
                    </Text>
                  </Pressable>
                </View>

                <View
                  style={[styles.packBanner, { backgroundColor: t.bgElevated, borderColor: t.border }]}
                >
                  <Pressable
                    style={styles.packBannerMain}
                    onPress={() => router.push('/packs' as unknown as Parameters<typeof router.push>[0])}
                    accessibilityRole="button"
                  >
                    <View style={[styles.packBannerTop, { flexDirection: rowDir }]}>
                      <Text
                        style={[typography.headline, { color: t.text, flex: 1 }, textDirStyle]}
                        numberOfLines={1}
                      >
                        {i18n.exists(`categories.${featuredPack.id}`)
                          ? tr(`categories.${featuredPack.id}`)
                          : featuredPack.title[getTermLanguage(language)]}
                      </Text>
                      <Text
                        style={[
                          typography.mono,
                          { color: featuredProgress.learned > 0 ? t.successText : t.textSecondary },
                        ]}
                      >
                        {`${featuredProgress.learned}/${featuredProgress.total}`}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.packProgressTrack,
                        { backgroundColor: t.bgSubtle, flexDirection: rowDir },
                      ]}
                    >
                      {featuredProgress.seen > 0 && (
                        <View
                          style={[
                            styles.packProgressSeen,
                            shouldMirror ? { right: 0 } : { left: 0 },
                            {
                              width: `${Math.min(Math.max((featuredProgress.seen / featuredProgress.total) * 100, 1.5), 100)}%` as `${number}%`,
                              backgroundColor: colors.accentMuted,
                            },
                          ]}
                        />
                      )}
                      {featuredProgress.learned > 0 && (
                        <View
                          style={[
                            styles.packProgressLearned,
                            {
                              width: `${Math.min(Math.max((featuredProgress.learned / featuredProgress.total) * 100, 1.5), 100)}%` as `${number}%`,
                              backgroundColor: colors.success,
                            },
                          ]}
                        />
                      )}
                    </View>
                  </Pressable>

                  <View style={[styles.packBannerBottom, { flexDirection: rowDir }]}>
                    <Text
                      style={[typography.footnote, { color: t.textTertiary, flex: 1 }, textDirStyle]}
                      numberOfLines={1}
                    >
                      {`${featuredPack.source.name} · ${featuredPack.source.license}`}
                    </Text>
                    <Pressable
                      style={[styles.packContinueBtn, { backgroundColor: accent, flexDirection: rowDir }]}
                      onPress={() => {
                        router.push(
                          `/packs?packId=${featuredPack.id}&autostart=1` as unknown as Parameters<typeof router.push>[0]
                        );
                      }}
                      accessibilityRole="button"
                    >
                      <BookOpen size={13} color={colors.dark.text} strokeWidth={2} />
                      <Text style={[typography.subhead, { color: colors.dark.text, fontWeight: '600' }]}>
                        {featuredProgress.seen > 0 ? tr('packs.continue') : tr('packs.start')}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            )}

            {savedWordsView.mode === 'empty' ? (
              <View
                style={[
                  styles.savedEmptyRow,
                  { backgroundColor: t.bgElevated, borderColor: t.border, flexDirection: rowDir },
                ]}
              >
                <Bookmark size={14} color={t.textTertiary} strokeWidth={1.8} />
                <Text
                  style={[typography.footnote, { color: t.textTertiary, flex: 1 }, textDirStyle]}
                  numberOfLines={1}
                >
                  {tr('explore.savedEmpty')}
                </Text>
              </View>
            ) : (
              <View style={styles.savedSection}>
                <View style={[styles.sectionHeader, { flexDirection: rowDir }]}>
                  <View style={[styles.savedTitleRow, { flexDirection: rowDir }]}>
                    <Text style={[typography.caption, { color: t.textTertiary }, textDirStyle]}>
                      {tr('explore.savedTitle')}
                    </Text>
                    <View style={[styles.savedCountBadge, { backgroundColor: t.bgSubtle, borderColor: t.border }]}>
                      <Text style={[typography.caption, { color: t.textSecondary }]}>
                        {savedWordsView.badgeCount}
                      </Text>
                    </View>
                  </View>
                  {savedWordsView.hasMore && (
                    <Pressable
                      onPress={() => setShowAllSaved(true)}
                      accessibilityRole="button"
                      accessibilityLabel={tr('explore.savedShowAll')}
                      hitSlop={8}
                    >
                      <Text style={[typography.caption, { color: accent }, textDirStyle]}>
                        {tr('explore.savedShowAll')}
                      </Text>
                    </Pressable>
                  )}
                </View>

                {savedWordsView.visibleTerms.length > 0 && (
                  <View style={[styles.savedCard, { backgroundColor: t.bgElevated, borderColor: t.border }]}>
                    {savedWordsView.visibleTerms.map((item, idx) => {
                      const isBookmarked = bookmarkedIdSet.has(item.id);
                      return (
                        <View
                          key={item.id}
                          style={[
                            styles.savedWordRow,
                            idx > 0 && { borderTopWidth: 0.5, borderTopColor: t.border },
                            { flexDirection: rowDir },
                          ]}
                        >
                          <Pressable
                            style={[styles.savedWordMain, { flexDirection: rowDir }]}
                            onPress={() => router.push(`/term/${item.id}`)}
                            accessibilityRole="button"
                            accessibilityLabel={tr('packs.openWordDetail', { term: item.term })}
                          >
                            <View style={{ flex: 1 }}>
                              <Text
                                style={[typography.headline, { color: t.text }, wordDirStyle]}
                                numberOfLines={1}
                              >
                                {item.term}
                              </Text>
                              <Text
                                style={[
                                  typography.footnote,
                                  { color: t.textSecondary, marginTop: 2 },
                                  wordDirStyle,
                                ]}
                                numberOfLines={1}
                              >
                                {item.translations[getTermLanguage(language)].definition}
                              </Text>
                            </View>
                            <ArrowUpRight size={15} color={t.textTertiary} strokeWidth={1.5} />
                          </Pressable>
                          <Pressable
                            style={({ pressed }) => [styles.rowBookmarkBtn, pressed && { opacity: 0.6 }]}
                            onPress={() => toggleBookmark(item.id)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: isBookmarked }}
                            {...({ 'aria-pressed': isBookmarked } as object)}
                            accessibilityLabel={tr(isBookmarked ? 'term.unbookmarkTerm' : 'term.bookmarkTerm', {
                              term: item.term,
                            })}
                          >
                            {isBookmarked ? (
                              <BookmarkCheck size={18} color={accent} strokeWidth={1.8} />
                            ) : (
                              <Bookmark size={18} color={t.textSecondary} strokeWidth={1.5} />
                            )}
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                )}

                {savedWordsView.showLoadingRow && (savedPacksFailed ? packLoadErrorRow : (
                  <View
                    style={[
                      styles.loadingPacksRow,
                      {
                        backgroundColor: t.bgSubtle,
                        borderColor: t.border,
                        flexDirection: rowDir,
                        marginBottom: 0,
                        marginTop: savedWordsView.visibleTerms.length > 0 ? spacing.sm : 0,
                      },
                    ]}
                    accessibilityLiveRegion="polite"
                  >
                    <ActivityIndicator size="small" color={accent} />
                    <Text
                      style={[typography.footnote, { color: t.textSecondary, flex: 1 }, textDirStyle]}
                      numberOfLines={1}
                    >
                      {tr('explore.loadingPacks')}
                    </Text>
                  </View>
                ))}

                {savedWordsView.showActions && (
                <View style={styles.savedQuizWrap}>
                  <View style={[styles.savedActionsRow, { flexDirection: rowDir }]}>
                    <Pressable
                      disabled={!canStudySaved}
                      onPress={() => void handleStudySaved()}
                      accessibilityRole="button"
                      aria-busy={isStartingSavedStudy}
                      style={[
                        styles.savedQuizBtn,
                        {
                          backgroundColor: canStudySaved ? accent : t.bgSubtle,
                          borderColor: canStudySaved ? accent : t.border,
                          flexDirection: rowDir,
                        },
                      ]}
                    >
                      {isStartingSavedStudy ? (
                        <ActivityIndicator size="small" color={t.textMuted} />
                      ) : (
                        <BookOpen size={15} color={canStudySaved ? colors.dark.text : t.textMuted} strokeWidth={2} />
                      )}
                      <Text
                        style={[
                          typography.subhead,
                          { color: canStudySaved ? colors.dark.text : t.textMuted, fontWeight: '600' },
                          textDirStyle,
                        ]}
                      >
                        {tr('explore.savedStudy')}
                      </Text>
                    </Pressable>

                    <Pressable
                      disabled={!canQuizSaved}
                      onPress={handleQuizSaved}
                      accessibilityRole="button"
                      style={[
                        styles.savedQuizBtn,
                        {
                          backgroundColor: canQuizSaved ? colors.accentMuted : t.bgSubtle,
                          borderColor: canQuizSaved ? accent + '50' : t.border,
                          flexDirection: rowDir,
                        },
                      ]}
                    >
                      <Target size={15} color={canQuizSaved ? accent : t.textMuted} strokeWidth={2} />
                      <Text
                        style={[
                          typography.subhead,
                          { color: canQuizSaved ? accent : t.textMuted, fontWeight: '600' },
                          textDirStyle,
                        ]}
                      >
                        {tr('explore.savedQuiz')}
                      </Text>
                    </Pressable>
                  </View>
                  {savedStudyError && (
                    <Text
                      accessibilityRole="alert"
                      accessibilityLiveRegion="polite"
                      style={[typography.footnote, { color: t.dangerText }, textDirStyle]}
                    >
                      {savedStudyError}
                    </Text>
                  )}
                  {!canQuizSaved && !savedWordsView.hasPendingPacks && (
                    <Text style={[typography.footnote, { color: t.textTertiary }, textDirStyle]}>
                      {tr('explore.savedNeedMore', { count: MIN_SCOPED_QUIZ_SIZE })}
                    </Text>
                  )}
                </View>
                )}
              </View>
            )}

            <View style={[styles.sectionHeader, { flexDirection: rowDir }]}>
              <Text style={[typography.caption, { color: t.textTertiary }]}>
                {tr('explore.knowledgeMap')}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const allIds = getAllTags();
                  const allSelected = allIds.every(id => selectedTags.includes(id));
                  setSelectedTags(allSelected ? [] : allIds);
                }}
              >
                <Text style={[typography.caption, { color: accent }]}>
                  {getAllTags().every(id => selectedTags.includes(id))
                    ? tr('common.deselectAll')
                    : tr('common.selectAll')}
                </Text>
              </Pressable>
            </View>

            <View style={styles.mapQuizWrap}>
              <Pressable
                disabled={!canQuizSelected}
                onPress={handleQuizSelected}
                accessibilityRole="button"
                style={[
                  styles.mapQuizBtn,
                  {
                    backgroundColor: canQuizSelected ? colors.accentMuted : t.bgSubtle,
                    borderColor: canQuizSelected ? accent + '50' : t.border,
                    flexDirection: rowDir,
                  },
                ]}
              >
                <Target size={15} color={canQuizSelected ? accent : t.textMuted} strokeWidth={2} />
                <Text
                  style={[
                    typography.subhead,
                    { color: canQuizSelected ? accent : t.textMuted, fontWeight: '600' },
                    textDirStyle,
                  ]}
                >
                  {tr('explore.quizSelected')}
                </Text>
              </Pressable>
              {selectedQuizHint && (
                <Text style={[typography.footnote, { color: t.textTertiary }, textDirStyle]}>
                  {selectedQuizHint}
                </Text>
              )}
            </View>

            {categories.map(cat => (
              <CategoryCheckbox
                key={cat.id}
                category={cat}
                depth={0}
                selectedIds={selectedSet}
                onToggle={handleSmartToggle}
                statsMap={categoryStats}
                rowDir={rowDir}
                shouldMirror={shouldMirror}
                textDirStyle={textDirStyle}
                t={t}
                accent={accent}
                tr={tr}
              />
            ))}
          </ScrollView>

          {/* Shuffle FAB */}
          <Animated.View
            entering={FadeInDown.duration(300)}
            style={styles.fabContainer}
          >
            <Pressable
              style={[styles.fab, { backgroundColor: accent }]}
              onPress={handleShuffle}
              accessibilityRole="button"
            >
              <Shuffle size={18} color="#fff" strokeWidth={2} />
              <Text style={[typography.headline, { color: '#fff' }]}>
                {selectedTags.length > 0
                  ? `${tr('explore.shuffle')} (${selectedTags.length})`
                  : tr('explore.shuffleAll')}
              </Text>
            </Pressable>
          </Animated.View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, maxWidth: 800, alignSelf: 'center' as const, width: '100%' as any },
  header: { padding: spacing.xl, gap: spacing.lg },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 0.5,
    paddingHorizontal: spacing.lg,
    height: 44,
  },
  searchInput: {
    flex: 1,
    marginLeft: spacing.md,
    padding: 0,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  packsSection: {
    marginBottom: spacing['2xl'],
  },
  savedEmptyRow: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 0.5,
    marginBottom: spacing['2xl'],
  },
  savedSection: {
    marginBottom: spacing['2xl'],
  },
  savedTitleRow: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  savedCountBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
    borderRadius: radius.full,
    borderWidth: 0.5,
  },
  savedCard: {
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  savedWordRow: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  savedWordMain: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
  },
  savedQuizWrap: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  savedActionsRow: {
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  savedQuizBtn: {
    flex: 1,
    minWidth: 140,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  packBanner: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  packBannerMain: {
    gap: spacing.md,
  },
  packBannerTop: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  packProgressTrack: {
    height: 6,
    borderRadius: radius.full,
    overflow: 'hidden',
    position: 'relative',
  },
  packProgressSeen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
  },
  packProgressLearned: {
    height: '100%',
    borderRadius: radius.full,
  },
  packBannerBottom: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  packContinueBtn: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  mapContent: { padding: spacing.xl, paddingTop: 0, paddingBottom: 120 },
  mapQuizWrap: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  mapQuizBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  nodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  nodeRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  expandBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  treeLine: {
    position: 'absolute',
    top: 0,
    bottom: '50%',
    width: 1,
  },
  treeLineLtr: {
    left: -spacing.md,
  },
  treeLineRtl: {
    right: -spacing.md,
  },
  catProgressBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.full,
    borderWidth: 0.5,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  nodeDot: { width: 8, height: 8, borderRadius: 4 },
  resultsList: { padding: spacing.xl, paddingTop: 0 },
  loadingPacksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 0.5,
    marginBottom: spacing.sm,
  },
  resultItem: {
    alignItems: 'center',
    borderBottomWidth: 0.5,
    gap: spacing.xs,
  },
  resultItemMain: {
    flex: 1,
    alignItems: 'flex-start',
    paddingVertical: spacing.lg,
    gap: spacing.md,
  },
  rowBookmarkBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  resultMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  sourceBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    borderWidth: 0.5,
    maxWidth: '75%' as any,
  },
  boxBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  moreResultsFooter: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 0.5,
  },
  emptySearch: {
    alignItems: 'center',
    paddingVertical: spacing['5xl'],
  },
  fabContainer: {
    position: 'absolute',
    bottom: spacing['3xl'],
    left: spacing.xl,
    right: spacing.xl,
  },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg,
    borderRadius: radius.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
  },
});
