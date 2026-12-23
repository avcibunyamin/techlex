import {
  MAX_BOOKMARKS,
  SAVED_WORDS_PREVIEW_LIMIT,
  buildSavedWordsView,
  buildStudyDeckPlan,
  getFailedBookmarkPackIds,
  getUnloadedBookmarkPackIds,
  normalizeBookmarkIds,
  resolveSavedWordsSection,
  selectBookmarkStudyDeck,
  toggleBookmarkIds,
} from './bookmarks';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

// 1. Adding new bookmark IDs prepends to the front and does not mutate the input array.
{
  const initial: string[] = ['ngsl-0002', 'ngsl-0001'];
  const snapshot = [...initial];
  const next = toggleBookmarkIds(initial, 'ngsl-0003');
  assert(
    next.join(',') === 'ngsl-0003,ngsl-0002,ngsl-0001',
    'new bookmark should be prepended to the start of the list'
  );
  assert(
    initial.join(',') === snapshot.join(','),
    'toggleBookmarkIds must not mutate the input array'
  );
}

// 2. Toggling an existing bookmark ID removes it while preserving relative order of remaining IDs.
{
  const initial = ['ngsl-0003', 'ngsl-0002', 'ngsl-0001'];
  const removedMiddle = toggleBookmarkIds(initial, 'ngsl-0002');
  assert(
    removedMiddle.join(',') === 'ngsl-0003,ngsl-0001',
    'existing middle bookmark should be removed'
  );
  const removedFirst = toggleBookmarkIds(removedMiddle, 'ngsl-0003');
  assert(
    removedFirst.join(',') === 'ngsl-0001',
    'existing front bookmark should be removed'
  );
  const removedLast = toggleBookmarkIds(removedFirst, 'ngsl-0001');
  assert(removedLast.length === 0, 'removing the only bookmark should yield an empty array');
}

// 3. Exceeding max drops the oldest bookmark(s) from the tail and respects default MAX_BOOKMARKS (500).
{
  const capped = toggleBookmarkIds(['id-3', 'id-2', 'id-1'], 'id-4', 3);
  assert(
    capped.join(',') === 'id-4,id-3,id-2',
    'adding beyond max=3 should drop the oldest item at the tail (id-1)'
  );

  const fiveHundred = Array.from({ length: MAX_BOOKMARKS }, (_, i) => `term-${i + 1}`);
  const afterOverflow = toggleBookmarkIds(fiveHundred, 'term-newest');
  assert(
    afterOverflow.length === MAX_BOOKMARKS,
    'default max should cap bookmarks at 500 entries'
  );
  assert(
    afterOverflow[0] === 'term-newest' && afterOverflow[afterOverflow.length - 1] === 'term-499',
    'newest item should be at index 0 and oldest item (term-500) should be dropped'
  );
}

// 4. normalizeBookmarkIds returns [] for non-array values.
{
  assert(normalizeBookmarkIds(null).length === 0, 'null should normalize to []');
  assert(normalizeBookmarkIds(undefined).length === 0, 'undefined should normalize to []');
  assert(normalizeBookmarkIds('ngsl-0001').length === 0, 'string should normalize to []');
  assert(normalizeBookmarkIds(42).length === 0, 'number should normalize to []');
  assert(normalizeBookmarkIds({ id: 'ngsl-0001' }).length === 0, 'object should normalize to []');
}

// 5. normalizeBookmarkIds strips empty/whitespace strings, non-strings, and duplicates, and caps at max.
{
  const dirty = ['  ngsl-0001 ', '', '   ', null, 123, 'ngsl-0002', 'ngsl-0001', 'ngsl-0003', 'ngsl-0004'];
  const cleaned = normalizeBookmarkIds(dirty, 3);
  assert(
    cleaned.join(',') === 'ngsl-0001,ngsl-0002,ngsl-0003',
    'normalizeBookmarkIds should trim, drop invalid/empty/duplicate entries, and cap at max=3'
  );
}

