import { ActionSheetIOS, Alert, Platform } from 'react-native';

export interface MenuAction {
  label: string;
  destructive?: boolean;
  onPress: () => void;
}

export interface MenuRequest {
  title?: string;
  message?: string;
  actions: MenuAction[];
}

/** Android'de menüyü çizen bileşen (ActionMenuHost) kendini buraya kaydeder. */
let host: ((r: MenuRequest) => void) | null = null;
export function registerActionMenuHost(fn: ((r: MenuRequest) => void) | null): void {
  host = fn;
}

/**
 * Alttan açılan seçenek menüsü. iOS'ta yerel eylem sayfası; Android'de uygulamanın kendi alt menüsü
 * (Android uyarı penceresi en fazla 3 düğme gösterir, fazlası kaybolur). "Vazgeç" otomatik eklenir.
 */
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
  if (host) {
    host({ title, message, actions });
    return;
  }
  Alert.alert(title ?? '', message, [
    ...actions.map((a) => ({ text: a.label, style: a.destructive ? ('destructive' as const) : ('default' as const), onPress: a.onPress })),
    { text: 'Vazgeç', style: 'cancel' as const },
  ]);
}
