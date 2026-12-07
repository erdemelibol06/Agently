import React, { useRef } from 'react';
import { Animated, PanResponder, Pressable, View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

const ACTION_W = 132;

/**
 * Sola kaydırınca arkasında bir işlem düğmesi açılan satır. VoiceOver'da aynı işlem
 * "eylemler" menüsünden yapılabilir (kaydırma hareketi gerekmez).
 */
export function SwipeRow({
  children,
  actionLabel,
  actionIcon = 'check',
  onAction,
  disabled,
  radius,
}: {
  children: React.ReactNode;
  actionLabel: string;
  actionIcon?: IconName;
  onAction: () => void;
  disabled?: boolean;
  /** Köşe yuvarlaklığı; kart içindeki satırlarda 0. */
  radius?: number;
}) {
  const t = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const openRef = useRef(false);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const snap = (open: boolean) => {
    openRef.current = open;
    Animated.spring(x, { toValue: open ? -ACTION_W : 0, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => !disabledRef.current && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const base = openRef.current ? -ACTION_W : 0;
        x.setValue(Math.min(0, Math.max(-ACTION_W * 1.2, base + g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        const base = openRef.current ? -ACTION_W : 0;
        snap(base + g.dx < -ACTION_W / 2 || g.vx < -0.5);
      },
      onPanResponderTerminate: () => snap(openRef.current),
    }),
  ).current;
  return (
    <View
      accessibilityActions={disabled ? undefined : [{ name: 'quick', label: actionLabel }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'quick' && onAction()}
      style={{ borderRadius: radius ?? t.radius.lg, overflow: 'hidden' }}
    >
      {!disabled ? (
        <Pressable
          onPress={() => {
            snap(false);
            onAction();
          }}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: ACTION_W, backgroundColor: t.colors.success, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: t.spacing.sm }}
        >
          <Icon name={actionIcon} size={20} color="#FFFFFF" strokeWidth={2.4} />
          <AppText variant="caption" align="center" style={{ color: '#FFFFFF', fontFamily: t.fonts.semibold }}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  );
}