// 6. Toggling with blank/whitespace ID does not insert an empty entry and still normalizes the array.
{
  const res = toggleBookmarkIds(['a', 'a', 'b'], '   ', 5);
  assert(res.join(',') === 'a,b', 'blank toggle target should return normalized existing list');
}

// 7. getUnloadedBookmarkPackIds resolves deduplicated unloaded pack IDs once and skips loaded/requested packs.
{
  const loadedTerms = new Map<string, { id: string }>([['it-api', { id: 'it-api' }]]);
  const loadedPacks = new Set<string>(['nawl-1']);
  const requestedPacks = new Set<string>();
  const fakePackIdOfTerm = (id: string): string | undefined => {
    if (id.startsWith('ngsl-')) return 'ngsl-1';
    if (id.startsWith('nawl-')) return 'nawl-1';
    if (id.startsWith('bsl-')) return 'bsl-1';
    return undefined;
  };

  const firstPass = getUnloadedBookmarkPackIds(
    ['it-api', 'ngsl-0001', 'ngsl-0002', 'nawl-0999', 'bsl-0010', 'unknown-id'],
    {
      getTermById: (id) => loadedTerms.get(id),
      packIdOfTerm: fakePackIdOfTerm,
      isPackLoaded: (packId) => loadedPacks.has(packId),
      requestedPackIds: requestedPacks,
    }
  );
  assert(
    firstPass.join(',') === 'ngsl-1,bsl-1',
    'should only return unloaded, unrequested pack IDs in order without duplicates'
  );

  for (const packId of firstPass) {
    requestedPacks.add(packId);
  }
  const secondPass = getUnloadedBookmarkPackIds(
    ['it-api', 'ngsl-0001', 'ngsl-0002', 'nawl-0999', 'bsl-0010', 'unknown-id'],
    {
      getTermById: (id) => loadedTerms.get(id),
      packIdOfTerm: fakePackIdOfTerm,
      isPackLoaded: (packId) => loadedPacks.has(packId),
      requestedPackIds: requestedPacks,
    }
  );
  assert(secondPass.length === 0, 'already requested pack IDs must not be requested again');
}

// 8. buildSavedWordsView omits unfound IDs, caps preview to 5 items, and expands when showAll is true.
{
  const catalog = new Map<string, { id: string; term: string }>([
    ['w1', { id: 'w1', term: 'one' }],
    ['w2', { id: 'w2', term: 'two' }],
    ['w3', { id: 'w3', term: 'three' }],
    ['w4', { id: 'w4', term: 'four' }],
    ['w5', { id: 'w5', term: 'five' }],
    ['w6', { id: 'w6', term: 'six' }],
  ]);

  const idsWithMissing = ['w1', 'missing-1', 'w2', 'w3', 'w4', 'w5', 'missing-2', 'w6'];
  const preview = buildSavedWordsView(idsWithMissing, (id) => catalog.get(id), false);
  assert(preview.totalCount === 6, 'totalCount should count only found terms');
  assert(
    preview.visibleTerms.length === SAVED_WORDS_PREVIEW_LIMIT,
    'preview should cap visibleTerms at SAVED_WORDS_PREVIEW_LIMIT (5)'
  );
  assert(
    preview.visibleTerms.map((t) => t.id).join(',') === 'w1,w2,w3,w4,w5',
    'preview should keep bookmark order and exclude missing IDs'
  );
  assert(preview.hasMore === true, 'hasMore should be true when totalCount exceeds preview limit');

  const expanded = buildSavedWordsView(idsWithMissing, (id) => catalog.get(id), true);
  assert(expanded.visibleTerms.length === 6, 'showAll=true should return all found terms');
  assert(expanded.hasMore === false, 'hasMore should be false when showAll is true');
}

// 9. selectBookmarkStudyDeck returns an empty deck and no packs to load for empty/blank lists.
{
  const catalog = new Map<string, { id: string }>([['it-api', { id: 'it-api' }]]);
  const emptyResult = selectBookmarkStudyDeck([], {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: () => undefined,
    isPackLoaded: () => true,
  });
  assert(
    emptyResult.terms.length === 0 &&
      emptyResult.packIdsToLoad.length === 0 &&
      emptyResult.skippedCount === 0,
    'empty bookmark list should produce empty study deck'
  );

  const blankResult = selectBookmarkStudyDeck(['', '   '], {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: () => undefined,
    isPackLoaded: () => true,
  });
  assert(
    blankResult.terms.length === 0 &&
      blankResult.packIdsToLoad.length === 0 &&
      blankResult.skippedCount === 0,
    'whitespace-only bookmark list should produce empty study deck'
  );
}

