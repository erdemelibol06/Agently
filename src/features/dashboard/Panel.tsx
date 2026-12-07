import React from 'react';
import { LayoutAnimation, Pressable, View } from 'react-native';
import { AppText, Card, Icon, type IconName } from '@/components';
import { useTheme } from '@/theme';

/** Açılıp kapanabilen pano kartı. Kapalıyken başlığın altında kısa özet görünür. */
export function Panel({
  icon,
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  icon: IconName;
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      <Pressable
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          onToggle();
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}${summary ? `, ${summary}` : ''}`}
        accessibilityHint={open ? 'Paneli kapatır' : 'Paneli açar'}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md, padding: t.spacing.md + 2, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: t.colors.infoSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={19} color={t.colors.primary} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <AppText variant="heading">{title}</AppText>
          {summary && !open ? (
            <AppText variant="caption" color="textSecondary" numberOfLines={1}>
              {summary}
            </AppText>
          ) : null}
        </View>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={18} color={t.colors.textSecondary} strokeWidth={2} />
      </Pressable>
      {open ? <View style={{ paddingHorizontal: t.spacing.md + 2, paddingBottom: t.spacing.md + 2, gap: t.spacing.md }}>{children}</View> : null}
    </Card>
  );
}

/** Pano içindeki küçük sayı kutucuğu. */
export function Tile({ label, value, caption, color, onPress }: { label: string; value: string; caption?: string; color: string; onPress?: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}${caption ? `, ${caption}` : ''}`}
      style={({ pressed }) => ({
        flexBasis: '47%',
        flexGrow: 1,
        gap: 2,
        padding: t.spacing.md,
        borderRadius: t.radius.md,
        backgroundColor: t.colors.surfaceMuted,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
        <AppText variant="caption" color="textSecondary" style={{ flex: 1 }} numberOfLines={1}>
          {label}
        </AppText>
        {onPress ? <Icon name="chevronRight" size={14} color={t.colors.textTertiary} strokeWidth={2} /> : null}
      </View>
      <AppText variant="title">{value}</AppText>
      {caption ? (
        <AppText variant="caption" color="textTertiary" numberOfLines={1}>
          {caption}
        </AppText>
      ) : null}
    </Pressable>
  );
}
