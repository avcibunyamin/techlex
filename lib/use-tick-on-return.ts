import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

/** Counts up when the app comes back to the front on the screen in view: no focus event is sent then, but a new day may have begun. */
export function useTickOnReturn(setTick: Dispatch<SetStateAction<number>>): void {
  useFocusEffect(
    useCallback(() => {
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') setTick((n) => n + 1);
      });
      return () => sub.remove();
    }, [setTick])
  );
}
