import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Screen, TextField } from '@/components';
import { getCustomDays } from '@/db/calendarRepository';
import { getPoolText, savePoolText } from '@/db/contentRepository';
import { allDefinitions } from '@/features/calendar/definitions';
import { hashtagsFor } from '@/features/content/contentService';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { addDays, upcomingOccurrences, type Occurrence } from '@/lib/calendar/engine';
import { parseTagList } from '@/lib/hashtags';
import { defaultHeadline } from '@/lib/templates/templates';
import { useTheme } from '@/theme';

/** Havuzdaki bir günün paylaşım metni, hashtagleri ve görsel başlığı. */
export default function EditTextScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [occ, setOcc] = useState<Occurrence | null>(null);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [providerName, setProviderName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const custom = await getCustomDays(db);
      const o = upcomingOccurrences(allDefinitions(custom), { from: addDays(start, -1), days: 3 }).find((x) => x.dayId === id && x.start === start) ?? null;
      setOcc(o);
      if (!o) return;
      const text = await getPoolText(db, id, start);
      const d = defaultHeadline(o);
      setBody(text?.body ?? '');
      setTags(text?.hashtags ?? (await hashtagsFor(db, o)));
      setTitle(text?.title ?? d.title);
      setSubtitle(text?.subtitle ?? d.subtitle);
      setProviderName(text?.providerName ?? null);
    })();
  }, [db, id, start]);

  const banned = findBannedPhrases(body);

  const save = async () => {
    if (!occ) return;
    if (banned.length > 0) {
      Alert.alert('Metni düzeltin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
      return;
    }
    setSaving(true);
    try {
      const d = defaultHeadline(occ);
      await savePoolText(db, {
        dayId: occ.dayId,
        occStart: occ.start,
        body: body.trim(),
        hashtags: parseTagList(tags).join(' '),
        title: title.trim() && title.trim() !== d.title ? title.trim() : null,
        subtitle: subtitle.trim() !== d.subtitle ? subtitle.trim() : null,
        providerName,
        edited: true,
      });
      engine.touch();
      router.back();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      title="Metni düzenle"
      subtitle={occ?.name}
      hasNativeHeader
      footer={<Button title="Kaydet" loading={saving} disabled={!occ} onPress={save} />}
    >
      <View style={{ gap: t.spacing.lg }}>
        <TextField
          label="Paylaşım metni"
          value={body}
          onChangeText={setBody}
          multiline
          error={banned.length > 0 ? `Kullanılmaması gereken ifade: ${banned.join(', ')}` : null}
          hint="Müşteri bilgisi, fiyat ya da kesin vaat yazmayın."
        />
        <TextField
          label="Hashtagler"
          value={tags}
          onChangeText={setTags}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          hint="Boşluk ya da virgülle ayırın. # işareti yoksa eklenir."
        />
        <View style={{ gap: t.spacing.xs }}>
          <AppText variant="overline" color="textSecondary">
            Görsel üzerindeki başlık
          </AppText>
        </View>
        <TextField label="Başlık" value={title} onChangeText={setTitle} />
        <TextField label="Alt başlık" value={subtitle} onChangeText={setSubtitle} hint="Ör. “Kutlu olsun”. Boş bırakılabilir." />
      </View>
    </Screen>
  );
}