// 10. selectBookmarkStudyDeck skips deleted/missing words in memory or loaded packs and deduplicates IDs.
{
  const catalog = new Map<string, { id: string }>([
    ['it-api', { id: 'it-api' }],
    ['ngsl-0001', { id: 'ngsl-0001' }],
  ]);
  const loadedPacks = new Set<string>(['ngsl-1']);
  const packIdOf = (id: string): string | undefined => (id.startsWith('ngsl-') ? 'ngsl-1' : undefined);

  const mixed = selectBookmarkStudyDeck(
    ['it-api', 'deleted-word', 'ngsl-0001', 'ngsl-9999', 'it-api'],
    {
      getTermById: (id) => catalog.get(id),
      packIdOfTerm: packIdOf,
      isPackLoaded: (packId) => loadedPacks.has(packId),
    }
  );
  assert(
    mixed.terms.map((t) => t.id).join(',') === 'it-api,ngsl-0001',
    'should keep valid terms in bookmark order without duplicates'
  );
  assert(mixed.packIdsToLoad.length === 0, 'loaded pack should not be scheduled for loading');
  assert(mixed.skippedCount === 2, 'should skip unknown ID and missing ID in loaded pack');

  const allDeleted = selectBookmarkStudyDeck(['deleted-1', 'ngsl-9999'], {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: packIdOf,
    isPackLoaded: (packId) => loadedPacks.has(packId),
  });
  assert(
    allDeleted.terms.length === 0 &&
      allDeleted.packIdsToLoad.length === 0 &&
      allDeleted.skippedCount === 2,
    'all-deleted bookmarks should yield empty deck and skippedCount=2'
  );
}

// 11. selectBookmarkStudyDeck identifies unloaded packs and resolves full deck in bookmark order once loaded.
{
  const catalog = new Map<string, { id: string }>([['it-api', { id: 'it-api' }]]);
  const loadedPacks = new Set<string>(['nawl-1']);
  const packIdOf = (id: string): string | undefined => {
    if (id.startsWith('ngsl-')) return 'ngsl-1';
    if (id.startsWith('nawl-')) return 'nawl-1';
    if (id.startsWith('bsl-')) return 'bsl-1';
    return undefined;
  };
  const bookmarks = ['it-api', 'ngsl-0001', 'ngsl-0002', 'nawl-9999', 'bsl-0010', 'gone-1'];

  const pass1 = selectBookmarkStudyDeck(bookmarks, {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: packIdOf,
    isPackLoaded: (packId) => loadedPacks.has(packId),
  });
  assert(pass1.terms.map((t) => t.id).join(',') === 'it-api', 'pass1 should include loaded IT term');
  assert(
    pass1.packIdsToLoad.join(',') === 'ngsl-1,bsl-1',
    'pass1 should collect deduplicated unloaded pack IDs'
  );
  assert(pass1.skippedCount === 2, 'pass1 should count nawl-9999 (loaded pack) and gone-1 as skipped');

  // Simulate ensurePacks(['ngsl-1', 'bsl-1']), where ngsl-0002 was deleted from the pack.
  loadedPacks.add('ngsl-1');
  loadedPacks.add('bsl-1');
  catalog.set('ngsl-0001', { id: 'ngsl-0001' });
  catalog.set('bsl-0010', { id: 'bsl-0010' });

  const pass2 = selectBookmarkStudyDeck(bookmarks, {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: packIdOf,
    isPackLoaded: (packId) => loadedPacks.has(packId),
  });
  assert(
    pass2.terms.map((t) => t.id).join(',') === 'it-api,ngsl-0001,bsl-0010',
    'pass2 should preserve bookmark order for all resolved terms'
  );
  assert(pass2.packIdsToLoad.length === 0, 'pass2 should require no further pack loads');
  assert(pass2.skippedCount === 3, 'pass2 should also count deleted ngsl-0002 as skipped');
}

