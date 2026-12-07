import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen, SwitchRow, TextField } from '@/components';
import { getVideoKey, getVideoPrefs, loadHeygenChoices, saveVideoPrefs, setVideoKey, testVideoKey } from '@/features/video/videoGenService';
import { isVideoRenderAvailable } from '../../modules/agently-video';
import { DEFAULT_VIDEO_PREFS, turkishVoices, VIDEO_MODELS, type HeygenAvatar, type HeygenVoice, type VideoModelPrefs, type VideoVendor } from '@/lib/videoModels';
import { useTheme } from '@/theme';

const VENDORS: { id: VideoVendor; name: string; url: string; help: string }[] = [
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
  const [keys, setKeys] = useState<Record<VideoVendor, string>>({ fal: '', heygen: '' });
  const [saved, setSaved] = useState<Record<VideoVendor, boolean>>({ fal: false, heygen: false });
  const [msg, setMsg] = useState<Partial<Record<VideoVendor, { text: string; ok: boolean }>>>({});
  const [busy, setBusy] = useState<VideoVendor | 'list' | null>(null);
  const [avatars, setAvatars] = useState<HeygenAvatar[]>([]);
  const [voices, setVoices] = useState<HeygenVoice[]>([]);
  const [listErr, setListErr] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        setPrefs(await getVideoPrefs(db));
        const [f, h] = await Promise.all([getVideoKey('fal'), getVideoKey('heygen')]);
        setSaved({ fal: !!f, heygen: !!h });
      })().catch(() => {});
    }, [db]),
  );

  const update = async (next: VideoModelPrefs) => {
    setPrefs(next);
    await saveVideoPrefs(db, next);
  };

  const saveKey = async (v: VideoVendor) => {
    const value = keys[v].trim();
    if (!value) return;
    setBusy(v);
    const r = await testVideoKey(v, value);
    if (r.ok) {
      await setVideoKey(v, value);
      setSaved((s) => ({ ...s, [v]: true }));
      setKeys((k) => ({ ...k, [v]: '' }));
      setMsg((m) => ({ ...m, [v]: { text: 'Anahtar kaydedildi.', ok: true } }));
    } else setMsg((m) => ({ ...m, [v]: { text: r.message, ok: false } }));
    setBusy(null);
  };

  const removeKey = async (v: VideoVendor) => {
    await setVideoKey(v, '');
    setSaved((s) => ({ ...s, [v]: false }));
    setMsg((m) => ({ ...m, [v]: { text: 'Anahtar silindi.', ok: true } }));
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
            {isVideoRenderAvailable()
              ? 'Bu sürümde sahneler ayrı ayrı üretilip tek videoda birleştirilir.'
              : 'Bu kurulumda (Expo Go) birleştirme yok: tüm senaryo tek parça (çok sahneli) video olarak üretilir. TestFlight sürümünde sahneler ayrı üretilip birleştirilir.'}
          </AppText>
        </Card>

        {VENDORS.map((v) => (
          <Card key={v.id} style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {v.name}
              </AppText>
              <Badge label={saved[v.id] ? 'Bağlı' : 'Anahtar yok'} tone={saved[v.id] ? 'success' : 'neutral'} />
            </View>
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
              Fiyat/performansa göre seçilmiş 10 model. Ücretler 720p için yaklaşıktır (saniye başı); güncel fiyat sağlayıcının sayfasındadır.
            </AppText>
          </View>
          {VIDEO_MODELS.map((m, i) => (
            <SwitchRow
              key={m.id}
              title={`${m.name} · ${m.vendor === 'heygen' ? 'HeyGen kredisi' : `≈ ${m.pricePerSec.toLocaleString('tr-TR')} $/sn`}`}
              subtitle={`${m.note}${saved[m.vendor] ? '' : ` (${m.vendor === 'fal' ? 'fal.ai' : 'HeyGen'} anahtarı gerekli)`}`}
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
