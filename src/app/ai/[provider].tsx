import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, Screen, SwitchRow, TextField, NotFound } from '@/components';
import { findProvider, getUsageLimits, setProviderEnabled, setUsageLimit } from '@/features/ai/aiService';
import { getSpendRows } from '@/db/aiRepository';
import { monthlyUsed, parseLimitInput } from '@/lib/ai/limits';
import { monthOf } from '@/lib/ai/spend';
import { saveToGallery } from '@/features/gallery/galleryService';
import { PriceCard } from '@/features/ai/PriceCard';
import { AttemptList, chainFailureText } from '@/features/ai/AttemptList';
import { sampleDay, sampleImage, sampleText } from '@/features/ai/samples';
import { formatTime, statusBadge, useAiState } from '@/features/ai/status';
import type { Attempt } from '@/lib/ai/chain';
import { deleteMedia, mediaUri } from '@/lib/media';
import { deleteKeys, getKeys, keyOwner, setKey } from '@/lib/secrets';
import { normalizeBaseUrl } from '@/lib/ai/custom';
import { useTheme } from '@/theme';

type TestResult =
  | { ok: true; text?: string; fileName?: string; source?: string; partial?: string; attempts: Attempt[] }
  | { ok: false; message: string; attempts: Attempt[] };

export default function ProviderScreen() {
  const { provider: id } = useLocalSearchParams<{ provider: string }>();
  const provider = findProvider(id ?? '');
  const db = useSQLiteContext();
  const t = useTheme();
  const { state, reload } = useAiState();
  const [values, setValues] = useState<Record<string, string>>({});
  const [stored, setStored] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [dailyDraft, setDailyDraft] = useState('');
  const [monthlyDraft, setMonthlyDraft] = useState('');
  const [monthUsed, setMonthUsed] = useState(0);
  const [limitMsg, setLimitMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!provider) return;
    (async () => {
      const lim = (await getUsageLimits(db))[provider.id];
      setDailyDraft(lim?.daily != null ? String(lim.daily) : '');
      setMonthlyDraft(lim?.monthly != null ? String(lim.monthly) : '');
      setMonthUsed(monthlyUsed(await getSpendRows(db).catch(() => []), provider.id, monthOf(new Date())));
    })().catch(() => {});
  }, [db, provider, state]);

  const saveLimits = async () => {
    if (!provider) return;
    await setUsageLimit(db, provider.id, { daily: parseLimitInput(dailyDraft), monthly: parseLimitInput(monthlyDraft) });
    setLimitMsg('Kaydedildi.');
    await reload();
  };

  const loadKeys = useCallback(async () => {
    if (provider) setStored(await getKeys(provider));
  }, [provider]);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  // Test görselleri kalıcı değildir.
  const tempFiles = useRef<string[]>([]);
  useEffect(() => () => tempFiles.current.forEach(deleteMedia), []);

  if (!provider) return <NotFound message="Bu yapay zekâ hizmeti bulunamadı." />;
  const s = state?.providers[provider.id];
  const badge = s ? statusBadge(s) : null;
  const dirty = Object.values(values).some((v) => v.trim().length > 0);
  const hasStored = Object.keys(stored).length > 0;
  const canTest = provider.keyFields.every((f) => f.optional || stored[f.id] || values[f.id]?.trim());

  const save = async (): Promise<boolean> => {
    let toSave = values;
    if (provider.custom && values.baseUrl?.trim()) {
      try {
        toSave = { ...values, baseUrl: normalizeBaseUrl(values.baseUrl) };
      } catch (e) {
        Alert.alert('Adres geçersiz', e instanceof Error ? e.message : String(e));
        return false;
      }
    }
    setSaving(true);
    try {
      for (const f of provider.keyFields) {
        const v = toSave[f.id]?.trim();
        if (v) await setKey(keyOwner(provider), f.id, v);
      }
      setValues({});
      await loadKeys();
      await reload();
      return true;
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (dirty && !(await save())) return;
    setTesting(true);
    setResult(null);
    try {
      const day = await sampleDay(db);
      const out: Extract<TestResult, { ok: true }> & { errors: string[] } = { ok: true, attempts: [], errors: [] };
      if (provider.models.some((m) => m.kind === 'text')) {
        const r = await sampleText(db, day, provider.id);
        out.attempts.push(...r.attempts);
        if (r.ok) out.text = r.value.text;
        else out.errors.push(`Metin: ${chainFailureText(r.reason)}`);
      }
      if (provider.models.some((m) => m.kind === 'image')) {
        const r = await sampleImage(db, day, provider.id);
        out.attempts.push(...r.attempts.filter((a) => a.candidate.providerId === provider.id));
        if (r.ok) {
          const at = r.value.attribution;
          tempFiles.current.forEach(deleteMedia);
          tempFiles.current = [r.value.fileName];
          out.fileName = r.value.fileName;
          out.source = at ? (at.author ? `${at.sourceName} · ${at.author}` : at.sourceName) : undefined;
          await saveToGallery(db, { fileName: r.value.fileName, origin: 'generated', topic: day.name, providerName: provider.name, prompt: provider.id === 'pexels' || provider.id === 'pixabay' ? `Stok araması: ${r.brief.stockQuery}` : r.brief.imagePrompt, author: at?.author ?? null, sourceUrl: at?.sourceUrl ?? null });
        } else out.errors.push(`Görsel: ${chainFailureText(r.reason)}`);
      }
      const anyOk = !!out.text || !!out.fileName;
      setResult(anyOk ? { ...out, partial: out.errors.join('\n') || undefined } : { ok: false, message: out.errors.join('\n'), attempts: out.attempts });
      // Test başarılı ama hizmet sırada kapalıysa: sıradaki yerinde kullanılmaz; açmayı öner.
      if (anyOk && s && !s.enabled) {
        Alert.alert('Test başarılı', `${provider.name} şu an kapalı olduğu için sırada kullanılmıyor. Açılsın mı?`, [
          { text: 'Kapalı kalsın', style: 'cancel' },
          {
            text: 'Aç',
            onPress: async () => {
              await setProviderEnabled(db, provider.id, true);
              reload();
            },
          },
        ]);
      }
    } catch (e) {
      setResult({ ok: false, message: e instanceof Error ? e.message : String(e), attempts: [] });
    } finally {
      setTesting(false);
      reload();
    }
  };

  const remove = () => {
    Alert.alert('Anahtar silinsin mi?', `${provider.name} anahtarı ${Platform.OS === 'web' ? 'sunucudan' : "bu iPhone'dan"} silinecek.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await deleteKeys(provider);
          setResult(null);
          await loadKeys();
          await reload();
        },
      },
    ]);
  };

  return (
    <Screen title={provider.name} hasNativeHeader headerRight={badge ? <Badge label={badge.label} tone={badge.tone} /> : undefined}>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ gap: t.spacing.lg }}>
        {provider.custom ? (
          <Card style={{ flexDirection: 'row', gap: t.spacing.md, backgroundColor: t.colors.warningSoft }}>
            <Icon name="info" size={20} color={t.colors.warning} />
            <AppText variant="caption" color="text" style={{ flex: 1 }}>
              Metin istekleriniz ve anahtarınız girdiğiniz adrese gönderilir. "Ücretsiz token", çekiliş, kripto ödeme ya da anahtar yeniden satışı sunan aracı siteleri girmeyin; anahtarı doğrudan hizmetin kendi sitesinden alın.{stored.baseUrl ? `\nKayıtlı adres: ${stored.baseUrl}` : ''}
            </AppText>
          </Card>
        ) : null}

        {provider.paid ? (
          <Card style={{ flexDirection: 'row', gap: t.spacing.md, backgroundColor: t.colors.warningSoft }}>
            <Icon name="info" size={20} color={t.colors.warning} />
            <AppText variant="caption" color="text" style={{ flex: 1 }}>
              Ücretli hizmet: Ürettiğiniz her görsel bu sağlayıcıdaki hesabınızdan ücretlendirilir. Varsayılan olarak kapalıdır; "Sırada kullan"ı açmadıkça hiç kullanılmaz. Açıksa uygulama günde en fazla 20 görsel üretir.
            </AppText>
          </Card>
        ) : null}

        {provider.experimental ? (
          <Card style={{ flexDirection: 'row', gap: t.spacing.md, backgroundColor: t.colors.warningSoft }}>
            <Icon name="info" size={20} color={t.colors.warning} />
            <AppText variant="caption" color="text" style={{ flex: 1 }}>
              Deneysel: Ücretsiz kullanım koşulları sık değişiyor, bu yüzden varsayılan olarak kapalı. İsterseniz açabilirsiniz.
            </AppText>
          </Card>
        ) : null}

        {s ? (
          <Card padded={false}>
            <SwitchRow
              title="Sırada kullan"
              subtitle={s.enabled ? 'Sırası geldiğinde otomatik denenir.' : 'Otomatik sırada atlanır.'}
              value={s.enabled}
              onValueChange={async (v) => {
                await setProviderEnabled(db, provider.id, v);
                reload();
              }}
              last
            />
          </Card>
        ) : null}

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">Anahtar nasıl alınır?</AppText>
          {provider.guide.map((step, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: t.spacing.md }}>
              <AppText variant="bodyStrong" color="primary" style={{ width: 18 }}>
                {i + 1}
              </AppText>
              <AppText variant="callout" style={{ flex: 1 }}>
                {step}
              </AppText>
            </View>
          ))}
          {provider.signupUrl ? (
            <Button title="Kayıt sayfasını aç" variant="secondary" icon="external" onPress={() => Linking.openURL(provider.signupUrl)} />
          ) : null}
        </Card>

        {provider.paid && provider.pricing ? (
          <PriceCard
            provider={provider}
            usedToday={s?.models.find((m) => m.model.kind === 'image')?.availability.used ?? 0}
            dailyLimit={s?.models.find((m) => m.model.kind === 'image')?.model.dailyLimit ?? provider.models.find((m) => m.kind === 'image')?.dailyLimit ?? null}
            customModel={stored.model?.trim() || null}
          />
        ) : null}

        {provider.freeTier ? (
          <Card style={{ gap: t.spacing.xs, backgroundColor: t.colors.successSoft }}>
            <AppText variant="bodyStrong">{provider.freeTier.recurring ? 'Ücretsiz hak (yenilenir)' : 'Ücretsiz hak (tek seferlik)'}</AppText>
            <AppText variant="caption" color="text">
              {provider.freeTier.text}
            </AppText>
            <AppText variant="caption" color="textSecondary">
              Sağlayıcılar bu hakları sık değiştirir ({provider.freeTier.checkedAt} itibarıyla). Aşağıdaki sınırla ücretsiz hakkın üstüne çıkılmasını engelleyebilirsiniz.
            </AppText>
            {provider.freeTier.url ? (
              <Button title="Sağlayıcının sayfası" variant="ghost" size="small" icon="external" style={{ alignSelf: 'flex-start' }} onPress={() => Linking.openURL(provider.freeTier!.url!)} />
            ) : null}
          </Card>
        ) : null}

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">Kullanım sınırı</AppText>
          <AppText variant="caption" color="textSecondary">
            {`Sınıra ulaşınca bu hizmet atlanır, sıradaki hizmet denenir. Boş bırakırsanız ${
              provider.models.some((m) => m.dailyLimit !== null)
                ? `varsayılan günlük sınır (${provider.models.map((m) => m.dailyLimit).filter((x) => x !== null).join(' / ')}) geçerli olur`
                : 'sınır uygulanmaz (sağlayıcı kotası doldurunca atlanır)'
            }. Bu ay ${monthUsed} istek yapıldı.`}
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            <View style={{ flex: 1 }}>
              <TextField label="Günde en fazla" value={dailyDraft} onChangeText={setDailyDraft} keyboardType="number-pad" placeholder="varsayılan" />
            </View>
            <View style={{ flex: 1 }}>
              <TextField label="Ayda en fazla" value={monthlyDraft} onChangeText={setMonthlyDraft} keyboardType="number-pad" placeholder="sınırsız" />
            </View>
          </View>
          <Button title="Sınırı kaydet" variant="secondary" size="small" onPress={saveLimits} />
          {limitMsg ? (
            <AppText variant="caption" color="success">
              {limitMsg}
            </AppText>
          ) : null}
        </Card>

        <View style={{ gap: t.spacing.md }}>
          {provider.keyFields.map((f) => (
            <TextField
              key={f.id}
              label={f.optional ? `${f.label} (isteğe bağlı)` : f.label}
              value={values[f.id] ?? ''}
              onChangeText={(v) => setValues((prev) => ({ ...prev, [f.id]: v }))}
              placeholder={stored[f.id] ? 'Kayıtlı — değiştirmek için yenisini yapıştırın' : f.placeholder}
              secureTextEntry={f.secret !== false}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              textContentType="none"
            />
          ))}
          <AppText variant="caption" color="textSecondary">
            {Platform.OS === 'web'
              ? 'Anahtarlar Agently sunucusunda şifreli saklanır; tarayıcıda tutulmaz.'
              : "Anahtarlar bu iPhone'un güvenli deposunda (Keychain) saklanır; eşitlemeyle başka cihazlara gitmez."}{' '}
            Yedek dosyasına yalnızca "Anahtarları ve bağlantıları da ekle" açıkken, parolanızla şifrelenerek girer.
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            <Button title="Kaydet" flex disabled={!dirty} loading={saving} onPress={save} />
            <Button title="Test et" variant="secondary" flex disabled={!canTest} loading={testing} onPress={test} />
          </View>
          <AppText variant="caption" color="textSecondary">
            Test, günlük haklarınızdan bir tane kullanır.
          </AppText>
        </View>

        {result ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="bodyStrong" color={result.ok ? 'success' : 'danger'}>
              {result.ok ? 'Çalışıyor' : 'Çalışmadı'}
            </AppText>
            {!result.ok ? <AppText variant="callout">{result.message}</AppText> : null}
            {result.ok && result.partial ? (
              <AppText variant="caption" color="warning">
                {result.partial}
              </AppText>
            ) : null}
            {result.ok && result.text ? <AppText variant="callout">{result.text}</AppText> : null}
            {result.ok && result.fileName ? (
              <Image
                source={{ uri: mediaUri(result.fileName) }}
                style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}
                contentFit="cover"
              />
            ) : null}
            {result.ok && result.source ? (
              <AppText variant="caption" color="textSecondary">
                Kaynak: {result.source}
              </AppText>
            ) : null}
            <AttemptList attempts={result.attempts} />
          </Card>
        ) : null}

        {s ? (
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="heading">Kullanım</AppText>
            {s.models.map((m) => {
              const a = m.availability;
              return (
                <View key={m.model.id} style={{ gap: 2 }}>
                  <AppText variant="label">{m.model.kind === 'image' ? 'Görsel' : 'Metin'}</AppText>
                  <AppText variant="caption" color="textSecondary">
                    {a.status !== 'ok'
                      ? `Kota doldu · yenilenme ${formatTime(a.until)}`
                      : a.limit !== null
                        ? `Bugün ${a.used} / ${a.limit} · kalan ${a.remaining}`
                        : `Bugün ${a.used} kullanım · günlük sınır sağlayıcıya göre değişir`}
                  </AppText>
                  {m.lastError ? (
                    <AppText variant="caption" color="danger" numberOfLines={2}>
                      Son hata: {m.lastError}
                    </AppText>
                  ) : null}
                </View>
              );
            })}
          </Card>
        ) : null}

        {hasStored ? <Button title="Anahtarı sil" variant="danger" icon="trash" onPress={remove} /> : null}
      </View>
    </Screen>
  );
}