// 12. buildStudyDeckPlan collapses duplicate IDs into one card in first-seen order without mutating input.
{
  const catalog = new Map<string, { id: string }>([
    ['it-api', { id: 'it-api' }],
    ['ngsl-0001', { id: 'ngsl-0001' }],
  ]);
  const input = ['it-api', ' it-api ', 'ngsl-0001', 'it-api', 'ngsl-0001'];
  const snapshot = [...input];
  const plan = buildStudyDeckPlan(input, {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: (id) => (id.startsWith('ngsl-') ? 'ngsl-1' : undefined),
    isPackLoaded: () => true,
  });
  assert(
    plan.terms.map((t) => t.id).join(',') === 'it-api,ngsl-0001',
    'duplicate IDs should collapse to one card in first-seen order'
  );
  assert(
    plan.packIdsToLoad.length === 0 &&
      plan.skippedCount === 0 &&
      plan.canStart === true &&
      plan.needsPackLoad === false,
    'duplicate IDs plan should be ready without pack loads or skipped terms'
  );
  assert(
    input.length === snapshot.length && input.every((v, i) => v === snapshot[i]),
    'buildStudyDeckPlan should not mutate input array'
  );
}

// 13. buildStudyDeckPlan skips missing terms and reports canStart=false when nothing resolves.
{
  const catalog = new Map<string, { id: string }>([['it-api', { id: 'it-api' }]]);
  const loadedPacks = new Set<string>(['ngsl-1']);
  const options = {
    getTermById: (id: string) => catalog.get(id),
    packIdOfTerm: (id: string) => (id.startsWith('ngsl-') ? 'ngsl-1' : undefined),
    isPackLoaded: (packId: string) => loadedPacks.has(packId),
  };

  const mixed = buildStudyDeckPlan(['it-api', 'missing-1', 'ngsl-9999'], options);
  assert(
    mixed.terms.map((t) => t.id).join(',') === 'it-api' &&
      mixed.skippedCount === 2 &&
      mixed.canStart === true &&
      mixed.needsPackLoad === false,
    'mixed missing terms should keep found terms and count skipped=2'
  );

  const allMissing = buildStudyDeckPlan(['missing-1', 'ngsl-9999'], options);
  assert(
    allMissing.terms.length === 0 &&
      allMissing.packIdsToLoad.length === 0 &&
      allMissing.skippedCount === 2 &&
      allMissing.canStart === false &&
      allMissing.needsPackLoad === false,
    'all-missing terms should not be startable'
  );

  const empty = buildStudyDeckPlan([], options);
  assert(
    empty.terms.length === 0 &&
      empty.packIdsToLoad.length === 0 &&
      empty.skippedCount === 0 &&
      empty.canStart === false &&
      empty.needsPackLoad === false,
    'empty IDs should not be startable'
  );
}

// 14. buildStudyDeckPlan detects unloaded packs and resolves deck after ensurePacks loads them.
{
  const catalog = new Map<string, { id: string }>();
  const loadedPacks = new Set<string>();
  const options = {
    getTermById: (id: string) => catalog.get(id),
    packIdOfTerm: (id: string) => {
      if (id.startsWith('ngsl-')) return 'ngsl-1';
      if (id.startsWith('bsl-')) return 'bsl-1';
      return undefined;
    },
    isPackLoaded: (packId: string) => loadedPacks.has(packId),
  };
  const ids = ['ngsl-0001', 'ngsl-0002', 'ngsl-0001', 'bsl-0010'];

  const pass1 = buildStudyDeckPlan(ids, options);
  assert(
    pass1.terms.length === 0 &&
      pass1.packIdsToLoad.join(',') === 'ngsl-1,bsl-1' &&
      pass1.needsPackLoad === true &&
      pass1.canStart === true &&
      pass1.skippedCount === 0,
    'unloaded packs should schedule deduplicated pack loads and mark canStart=true'
  );

  loadedPacks.add('ngsl-1');
  loadedPacks.add('bsl-1');
  catalog.set('ngsl-0001', { id: 'ngsl-0001' });
  catalog.set('bsl-0010', { id: 'bsl-0010' });

  const pass2 = buildStudyDeckPlan(ids, options);
  assert(
    pass2.terms.map((t) => t.id).join(',') === 'ngsl-0001,bsl-0010' &&
      pass2.packIdsToLoad.length === 0 &&
      pass2.needsPackLoad === false &&
      pass2.canStart === true &&
      pass2.skippedCount === 1,
    'loaded packs should resolve unique terms in order and skip missing ngsl-0002'
  );
}

