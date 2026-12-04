import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, SwitchRow, TextField } from '@/components';
import { addCustomDay } from '@/db/calendarRepository';
import { formatLong, toIso } from '@/lib/calendar/engine';
import * as v from '@/lib/validation';
import { useTheme } from '@/theme';

export default function NewCustomDayScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date());
  const [yearly, setYearly] = useState(true);
  const [showAndroidPicker, setShowAndroidPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const iso = toIso(date.getFullYear(), date.getMonth() + 1, date.getDate());

  const save = async () => {
    const e = v.required(name, 'Gün adı');
    setError(e);
    if (e) return;
    setSaving(true);
    try {
      await addCustomDay(db, { name: name.trim(), date: iso, yearly, note: note.trim() });
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Özel gün ekle', presentation: 'modal' }} />
      <Screen hasNativeHeader footer={<Button title="Kaydet" onPress={save} loading={saving} />}>
        <View style={{ gap: t.spacing.xl }}>
          <AppText color="textSecondary">Acentenizin kuruluş yıl dönümü, yeni şube açılışı gibi size özel günler.</AppText>

          <TextField label="Gün adı" required value={name} onChangeText={setName} placeholder="Ör. Acentemizin 20. yılı" error={error} />

          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Tarih</AppText>
            {Platform.OS === 'ios' ? (
              <Card padded={false} style={{ overflow: 'hidden', paddingVertical: t.spacing.xs }}>
                <DateTimePicker
                  value={date}
                  mode="date"
                  display="inline"
                  locale="tr-TR"
                  accentColor={t.colors.primary}
                  themeVariant={t.scheme}
                  onChange={(_, d) => d && setDate(d)}
                />
              </Card>
            ) : (
              <>
                <Pressable onPress={() => setShowAndroidPicker(true)} accessibilityRole="button">
                  <Card>
                    <AppText>{formatLong(iso)}</AppText>
                  </Card>
                </Pressable>
                {showAndroidPicker ? (
                  <DateTimePicker
                    value={date}
                    mode="date"
                    onChange={(_, d) => {
                      setShowAndroidPicker(false);
                      if (d) setDate(d);
                    }}
                  />
                ) : null}
              </>
            )}
          </View>

          <Card padded={false}>
            <SwitchRow
              title="Her yıl tekrarlansın"
              subtitle={yearly ? 'Her yıl aynı gün listede görünür' : `Yalnızca ${formatLong(iso, false)}`}
              value={yearly}
              onValueChange={setYearly}
              last
            />
          </Card>

          <TextField
            label="Not"
            value={note}
            onChangeText={setNote}
            placeholder="İçerik hazırlanırken dikkate alınacak kısa bilgi"
            multiline
            hint="Müşteri bilgisi yazmayın."
          />
        </View>
      </Screen>
    </>
  );
}
