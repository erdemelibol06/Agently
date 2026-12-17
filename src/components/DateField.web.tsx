import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';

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

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** Web: tarayıcının kendi tarih/saat seçicisi (iPhone Safari'de de açılır). */
export function DateField({ value, mode, onChange, minimumDate, maximumDate, minuteInterval, accessibilityLabel }: Props) {
  const t = useTheme();
  const style: React.CSSProperties = {
    font: 'inherit',
    fontSize: 16,
    color: t.colors.primary,
    background: t.colors.surfaceMuted,
    border: 'none',
    borderRadius: t.radius.sm,
    padding: `${t.spacing.sm}px ${t.spacing.md}px`,
    minHeight: 40,
    maxWidth: '100%',
    boxSizing: 'border-box',
    colorScheme: t.scheme,
  };

  const setDate = (v: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return;
    const out = new Date(value);
    out.setFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    onChange(out);
  };
  const setTime = (v: string) => {
    const m = /^(\d{2}):(\d{2})/.exec(v);
    if (!m) return;
    const out = new Date(value);
    out.setHours(Number(m[1]), Number(m[2]), 0, 0);
    onChange(out);
  };

  const dateInput = React.createElement('input', {
    type: 'date',
    value: ymd(value),
    min: minimumDate ? ymd(minimumDate) : undefined,
    max: maximumDate ? ymd(maximumDate) : undefined,
    'aria-label': accessibilityLabel ?? 'Tarih',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDate(e.target.value),
    style,
  });
  const timeInput = React.createElement('input', {
    type: 'time',
    value: hm(value),
    step: (minuteInterval ?? 1) * 60,
    'aria-label': accessibilityLabel ? `${accessibilityLabel} saati` : 'Saat',
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTime(e.target.value),
    style,
  });

  if (mode === 'date') return dateInput;
  if (mode === 'time') return timeInput;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm }}>
      {dateInput}
      {timeInput}
    </View>
  );
}
