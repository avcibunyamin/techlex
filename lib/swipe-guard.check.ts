import { canAcceptSwipe, isPanSwipeLocked, canFlipCard, canUndoSwipe } from './swipe-guard';

let passed = 0;

function check(name: string, cond: boolean) {
  if (!cond) {
    throw new Error(`FAIL: ${name}`);
  }
  passed += 1;
}

// 1. Valid unlocked indices
check('allows index 0 of 5 when unlocked', canAcceptSwipe(0, 5, false) === true);
check('allows last index 4 of 5 when unlocked', canAcceptSwipe(4, 5, false) === true);
check('allows single card index 0 of 1 when unlocked', canAcceptSwipe(0, 1, false) === true);

// 2. Locked during button animation
check('blocks index 0 of 5 while animating', canAcceptSwipe(0, 5, true) === false);
check('blocks last index 4 of 5 while animating', canAcceptSwipe(4, 5, true) === false);

// 3. Out-of-bounds indices
check('blocks currentIndex equal to deckLength', canAcceptSwipe(5, 5, false) === false);
check('blocks currentIndex greater than deckLength', canAcceptSwipe(6, 5, false) === false);
check('blocks negative currentIndex', canAcceptSwipe(-1, 5, false) === false);
check('blocks empty deck 0/0', canAcceptSwipe(0, 0, false) === false);

// 4. Non-finite inputs
check('blocks NaN currentIndex', canAcceptSwipe(Number.NaN, 5, false) === false);
check('blocks NaN deckLength', canAcceptSwipe(0, Number.NaN, false) === false);
check('blocks Infinity currentIndex', canAcceptSwipe(Number.POSITIVE_INFINITY, 5, false) === false);
check('blocks -Infinity currentIndex', canAcceptSwipe(Number.NEGATIVE_INFINITY, 5, false) === false);
check('blocks Infinity deckLength', canAcceptSwipe(0, Number.POSITIVE_INFINITY, false) === false);

// 5. isPanSwipeLocked truth table
check('pan unlocked when both false', isPanSwipeLocked(false, false) === false);
check('pan locked when panLocked true', isPanSwipeLocked(true, false) === true);
check('pan locked when swipeLocked true', isPanSwipeLocked(false, true) === true);
check('pan locked when both true', isPanSwipeLocked(true, true) === true);

// 6. Simulation: button swipe followed by drag during animation (single commit, single energy, no skip)
{
  const deckLength = 3;
  let currentIndex = 0;
  let energy = 10;
  let animating = false;
  let swipeLocked = false;
  let commits = 0;

  const buttonSwipe = () => {
    if (!canAcceptSwipe(currentIndex, deckLength, animating)) return false;
    energy -= 1;
    animating = true;
    swipeLocked = true;
    return true;
  };

  const panSwipeAttempt = () => {
    if (isPanSwipeLocked(false, swipeLocked)) return false;
    if (!canAcceptSwipe(currentIndex, deckLength, animating)) return false;
    energy -= 1;
    commits += 1;
    currentIndex += 1;
    return true;
  };

  const finishButtonTimer = () => {
    commits += 1;
    currentIndex += 1;
    animating = false;
    swipeLocked = false;
  };

  const cancelPendingSwipe = () => {
    animating = false;
    swipeLocked = false;
    energy += 1;
  };

  check('button swipe starts on card 0', buttonSwipe() === true);
  check('drag during animation is ignored by pan lock', panSwipeAttempt() === false);
  check('second button press during animation is ignored', buttonSwipe() === false);
  check('direct handler call while animating is ignored', canAcceptSwipe(currentIndex, deckLength, animating) === false);
  finishButtonTimer();
  check('single commit after button timer', commits === 1);
  check('single energy spent after button timer', energy === 9);
  check('advances to card 1 without skipping', currentIndex === 1);
  check('next card is unlocked after timer finishes', canAcceptSwipe(currentIndex, deckLength, animating) === true && !isPanSwipeLocked(false, swipeLocked));

  // Cancel restores unlocked state on the same card
  check('button swipe starts on card 1', buttonSwipe() === true);
  cancelPendingSwipe();
  check('cancel keeps card 1 index', currentIndex === 1);
  check('cancel refunds energy', energy === 9);
  check('cancel unlocks card 1 for manual swipe', panSwipeAttempt() === true);
  check('manual swipe advances to card 2 after cancel', currentIndex === 2 && commits === 2 && energy === 8);
}

