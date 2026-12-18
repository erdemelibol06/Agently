import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { registerActionMenuHost, type MenuRequest } from './actionMenu';

/** Android (ve web) için alttan açılan seçenek menüsü; kök düzende bir kez bulunur. */
export function ActionMenuHost() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [req, setReq] = useState<MenuRequest | null>(null);

  useEffect(() => {
    registerActionMenuHost(setReq);
    return () => registerActionMenuHost(null);
  }, []);

  const close = () => setReq(null);
  const row = { paddingVertical: t.spacing.md + 2, paddingHorizontal: t.spacing.lg, borderTopWidth: 1, borderTopColor: t.colors.border };

  return (
    <Modal visible={!!req} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }}>
      <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="Menüyü kapat" />
      {/* Bilgisayarda menü tüm pencere boyunca uzamasın: ortada en fazla 560 px. */}
      <View style={{ width: '100%', maxWidth: 560, maxHeight: '85%', alignSelf: 'center', backgroundColor: t.colors.surface, borderTopLeftRadius: t.radius.lg, borderTopRightRadius: t.radius.lg, paddingBottom: insets.bottom + t.spacing.sm }}>
        {req?.title || req?.message ? (
          <View style={{ padding: t.spacing.lg, gap: t.spacing.xs }}>
            {req.title ? <AppText variant="heading">{req.title}</AppText> : null}
            {req.message ? (
              <AppText variant="caption" color="textSecondary">
                {req.message}
              </AppText>
            ) : null}
          </View>
        ) : null}
        {/* Uzun listeler (ör. ürün seçimi) ekrana sığmazsa kaydırılır. */}
        <ScrollView style={{ flexShrink: 1 }} bounces={false}>
        {(req?.actions ?? []).map((a) => (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            onPress={() => {
              close();
              a.onPress();
            }}
            style={({ pressed }) => [row, { opacity: pressed ? 0.6 : 1 }]}
          >
            <AppText variant="bodyStrong" color={a.destructive ? 'danger' : 'primary'}>
              {a.label}
            </AppText>
          </Pressable>
        ))}
        </ScrollView>
        <Pressable accessibilityRole="button" onPress={close} style={({ pressed }) => [row, { opacity: pressed ? 0.6 : 1 }]}>
          <AppText variant="bodyStrong" color="textSecondary">
            Vazgeç
          </AppText>
        </Pressable>
      </View>
      </View>
    </Modal>
  );
}
