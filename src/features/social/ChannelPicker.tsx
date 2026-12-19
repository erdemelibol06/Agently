import React from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText } from '@/components';
import { Icon } from '@/components/Icon';
import { useTheme } from '@/theme';
import { anyChannel, type Channels } from '@/lib/social/channels';

interface Props {
  value: Channels;
  onChange: (c: Channels) => void;
  /** Video içerikte hikâye kutuları gösterilmez (hikâye sürümü yalnızca görselde üretilir). */
  isVideo?: boolean;
  disabled?: boolean;
}

/** Facebook / Instagram için "Gönderi" ve "Hikâye" kutucukları; varsayılan hepsi işaretli. */
export function ChannelPicker({ value, onChange, isVideo, disabled }: Props) {
  const t = useTheme();
  const box = (key: keyof Channels, label: string) => {
    const on = value[key];
    return (
      <Pressable
        key={key}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: on, disabled }}
        accessibilityLabel={label}
        disabled={disabled}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onChange({ ...value, [key]: !on });
        }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 8,
          paddingHorizontal: 12,
          borderRadius: t.radius.md,
          borderWidth: 1,
          borderColor: on ? t.colors.primary : t.colors.border,
          backgroundColor: on ? t.colors.infoSoft : 'transparent',
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <View
          style={{
            width: 18,
            height: 18,
            borderRadius: 4,
            borderWidth: 1.5,
            borderColor: on ? t.colors.primary : t.colors.textTertiary,
            backgroundColor: on ? t.colors.primary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {on ? <Icon name="check" size={13} color={t.colors.onPrimary} strokeWidth={3} /> : null}
        </View>
        <AppText variant="caption" color={on ? 'text' : 'textSecondary'}>
          {label}
        </AppText>
      </Pressable>
    );
  };
  const row = (name: string, feed: keyof Channels, story: keyof Channels) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, flexWrap: 'wrap' }}>
      <AppText variant="caption" color="textSecondary" style={{ width: 78 }}>
        {name}
      </AppText>
      {box(feed, 'Gönderi')}
      {isVideo ? null : box(story, 'Hikâye')}
    </View>
  );
  return (
    <View style={{ gap: t.spacing.sm }}>
      {row('Facebook', 'fbFeed', 'fbStory')}
      {row('Instagram', 'igFeed', 'igStory')}
      {!anyChannel(isVideo ? { ...value, fbStory: false, igStory: false } : value) ? (
        <AppText variant="caption" color="warning">
          Hiçbiri işaretli değil: içerik Facebook ve Instagram'da paylaşılmaz.
        </AppText>
      ) : !value.fbFeed ? (
        <AppText variant="caption" color="textTertiary">
          Facebook gönderisi kapalıyken Instagram gönderisi ve hikâyeler sunucudan, planlanan saatte doğrudan paylaşılır.
        </AppText>
      ) : null}
    </View>
  );
}