// 15. getFailedBookmarkPackIds returns [] when succeeded=true (without calling isPackLoaded) or packIds is empty.
{
  let called = false;
  const okResult = getFailedBookmarkPackIds(['ngsl-1', 'bsl-1'], true, () => {
    called = true;
    return false;
  });
  assert(okResult.length === 0, 'succeeded=true should always return an empty array');
  assert(!called, 'succeeded=true should not invoke isPackLoaded');

  const emptyResult = getFailedBookmarkPackIds([], false, () => false);
  assert(emptyResult.length === 0, 'empty packIds with succeeded=false should return []');
}

// 16. getFailedBookmarkPackIds returns only unloaded IDs, trims/deduplicates in order, and does not mutate input.
{
  const loadedPacks = new Set<string>(['nawl']);
  const input = [' nawl ', '', '   ', 'ngsl-1', 'bsl-1', 'ngsl-1', '  bsl-1  '];
  const snapshot = [...input];
  const failed = getFailedBookmarkPackIds(input, false, (id) => loadedPacks.has(id));
  assert(
    failed.join(',') === 'ngsl-1,bsl-1',
    'failed IDs should exclude loaded/blank entries and keep deduplicated first-seen order'
  );
  assert(
    input.length === snapshot.length && input.every((v, i) => v === snapshot[i]),
    'getFailedBookmarkPackIds must not mutate the input array'
  );
}

// 17. Retry lifecycle: partial failure clears only unloaded packs so next focus/bookmark pass retries only those.
{
  const loadedTerms = new Map<string, { id: string }>();
  const loadedPacks = new Set<string>();
  const requestedPacks = new Set<string>();
  const packIdOf = (id: string): string | undefined => {
    if (id.startsWith('ngsl-')) return 'ngsl-1';
    if (id.startsWith('bsl-')) return 'bsl-1';
    return undefined;
  };
  const bookmarks = ['ngsl-0001', 'bsl-0010'];
  const options = {
    getTermById: (id: string) => loadedTerms.get(id),
    packIdOfTerm: packIdOf,
    isPackLoaded: (packId: string) => loadedPacks.has(packId),
    requestedPackIds: requestedPacks,
  };

  const first = getUnloadedBookmarkPackIds(bookmarks, options);
  assert(first.join(',') === 'ngsl-1,bsl-1', 'initial pass should request ngsl-1 and bsl-1');
  for (const id of first) requestedPacks.add(id);

  assert(
    getUnloadedBookmarkPackIds(bookmarks, options).length === 0,
    'in-flight pass must not re-request packs already in requestedPacks'
  );

  // Partial failure: ngsl-1 loaded, bsl-1 failed to load.
  loadedPacks.add('ngsl-1');
  loadedTerms.set('ngsl-0001', { id: 'ngsl-0001' });
  const failedFirst = getFailedBookmarkPackIds(first, false, (id) => loadedPacks.has(id));
  assert(failedFirst.join(',') === 'bsl-1', 'only unloaded bsl-1 should be cleared on partial failure');
  for (const id of failedFirst) requestedPacks.delete(id);
  assert(
    requestedPacks.has('ngsl-1') && !requestedPacks.has('bsl-1'),
    'loaded ngsl-1 must remain tracked while failed bsl-1 is removed'
  );

  // Next focus/bookmark pass retries only bsl-1.
  const retry = getUnloadedBookmarkPackIds(bookmarks, options);
  assert(retry.join(',') === 'bsl-1', 'retry pass should request only previously failed bsl-1');
  for (const id of retry) requestedPacks.add(id);

  // Retry succeeds.
  loadedPacks.add('bsl-1');
  loadedTerms.set('bsl-0010', { id: 'bsl-0010' });
  const failedRetry = getFailedBookmarkPackIds(retry, true, (id) => loadedPacks.has(id));
  assert(failedRetry.length === 0, 'successful retry should clear nothing');
  assert(
    requestedPacks.has('ngsl-1') && requestedPacks.has('bsl-1'),
    'both packs should remain tracked after success'
  );
  assert(
    getUnloadedBookmarkPackIds(bookmarks, options).length === 0,
    'subsequent passes should not re-request succeeded packs'
  );
}

