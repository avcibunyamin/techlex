import { canAcceptSwipe, isPanSwipeLocked } from './swipe-guard';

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

console.log(`swipe-guard: ${passed} checks passed`);
