import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Screen, TextField, NotFound } from '@/components';
import { getPoolText, savePoolText } from '@/db/contentRepository';
import { findOccurrence } from '@/features/calendar/occurrences';
import { cardSourceOf, hashtagsFor } from '@/features/content/contentService';
import { fallbackExtras, parseExtras } from '@/lib/templates/cards';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { findBannedPhrases } from '@/lib/ai/prompts';
import type { Occurrence } from '@/lib/calendar/engine';
import { parseTagList } from '@/lib/hashtags';
import { defaultHeadline } from '@/lib/templates/templates';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

/** Havuzdaki bir günün paylaşım metni, hashtagleri ve görsel başlığı. */
function EditTextScreenInner() {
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
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [points, setPoints] = useState<string[]>(['', '', '']);
  const [saving, setSaving] = useState(false);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    (async () => {
      const o = await findOccurrence(db, id, start).catch(() => null);
      setOcc(o);
      setMissing(!o);
      if (!o) return;
      const text = await getPoolText(db, id, start);
      const d = defaultHeadline(o);
      setBody(text?.body ?? '');
      setTags(text?.hashtags ?? (await hashtagsFor(db, o)));
      setTitle(text?.title ?? d.title);
      setSubtitle(text?.subtitle ?? d.subtitle);
      setProviderName(text?.providerName ?? null);
      const card = parseExtras(text?.extras) ?? fallbackExtras(cardSourceOf(o));
      setQuestion(card.question);
      setAnswer(card.answer);
      setPoints([0, 1, 2].map((i) => card.points[i] ?? ''));
    })();
  }, [db, id, start]);

  const banned = findBannedPhrases([body, question, answer, ...points].join(' '));
  // Gün kapatılmış ya da tarihi değişmişse boş form yerine açıklama gösterilir.
  if (missing) return <NotFound message="Bu içerik bulunamadı. Gün kapatılmış ya da tarihi değişmiş olabilir." />;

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
        extras: JSON.stringify({ question: question.trim(), answer: answer.trim(), points: points.map((p) => p.trim()).filter(Boolean) }),
      });
      engine.touch();
      goBack();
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
        <View style={{ gap: t.spacing.xs }}>
          <AppText variant="overline" color="textSecondary">
            Bilgi kartları (soru-cevap ve karusel)
          </AppText>
        </View>
        <TextField label="Soru" value={question} onChangeText={setQuestion} hint="Soru-cevap kartında büyük yazılır." />
        <TextField label="Kısa cevap" value={answer} onChangeText={setAnswer} multiline hint="Soru-cevap ve ikonlu kartta görünür; 1-2 cümle." />
        {points.map((p, i) => (
          <TextField
            key={i}
            label={`Madde ${i + 1}`}
            value={p}
            onChangeText={(v) => setPoints(points.map((x, j) => (j === i ? v : x)))}
            hint={i === 0 ? 'Karuselin sayfalarında görünür; kısa tutun.' : undefined}
          />
        ))}
      </View>
    </Screen>
  );
}

/** Bağlantıda gün ya da tarih yoksa çökmek yerine "bulunamadı" gösterilir. */
export default function EditTextScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start: string }>();
  if (!id || !start) return <NotFound />;
  return <EditTextScreenInner />;
}