// 18. getFailedBookmarkPackIds returns [] and preserves requestedPacks when all requested packs are already loaded.
{
  const requestedPacks = new Set<string>(['ngsl-1', 'bsl-1']);
  const loadedPacks = new Set<string>(['ngsl-1', 'bsl-1']);
  const failed = getFailedBookmarkPackIds(['ngsl-1', 'bsl-1'], false, (id) => loadedPacks.has(id));
  assert(failed.length === 0, 'all-loaded packs should not be reported as failed even when ok=false');
  for (const id of failed) requestedPacks.delete(id);
  assert(
    requestedPacks.has('ngsl-1') && requestedPacks.has('bsl-1'),
    'requestedPacks should stay intact when all packs are already loaded'
  );
}

// 19. resolveSavedWordsSection returns empty mode with no actions for empty list.
{
  const state = resolveSavedWordsSection([], {
    getTermById: () => undefined,
    packIdOfTerm: () => undefined,
    isPackLoaded: () => false,
  });
  assert(
    state.mode === 'empty' &&
      state.totalCount === 0 &&
      state.pendingCount === 0 &&
      state.badgeCount === 0 &&
      state.hasPendingPacks === false &&
      state.showActions === false &&
      state.showLoadingRow === false &&
      state.visibleTerms.length === 0,
    'empty bookmark list should produce empty section with no actions or loading row'
  );
}

// 20. resolveSavedWordsSection returns empty mode with no actions when only deleted/unknown IDs remain.
{
  const loadedPacks = new Set<string>(['ngsl-1']);
  const state = resolveSavedWordsSection(['unknown-id', 'ngsl-9999'], {
    getTermById: () => undefined,
    packIdOfTerm: (id) => (id.startsWith('ngsl-') ? 'ngsl-1' : undefined),
    isPackLoaded: (packId) => loadedPacks.has(packId),
  });
  assert(
    state.mode === 'empty' &&
      state.totalCount === 0 &&
      state.pendingCount === 0 &&
      state.badgeCount === 0 &&
      state.showActions === false &&
      state.showLoadingRow === false,
    'deleted/unknown bookmarks only should produce empty mode with no buttons'
  );
}

// 21. resolveSavedWordsSection returns loading mode with pending badge count when only unloaded-pack bookmarks exist.
{
  const state = resolveSavedWordsSection(
    ['ngsl-0001', 'ngsl-0001', 'bsl-0010', 'deleted-id'],
    {
      getTermById: () => undefined,
      packIdOfTerm: (id) => {
        if (id.startsWith('ngsl-')) return 'ngsl-1';
        if (id.startsWith('bsl-')) return 'bsl-1';
        return undefined;
      },
      isPackLoaded: () => false,
    }
  );
  assert(
    state.mode === 'loading' &&
      state.totalCount === 0 &&
      state.pendingCount === 2 &&
      state.badgeCount === 2 &&
      state.hasPendingPacks === true &&
      state.showLoadingRow === true &&
      state.showActions === true &&
      state.visibleTerms.length === 0,
    'unloaded-pack bookmarks should show loading row and pending badge count (deduped, ignoring deleted)'
  );
}

