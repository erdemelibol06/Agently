import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, TextField } from '@/components';
import { BUILTIN_TERMS, findTermEntry, loadTerms, saveUserTerm } from '@/features/calendar/occurrences';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { cleanTerm, newTermId, termProblems, type GlossaryTerm } from '@/lib/glossary';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

const EMPTY: GlossaryTerm = { id: '', term: '', explanation: '', source: '', visual: { scene: '', stock: '' } };

/** Sözlük terimi ekleme / düzenleme (?id= düzenler; hazır terimse kendi kopyanız kaydedilir). */
export default function TermEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [draft, setDraft] = useState<GlossaryTerm | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      await loadTerms(db);
      const base = id ? findTermEntry(id)?.term : undefined;
      setDraft(base ? structuredClone(base) : structuredClone(EMPTY));
    })();
  }, [db, id]);

  if (!draft) return null;
  const set = (patch: Partial<GlossaryTerm>) => setDraft({ ...draft, ...patch });
  const isBuiltin = !!id && BUILTIN_TERMS.some((x) => x.id === id);

  const save = async () => {
    const term = cleanTerm({ ...draft, id: draft.id || newTermId(draft.term) });
    const problems = termProblems(term);
    if (problems.length) {
      Alert.alert('Eksik bilgi', problems.join('\n'));
      return;
    }
    const banned = findBannedPhrases(`${term.term} ${term.explanation}`);
    if (banned.length) {
      Alert.alert('İfadeyi değiştirin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
      return;
    }
    setSaving(true);
    try {
      await saveUserTerm(db, term);
      engine.touch();
      goBack();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      title={id ? 'Terimi düzenle' : 'Terim ekle'}
      subtitle={isBuiltin ? 'Değişiklikler sizin kopyanıza kaydedilir; istediğinizde hazır hâline döndürebilirsiniz.' : 'Eklenen terim serinin sonuna girer.'}
      hasNativeHeader
    >
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <TextField label="Terim" required value={draft.term} onChangeText={(term) => set({ term })} placeholder="ör. Rücu" />
          <TextField
            label="Açıklama"
            required
            multiline
            hint="Paylaşım metni bu açıklamayla hazırlanır."
            value={draft.explanation}
            onChangeText={(explanation) => set({ explanation })}
            placeholder="Terimi sade bir dille, 2-3 cümleyle anlatın."
          />
          <TextField
            label="Kaynak"
            hint="Açıklamanın dayandığı genel şart ya da kanun. Paylaşım metnine yazılmaz."
            value={draft.source}
            onChangeText={(source) => set({ source })}
            placeholder="ör. Kasko Sigortası Genel Şartları"
          />
        </Card>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">Görsel</AppText>
          <TextField
            label="Görselde ne olsun? (isteğe bağlı)"
            multiline
            hint="Boş bırakırsanız poliçe belgesi ve büyüteçli şık bir masa sahnesi kullanılır. İngilizce yazılırsa görsel daha doğru olur."
            value={draft.visual.scene}
            onChangeText={(scene) => set({ visual: { scene, stock: '' } })}
            placeholder="ör. an insurance expert handing documents to a driver beside a repaired car"
          />
        </Card>
        <Button title="Kaydet" icon="check" loading={saving} onPress={save} />
      </View>
    </Screen>
  );
}
