import { ActionSheetIOS, Alert, Platform } from 'react-native';

export interface MenuAction {
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

/** Alttan açılan seçenek menüsü (iOS'ta yerel eylem sayfası). "Vazgeç" otomatik eklenir. */
export function showActionMenu(title: string | undefined, actions: MenuAction[], message?: string): void {
  if (Platform.OS === 'ios') {
    const labels = [...actions.map((a) => a.label), 'Vazgeç'];
    const destructive = actions.map((a, i) => (a.destructive ? i : -1)).filter((i) => i >= 0);
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message, options: labels, cancelButtonIndex: labels.length - 1, destructiveButtonIndex: destructive.length ? destructive : undefined },
      (i) => {
        if (i < actions.length) actions[i].onPress();
      },
    );
    return;
  }
  Alert.alert(title ?? '', message, [
    ...actions.map((a) => ({ text: a.label, style: a.destructive ? ('destructive' as const) : ('default' as const), onPress: a.onPress })),
    { text: 'Vazgeç', style: 'cancel' as const },
  ]);
}
