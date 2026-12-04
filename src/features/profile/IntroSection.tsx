import React, { useCallback, useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, useWindowDimensions, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, SegmentedControl, TextField } from '@/components';
import { getIntros, setMainIntro, type Intro } from '@/db/introRepository';
import { IntroPreview, IntroThumb } from '@/features/intro/IntroThumb';
import { addVideoIntro, deleteIntro, generateIntros, loadIntroPrefs, redrawIntros, saveIntroPrefs } from '@/features/intro/introService';
import { useExporter } from '@/features/templates/ExportProvider';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { INTRO_BATCH, INTRO_POSITIONS, type IntroPrefs } from '@/lib/intro';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

export function IntroSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const exporter = useExporter();
  const { width } = useWindowDimensions();
  const [intros, setIntros] = useState<Intro[]>([]);
  const [prefs, setPrefs] = useState<IntroPrefs | null>(null);
  const [savedSlogan, setSavedSlogan] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => setIntros(await getIntros(db)), [db]);

  useEffect(() => {
    (async () => {
      const p = await loadIntroPrefs(db);
      setPrefs(p);
      setSavedSlogan(p.slogan);
      await load();
    })();
  }, [db, load]);

  if (!prefs) return null;
  const main = intros.find((i) => i.isMain) ?? null;
  const full = width - t.sizes.screenPadding * 2;
  const thumb = (full - t.spacing.md * 2) / 3;
  const banned = findBannedPhrases(prefs.slogan);

  const generate = async () => {
    if (prefs.slogan !== savedSlogan) await persist();
    setBusy(`Hazırlanıyor… 0/${INTRO_BATCH}`);
    try {
      const r = await generateIntros(db, exporter, (p) => setBusy(`Hazırlanıyor… ${p.done}/${p.total}`));
      await load();
      if (!r.ok) Alert.alert('Intro üretilemedi', r.message);
      else if (r.failed > 0) Alert.alert('Kısmen tamamlandı', `${r.created} intro hazırlandı, ${r.failed} tanesi üretilemedi.`);
    } finally {
      setBusy(null);
    }
  };

  const addVideo = async () => {
    const r = await addVideoIntro(db);
    if (r === 'denied') Alert.alert('İzin gerekli', 'Fotoğraf arşivine erişim izni verilmedi. Ayarlar > Agently bölümünden açabilirsiniz.');
    await load();
  };

  const manage = (it: Intro) => {
    const run = async (i: number) => {
      if (i === 0 && !it.isMain) await setMainIntro(db, it.id);
      if (i === 1)
        return Alert.alert('Intro silinsin mi?', undefined, [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Sil', style: 'destructive', onPress: async () => { await deleteIntro(db, it.id); load(); } },
        ]);
      load();
    };
    ActionSheetIOS.showActionSheetWithOptions(
      { options: [it.isMain ? 'Ana intro (seçili)' : 'Ana intro yap', 'Sil', 'Vazgeç'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
      (i) => i !== 2 && run(i),
    );
  };

  /** Slogan değiştiyse fotoğraf introları yeni sloganla yeniden basılır. */
  async function persist(): Promise<boolean> {
    if (!prefs) return false;
    if (banned.length > 0) {
      Alert.alert('Sloganı düzeltin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
      return false;
    }
    const next = { ...prefs, slogan: prefs.slogan.trim() };
    await saveIntroPrefs(db, next);
    if (next.slogan !== savedSlogan && intros.some((i) => i.kind === 'image')) {
      setBusy('Introlar güncelleniyor…');
      try {
        await redrawIntros(db, exporter);
      } finally {
        setBusy(null);
      }
    }
    setSavedSlogan(next.slogan);
    return true;
  }

  return (
    <SectionScaffold
      chrome={chrome}
      title="Intro"
      subtitle="Videolarınızın başına veya sonuna eklenen kısa marka kartı. Uygulama her zaman ana introyu kullanır."
      saving={!!busy}
      onSubmit={persist}
    >
      {main ? (
        <View style={{ alignItems: 'center', gap: t.spacing.sm }}>
          <IntroPreview intro={main} width={full * 0.62} />
          <Badge label="Ana intro" tone="success" />
        </View>
      ) : (
        <Card>
          <AppText variant="callout" color="textSecondary">
            Henüz intro yok. “{INTRO_BATCH} intro üret” ile yapay zekâ arka planlar hazırlar; logonuz, acente adınız, sloganınız ve iletişim bilgileriniz şablonla üstüne basılır. Hazır bir video introyu galeriden de ekleyebilirsiniz.
          </AppText>
        </Card>
      )}

      <View style={{ gap: t.spacing.sm }}>
        <Button title={busy ?? `${INTRO_BATCH} intro üret`} icon="sparkle" loading={!!busy} disabled={!!busy} onPress={generate} />
        <Button title="Galeriden video intro ekle" variant="secondary" icon="play" disabled={!!busy} onPress={addVideo} />
      </View>

      {intros.length > 0 ? (
        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Introlar · ana introyu değiştirmek için dokunun
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md }}>
            {intros.map((it) => (
              <Pressable
                key={it.id}
                onPress={() => manage(it)}
                accessibilityRole="button"
                accessibilityLabel={`${it.kind === 'video' ? 'Video' : 'Fotoğraf'} intro${it.isMain ? ', ana intro' : ''}`}
                style={{ borderRadius: t.radius.md + 3, borderWidth: 3, borderColor: it.isMain ? t.colors.primary : 'transparent' }}
              >
                <IntroThumb intro={it} width={thumb - 6} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <TextField
        label="Slogan"
        value={prefs.slogan}
        onChangeText={(v) => setPrefs({ ...prefs, slogan: v.slice(0, 60) })}
        error={banned.length > 0 ? `Kullanılmaması gereken ifade: ${banned.join(', ')}` : null}
        hint="Introda acente adının altında görünür. Boş bırakılabilir. Kaydedince mevcut introlar güncellenir."
      />

      <View style={{ gap: t.spacing.sm }}>
        <AppText variant="label">Videoya eklenecek yer</AppText>
        <SegmentedControl
          options={INTRO_POSITIONS.map((p) => ({ value: p.id, label: p.label }))}
          value={prefs.position}
          onChange={(v) => setPrefs({ ...prefs, position: v })}
          accessibilityLabel="Introyu videoya ekleme yeri"
        />
      </View>
    </SectionScaffold>
  );
}