// 7. canFlipCard truth table
check('flip allowed when neither exiting nor locked', canFlipCard(false, false) === true);
check('flip blocked when exiting', canFlipCard(true, false) === false);
check('flip blocked when swipeLocked', canFlipCard(false, true) === false);
check('flip blocked when exiting and swipeLocked', canFlipCard(true, true) === false);

// 8. canUndoSwipe truth table
check('undo allowed mid-deck with history', canUndoSwipe(true, 1, false) === true);
check('undo allowed on summary screen (index === deckLength)', canUndoSwipe(true, 3, false) === true);
check('undo blocked without history', canUndoSwipe(false, 2, false) === false);
check('undo blocked at index 0', canUndoSwipe(true, 0, false) === false);
check('undo blocked at negative index', canUndoSwipe(true, -1, false) === false);
check('undo blocked while animating', canUndoSwipe(true, 2, true) === false);
check('undo blocked for NaN index', canUndoSwipe(true, Number.NaN, false) === false);
check('undo blocked for Infinity index', canUndoSwipe(true, Number.POSITIVE_INFINITY, false) === false);
check('undo blocked for -Infinity index', canUndoSwipe(true, Number.NEGATIVE_INFINITY, false) === false);

// 9. Simulation: rejected swipe reset, flip lock while exiting, summary undo
{
  const deckLength = 2;
  const state: {
    currentIndex: number;
    energy: number;
    animating: boolean;
    swipeLocked: boolean;
    exiting: boolean;
    hasHistory: boolean;
    paywallShown: boolean;
    resetCalls: number;
  } = {
    currentIndex: 0,
    energy: 0,
    animating: false,
    swipeLocked: false,
    exiting: false,
    hasHistory: false,
    paywallShown: false,
    resetCalls: 0,
  };

  const resetCard = () => {
    state.exiting = false;
    state.resetCalls += 1;
  };

  const panSwipe = () => {
    state.exiting = true;
    const tapAllowedWhileExiting = canFlipCard(state.exiting, state.swipeLocked);
    const keyFlipAllowedWhileExiting = canFlipCard(false, state.animating);
    if (!canAcceptSwipe(state.currentIndex, deckLength, state.animating)) {
      resetCard();
      return { accepted: false, tapAllowedWhileExiting, keyFlipAllowedWhileExiting };
    }
    if (state.energy <= 0) {
      resetCard();
      state.paywallShown = true;
      return { accepted: false, tapAllowedWhileExiting, keyFlipAllowedWhileExiting };
    }
    state.energy -= 1;
    state.hasHistory = true;
    state.currentIndex += 1;
    state.exiting = false;
    return { accepted: true, tapAllowedWhileExiting, keyFlipAllowedWhileExiting };
  };

  // Rejected swipe due to zero energy
  const rejected = panSwipe();
  check('tap flip blocked while card is exiting', rejected.tapAllowedWhileExiting === false);
  check('rejected energy swipe does not advance index', rejected.accepted === false && state.currentIndex === 0);
  check('rejected energy swipe opens paywall', state.paywallShown === true);
  check('rejected energy swipe calls reset and clears exiting', state.resetCalls === 1 && state.exiting === false);
  check('card is flippable again after reset', canFlipCard(state.exiting, state.swipeLocked) === true);

  // Rejected swipe due to animating lock
  state.animating = true;
  state.swipeLocked = true;
  const blockedByAnim = panSwipe();
  check('Space flip blocked while animating', blockedByAnim.keyFlipAllowedWhileExiting === false);
  check('animating swipe calls reset without advancing', blockedByAnim.accepted === false && state.resetCalls === 2 && state.currentIndex === 0);
  check('animating lock remains active after card reset', state.animating === true && state.swipeLocked === true);

  // Complete deck to summary screen, then undo last swipe
  state.animating = false;
  state.swipeLocked = false;
  state.energy = 2;
  check('first card swipe advances to card 1', panSwipe().accepted === true && state.currentIndex === 1);
  check('last card swipe reaches summary screen', panSwipe().accepted === true && state.currentIndex === deckLength);
  check('undo allowed on summary screen with history', canUndoSwipe(state.hasHistory, state.currentIndex, state.animating) === true);

  if (canUndoSwipe(state.hasHistory, state.currentIndex, state.animating)) {
    state.currentIndex -= 1;
    state.hasHistory = false;
  }
  check('summary undo restores last card index and clears history', state.currentIndex === deckLength - 1 && !state.hasHistory);
  check('second undo blocked after history cleared', canUndoSwipe(state.hasHistory, state.currentIndex, state.animating) === false);
  check('undo blocked at index 0 even if history present', canUndoSwipe(true, 0, state.animating) === false);
}

console.log(`swipe-guard: ${passed} checks passed`);
