import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen, SwitchRow, TextField } from '@/components';
import { getVideoPrefs, getVideoUsage, hasOwnVideoKey, loadHeygenChoices, saveVideoPrefs, setVideoKey, testVideoKey, vendorReady } from '@/features/video/videoGenService';
import { parseLimitInput } from '@/lib/ai/limits';
import { useUsdTry } from '@/features/ai/fx';
import { formatTry } from '@/lib/fx';
import { isConcatAvailable } from '../../modules/agently-video';
import { costLabel, DEFAULT_VIDEO_PREFS, turkishVoices, VENDOR_NAMES, VIDEO_MODELS, type HeygenAvatar, type HeygenVoice, type VideoModelPrefs, type VideoUsage, type VideoVendor } from '@/lib/videoModels';

type KeyVendor = 'fal' | 'heygen';
import { useTheme } from '@/theme';

const VENDORS: { id: KeyVendor; name: string; url: string; help: string }[] = [
  {
    id: 'fal',
    name: 'fal.ai',
    url: 'https://fal.ai/dashboard/keys',
    help: 'Tek anahtarla Kling, Seedance, Wan, MiniMax, LTX, Sora 2 ve Veo 3.1. fal.ai hesabı açın, bakiye yükleyin (kullandıkça öde), Dashboard > Keys bölümünden anahtar oluşturup buraya yapıştırın.',
  },
  {
    id: 'heygen',
    name: 'HeyGen',
    url: 'https://app.heygen.com/settings?nav=API',
    help: 'Konuşan avatar videoları. HeyGen hesabında Settings > API bölümünden anahtarı kopyalayın (API kullanımı HeyGen kredisinden düşer).',
  },
];

