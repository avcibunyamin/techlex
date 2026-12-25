import type { AlertButton } from 'react-native';

/**
 * The browser's own dialogs in place of Alert.alert, which does nothing in react-native-web: every button that
 * asked first ("Delete account", "Cancel subscription") or only answered ("Coming soon") looked dead there.
 */
export function webAlert(
  dialogs: { alert: (text: string) => void; confirm: (text: string) => boolean },
  title: string,
  message?: string,
  buttons?: readonly AlertButton[]
): void {
  const text = [title, message].filter(Boolean).join('\n\n');
  const cancel = buttons?.find((b) => b.style === 'cancel');
  const action = buttons?.find((b) => b.style !== 'cancel');
  if (!cancel) {
    dialogs.alert(text);
    action?.onPress?.();
  } else if (dialogs.confirm(text)) {
    action?.onPress?.();
  } else {
    cancel.onPress?.();
  }
}