// 22. resolveSavedWordsSection handles mixed loaded, unloaded-pack, and deleted bookmarks.
{
  const catalog = new Map<string, { id: string }>([['it-api', { id: 'it-api' }]]);
  const state = resolveSavedWordsSection(
    ['it-api', 'ngsl-0001', 'bsl-0010', 'gone-1'],
    {
      getTermById: (id) => catalog.get(id),
      packIdOfTerm: (id) => {
        if (id.startsWith('ngsl-')) return 'ngsl-1';
        if (id.startsWith('bsl-')) return 'bsl-1';
        return undefined;
      },
      isPackLoaded: () => false,
    }
  );
  assert(
    state.mode === 'ready' &&
      state.totalCount === 1 &&
      state.pendingCount === 2 &&
      state.badgeCount === 3 &&
      state.hasPendingPacks === true &&
      state.showLoadingRow === true &&
      state.showActions === true &&
      state.visibleTerms.map((t) => t.id).join(',') === 'it-api',
    'mixed state should count loaded + pending in badge and keep loading row visible'
  );
}

// 23. resolveSavedWordsSection handles all loaded terms across preview limit and showAll=true.
{
  const catalog = new Map<string, { id: string }>([
    ['w1', { id: 'w1' }],
    ['w2', { id: 'w2' }],
    ['w3', { id: 'w3' }],
    ['w4', { id: 'w4' }],
    ['w5', { id: 'w5' }],
    ['w6', { id: 'w6' }],
  ]);
  const ids = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'];
  const preview = resolveSavedWordsSection(ids, {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: () => undefined,
    isPackLoaded: () => true,
    showAll: false,
    previewLimit: SAVED_WORDS_PREVIEW_LIMIT,
  });
  assert(
    preview.mode === 'ready' &&
      preview.totalCount === 6 &&
      preview.badgeCount === 6 &&
      preview.pendingCount === 0 &&
      preview.hasPendingPacks === false &&
      preview.showLoadingRow === false &&
      preview.showActions === true &&
      preview.hasMore === true &&
      preview.visibleTerms.length === SAVED_WORDS_PREVIEW_LIMIT,
    'preview mode should cap visibleTerms and show ready state with no loading row'
  );

  const expanded = resolveSavedWordsSection(ids, {
    getTermById: (id) => catalog.get(id),
    packIdOfTerm: () => undefined,
    isPackLoaded: () => true,
    showAll: true,
    previewLimit: SAVED_WORDS_PREVIEW_LIMIT,
  });
  assert(
    expanded.hasMore === false && expanded.visibleTerms.length === 6,
    'showAll=true should reveal all loaded saved words'
  );
}

// 24. resolveSavedWordsSection transitions from loading to empty if loaded pack lacks the bookmarked ID.
{
  const loadedPacks = new Set<string>();
  const options = {
    getTermById: () => undefined,
    packIdOfTerm: (id: string) => (id.startsWith('ngsl-') ? 'ngsl-1' : undefined),
    isPackLoaded: (packId: string) => loadedPacks.has(packId),
  };
  const before = resolveSavedWordsSection(['ngsl-9999'], options);
  assert(
    before.mode === 'loading' && before.badgeCount === 1 && before.showActions === true,
    'before pack loads, unknown pack ID should be treated as pending'
  );

  loadedPacks.add('ngsl-1');
  const after = resolveSavedWordsSection(['ngsl-9999'], options);
  assert(
    after.mode === 'empty' && after.badgeCount === 0 && after.showActions === false,
    'after pack loads without the ID, section should transition to empty with no actions'
  );
}

// 25. resolveSavedWordsSection does not mutate the input array.
{
  const input = ['ngsl-0001', 'it-api', 'ngsl-0001'];
  const snapshot = [...input];
  resolveSavedWordsSection(input, {
    getTermById: () => undefined,
    packIdOfTerm: (id) => (id.startsWith('ngsl-') ? 'ngsl-1' : undefined),
    isPackLoaded: () => false,
  });
  assert(
    input.length === snapshot.length && input.every((v, i) => v === snapshot[i]),
    'resolveSavedWordsSection must not mutate the input array'
  );
}

console.log('bookmarks: 25 checks passed');