/** Ücretli video modelleri: anahtarlar, görünen modeller, HeyGen avatar ve ses seçimi. */
export default function VideoModelsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [prefs, setPrefs] = useState<VideoModelPrefs>(DEFAULT_VIDEO_PREFS);
  const [keys, setKeys] = useState<Record<KeyVendor, string>>({ fal: '', heygen: '' });
  /** Bu ekranda girilmiş anahtar. */
  const [saved, setSaved] = useState<Record<KeyVendor, boolean>>({ fal: false, heygen: false });
  /** Kullanılabilir anahtar (görselden gelen ortak anahtar dâhil). */
  const [ready, setReady] = useState<Record<VideoVendor, boolean>>({ fal: false, heygen: false, zhipu: false });
  const [msg, setMsg] = useState<Partial<Record<KeyVendor, { text: string; ok: boolean }>>>({});
  const [busy, setBusy] = useState<KeyVendor | 'list' | null>(null);
  const [usage, setUsage] = useState<VideoUsage | null>(null);
  const [maxDraft, setMaxDraft] = useState('');
  const [budgetDraft, setBudgetDraft] = useState('');
  const fx = useUsdTry();
  const [avatars, setAvatars] = useState<HeygenAvatar[]>([]);
  const [voices, setVoices] = useState<HeygenVoice[]>([]);
  const [listErr, setListErr] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const p = await getVideoPrefs(db);
        setPrefs(p);
        setMaxDraft(p.monthlyMax === null ? '' : String(p.monthlyMax));
        setBudgetDraft(p.monthlyBudgetTry === null ? '' : String(p.monthlyBudgetTry));
        const [f, h, r, u] = await Promise.all([hasOwnVideoKey('fal'), hasOwnVideoKey('heygen'), vendorReady(), getVideoUsage(db)]);
        setSaved({ fal: f, heygen: h });
        setReady(r);
        setUsage(u);
      })().catch(() => {});
    }, [db]),
  );

  const update = async (next: VideoModelPrefs) => {
    setPrefs(next);
    await saveVideoPrefs(db, next);
  };

  const saveKey = async (v: KeyVendor) => {
    const value = keys[v].trim();
    if (!value) return;
    setBusy(v);
    try {
      const r = await testVideoKey(v, value);
      if (r.ok) {
        await setVideoKey(v, value);
        setSaved((s) => ({ ...s, [v]: true }));
        setReady((s) => ({ ...s, [v]: true }));
        setKeys((k) => ({ ...k, [v]: '' }));
        setMsg((m) => ({ ...m, [v]: { text: 'Anahtar kaydedildi.', ok: true } }));
      } else setMsg((m) => ({ ...m, [v]: { text: r.message, ok: false } }));
    } catch (e) {
      setMsg((m) => ({ ...m, [v]: { text: e instanceof Error ? e.message : String(e), ok: false } }));
    } finally {
      setBusy(null);
    }
  };

  const removeKey = async (v: KeyVendor) => {
    try {
      await setVideoKey(v, '');
      setSaved((s) => ({ ...s, [v]: false }));
      setReady(await vendorReady());
      setMsg((m) => ({ ...m, [v]: { text: 'Anahtar silindi.', ok: true } }));
    } catch (e) {
      setMsg((m) => ({ ...m, [v]: { text: e instanceof Error ? e.message : String(e), ok: false } }));
    }
  };

  const loadLists = async () => {
    setBusy('list');
    setListErr(null);
    try {
      const r = await loadHeygenChoices();
      setAvatars(r.avatars.slice(0, 60));
      const tr = turkishVoices(r.voices);
      setVoices(tr.length > 0 ? tr : r.voices.slice(0, 40));
      if (tr.length === 0) setListErr('Türkçe ses bulunamadı; tüm sesler listelendi.');
    } catch (e) {
      setListErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const toggle = (id: string, on: boolean) => {
    const enabled = on ? [...prefs.enabled, id] : prefs.enabled.filter((x) => x !== id);
    update({ ...prefs, enabled, selected: enabled.includes(prefs.selected ?? '') ? prefs.selected : enabled[0] ?? null });
  };

  const choice = (key: string, title: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={{ padding: t.spacing.sm, borderRadius: t.radius.md, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border, backgroundColor: on ? t.colors.infoSoft : 'transparent' }}
    >
      <AppText variant="callout" color={on ? 'primary' : 'text'} numberOfLines={1}>
        {title}
      </AppText>
    </Pressable>
  );

  return (
    <Screen title="Video modelleri" subtitle="Ücretli yapay zekâ video modelleri (isteğe bağlı)" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="caption" color="textSecondary">
            Bu modeller ücretlidir; ücret, anahtarını girdiğiniz hesaptan kullandıkça düşer. Her videodan önce tahmini ücret gösterilir ve onayınız istenir. Ücretsiz seçenek (görsellerden video) her zaman kullanılabilir. Gönderilen tek şey senaryodur; müşteri bilgisi gönderilmez.
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {isConcatAvailable()
              ? 'Bu sürümde sahneler ayrı ayrı üretilip tek videoda birleştirilir.'
              : Platform.OS === 'web'
                ? 'Web sürümünde birleştirme yok: tüm senaryo tek parça (çok sahneli) video olarak üretilir.'
                : 'Bu kurulumda (Expo Go) birleştirme yok: tüm senaryo tek parça (çok sahneli) video olarak üretilir. TestFlight sürümünde sahneler ayrı üretilip birleştirilir.'}
          </AppText>
        </Card>

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">Kullanım sınırı</AppText>
          <AppText variant="caption" color="textSecondary">
            {usage ? `Bu ay ${usage.count} ücretli video · ${costLabel(usage.cost)}${fx ? ` (≈ ${formatTry(usage.cost * fx.rate)})` : ''} (tahmini).` : ''} Sınırlardan birine ulaşınca ücretli modeller o ay video üretmez; ücretsiz seçenekler (görsellerden video, CogVideoX-Flash) sayılmaz ve çalışmaya devam eder.
          </AppText>
          <TextField
            label="Ayda en fazla ücretli video (boş = sınır yok)"
            value={maxDraft}
            onChangeText={setMaxDraft}
            keyboardType="number-pad"
            onBlur={() => update({ ...prefs, monthlyMax: parseLimitInput(maxDraft) })}
            onSubmitEditing={() => update({ ...prefs, monthlyMax: parseLimitInput(maxDraft) })}
            returnKeyType="done"
          />
          <TextField
            label="Ayda en fazla harcama, TL (boş = sınır yok)"
            value={budgetDraft}
            onChangeText={setBudgetDraft}
            keyboardType="number-pad"
            onBlur={() => update({ ...prefs, monthlyBudgetTry: parseLimitInput(budgetDraft) })}
            onSubmitEditing={() => update({ ...prefs, monthlyBudgetTry: parseLimitInput(budgetDraft) })}
            returnKeyType="done"
          />
          <AppText variant="caption" color="textTertiary">
            Dolar ücretleri güncel kurla ({fx ? `1 $ = ${formatTry(fx.rate)}, ${fx.source}` : 'kur alınıyor'}) TL'ye çevrilir. Bir video bu ayın kalan tutarını aşacaksa hiç başlatılmaz.
          </AppText>
        </Card>

        {VENDORS.map((v) => (
          <Card key={v.id} style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {v.name}
              </AppText>
              <Badge label={ready[v.id] ? 'Bağlı' : 'Anahtar yok'} tone={ready[v.id] ? 'success' : 'neutral'} />
            </View>
            {v.id === 'fal' && ready.fal && !saved.fal ? (
              <AppText variant="caption" color="success">
                Görsel modellerinde kayıtlı fal.ai anahtarı kullanılıyor; ayrıca girmeniz gerekmez.
              </AppText>
            ) : null}
            <AppText variant="caption" color="textSecondary">
              {v.help}
            </AppText>
            <Pressable onPress={() => Linking.openURL(v.url).catch(() => {})} accessibilityRole="link">
              <AppText variant="caption" color="primary">
                {v.name} anahtar sayfasını aç
              </AppText>
            </Pressable>
            <TextField
              label={saved[v.id] ? 'Yeni anahtar (değiştirmek için)' : 'API anahtarı'}
              value={keys[v.id]}
              onChangeText={(x) => setKeys((k) => ({ ...k, [v.id]: x }))}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
              {saved[v.id] ? <Button title="Sil" variant="secondary" size="small" onPress={() => removeKey(v.id)} /> : null}
              <Button title="Kaydet ve dene" size="small" flex loading={busy === v.id} disabled={!keys[v.id].trim()} onPress={() => saveKey(v.id)} />
            </View>
            {msg[v.id] ? (
              <AppText variant="caption" color={msg[v.id]!.ok ? 'success' : 'danger'}>
                {msg[v.id]!.text}
              </AppText>
            ) : null}
          </Card>
        ))}

        <Card padded={false}>
          <View style={{ padding: t.spacing.lg, gap: t.spacing.xs }}>
            <AppText variant="heading">Video hazırla'da görünen modeller</AppText>
            <AppText variant="caption" color="textSecondary">
              Bir ücretsiz model ve fiyat/performansa göre seçilmiş 10 ücretli model. Ücretler 720p için yaklaşıktır (saniye başı); güncel fiyat sağlayıcının sayfasındadır.
            </AppText>
          </View>
          {VIDEO_MODELS.map((m, i) => (
            <SwitchRow
              key={m.id}
              title={`${m.name} · ${m.pricePerSec === 0 ? 'Ücretsiz' : m.vendor === 'heygen' ? 'HeyGen kredisi' : `≈ ${m.pricePerSec.toLocaleString('tr-TR')} $/sn`}`}
              subtitle={`${m.note}${ready[m.vendor] ? '' : m.vendor === 'zhipu' ? ' (Ayarlar > Yapay zekâ modelleri > Görsel > Zhipu CogView anahtarı gerekli)' : ` (${VENDOR_NAMES[m.vendor]} anahtarı gerekli)`}`}
              value={prefs.enabled.includes(m.id)}
              onValueChange={(on) => toggle(m.id, on)}
              last={i === VIDEO_MODELS.length - 1}
            />
          ))}
        </Card>

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">HeyGen avatar ve ses</AppText>
          <AppText variant="caption" color="textSecondary">
            Seçili: {prefs.heygen.avatarName || 'avatar yok'} · {prefs.heygen.voiceName || 'ses yok'}
          </AppText>
          <Button title="Avatarları ve sesleri getir" variant="secondary" size="small" loading={busy === 'list'} disabled={!saved.heygen} onPress={loadLists} />
          {listErr ? (
            <AppText variant="caption" color="textSecondary">
              {listErr}
            </AppText>
          ) : null}
          {busy === 'list' ? <ActivityIndicator color={t.colors.textSecondary} /> : null}
          {avatars.length > 0 ? (
            <>
              <AppText variant="label">Avatar</AppText>
              <View style={{ gap: t.spacing.xs }}>
                {avatars.map((a) =>
                  choice(`a:${a.id}`, a.name || a.id, prefs.heygen.avatarId === a.id, () => update({ ...prefs, heygen: { ...prefs.heygen, avatarId: a.id, avatarName: a.name || a.id } })),
                )}
              </View>
            </>
          ) : null}
          {voices.length > 0 ? (
            <>
              <AppText variant="label">Ses</AppText>
              <View style={{ gap: t.spacing.xs }}>
                {voices.map((v) =>
                  choice(
                    `v:${v.id}`,
                    `${v.name || v.id}${v.gender ? ` · ${v.gender === 'female' ? 'Kadın' : v.gender === 'male' ? 'Erkek' : v.gender}` : ''}${v.language ? ` · ${v.language}` : ''}`,
                    prefs.heygen.voiceId === v.id,
                    () => update({ ...prefs, heygen: { ...prefs.heygen, voiceId: v.id, voiceName: v.name || v.id } }),
                  ),
                )}
              </View>
            </>
          ) : null}
        </Card>
      </View>
    </Screen>
  );
}
