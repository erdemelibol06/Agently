import React from 'react';
import { Platform, Pressable } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

type Mode = 'date' | 'time' | 'datetime';

interface Props {
  value: Date;
  mode: Mode;
  onChange: (d: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  minuteInterval?: 1 | 5 | 10 | 15 | 30;
  accessibilityLabel?: string;
}

const label = (d: Date, mode: Mode) =>
  mode === 'time'
    ? d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
    : mode === 'date'
      ? d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })
      : d.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/**
 * Tarih/saat alanı. iOS'ta küçük (compact) seçici; Android'de dokununca açılan pencere
 * (Android'de seçici ekrana konunca kendiliğinden açılır ve "tarih+saat" modu yoktur: önce tarih, sonra saat sorulur).
 */
export function DateField({ value, mode, onChange, minimumDate, maximumDate, minuteInterval, accessibilityLabel }: Props) {
  const t = useTheme();
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={value}
        mode={mode}
        display="compact"
        locale="tr-TR"
        accentColor={t.colors.primary}
        themeVariant={t.scheme}
        minimumDate={minimumDate}
        maximumDate={maximumDate}
        minuteInterval={minuteInterval}
        onChange={(_, d) => d && onChange(d)}
      />
    );
  }

  const openTime = (base: Date) =>
    DateTimePickerAndroid.open({
      value: base,
      mode: 'time',
      is24Hour: true,
      onChange: (e, d) => {
        if (e.type !== 'set' || !d) return;
        const out = new Date(base);
        out.setHours(d.getHours(), minuteInterval ? Math.round(d.getMinutes() / minuteInterval) * minuteInterval : d.getMinutes(), 0, 0);
        onChange(out);
      },
    });

  const open = () => {
    if (mode === 'time') return openTime(value);
    DateTimePickerAndroid.open({
      value,
      mode: 'date',
      minimumDate,
      maximumDate,
      onChange: (e, d) => {
        if (e.type !== 'set' || !d) return;
        const out = new Date(value);
        out.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
        if (mode === 'datetime') openTime(out);
        else onChange(out);
      },
    });
  };

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label(value, mode)}, değiştirmek için dokunun`}
      style={({ pressed }) => ({
        paddingHorizontal: t.spacing.md,
        paddingVertical: t.spacing.sm,
        borderRadius: t.radius.sm,
        backgroundColor: t.colors.surfaceMuted,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <AppText variant="callout" color="primary">
        {label(value, mode)}
      </AppText>
    </Pressable>
  );
}
