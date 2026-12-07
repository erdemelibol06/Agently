import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, EmptyState, IconButton, Screen, SegmentedControl, TextField } from '@/components';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { getPushToken, getTrends, prepareFromTrend, refreshTrends, setTrendStatus, type StoredTrend } from '@/features/trends/trendService';
import { keyOf } from '@/lib/pool/plan';
import { defaultTone, trafficLabel, type TrendTone } from '@/lib/trends';
import { useTheme } from '@/theme';

const KIND_LABEL = { spor: 'Spor', afet: 'Afet / hava', genel: 'Genel' } as const;
const TONES: { value: TrendTone; label: string }[] = [
  { value: 'kutlama', label: 'Tebrik' },
  { value: 'bilgi', label: 'Bilgi' },
  { value: 'gecmis', label: 'Geçmiş olsun' },
];

/** Gündemdeki (viral) konular: tek dokunuşla görsel ve metin hazırlanıp Havuz'a eklenir. */
export default function TrendsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [list, setList] = useState<StoredTrend[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [headline, setHeadline] = useState('');
  const [tone, setTone] = useState<TrendTone>('bilgi');
  const [showHidden, setShowHidden] = useState(false);
  const [tokenMsg, setTokenMsg] = useState<string | null>(null);

  const load = useCallback(async () => setList(await getTrends(db)), [db]);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    const r = await refreshTrends(db);
    if (!r.ok) setError(r.message);
    await load();
    setBusy(false);
  }, [db, load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  const startPrepare = (tr: StoredTrend) => {
    setOpen(tr.id);
    setHeadline(tr.title);
    setTone(defaultTone(tr.kind));
  };

  const prepare = async (tr: StoredTrend) => {
    const { dayId, start } = await prepareFromTrend(db, tr, headline, tone);
    const key = keyOf(dayId, start);
    engine.touch();
    await engine.start(key);
    setOpen(null);
    load();
    router.push({ pathname: '/havuz/[key]', params: { key } });
  };

  const copyToken = async () => {
    const r = await getPushToken();
    if (!r.ok) {
      setTokenMsg(r.message);
      return;
    }
    await Clipboard.setStringAsync(r.token);
    setTokenMsg('Kimlik kopyalandı. GitHub\'da EXPO_PUSH_TOKENS gizli değerine yapıştırın (GUNDEM.md, 3. adım).');
  };

  const visible = (list ?? []).filter((x) => !x.sensitive && x.status !== 'dismissed');
  const hidden = (list ?? []).filter((x) => x.sensitive || x.status === 'dismissed');

  const renderTrend = (tr: StoredTrend) => (
    <Card key={tr.id} style={{ gap: t.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
        <AppText variant="heading" style={{ flex: 1 }} numberOfLines={2}>
          {tr.title}
        </AppText>
        {tr.status === 'used' ? <Badge label="Hazırlandı" tone="success" /> : <Badge label={KIND_LABEL[tr.kind]} tone={tr.kind === 'afet' ? 'warning' : 'info'} />}
      </View>
      {tr.newsTitle ? (
        <AppText variant="callout" color="textSecondary">
          {tr.newsTitle}
          {tr.newsSource ? ` · ${tr.newsSource}` : ''}
        </AppText>
      ) : null}
      <AppText variant="caption" color="textTertiary">
        {[trafficLabel(tr.traffic), tr.sensitive ? 'Hassas konu (siyaset, ölüm, suç…)' : ''].filter(Boolean).join(' · ')}
      </AppText>

      {open === tr.id ? (
        <View style={{ gap: t.spacing.md, marginTop: t.spacing.xs }}>
          <TextField label="Görsel başlığı" value={headline} onChangeText={setHeadline} placeholder="ör. Tebrikler Fenerbahçe" />
          <SegmentedControl options={TONES} value={tone} onChange={setTone} accessibilityLabel="Paylaşımın tonu" />
          <AppText variant="caption" color="textSecondary">
            Bugün için bir içerik oluşturulur; 3 görsel ve paylaşım metni Havuz'da hazırlanır. Kulüp arması, logo ve gerçek kişi kullanılmaz.
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            <Button title="Vazgeç" variant="secondary" onPress={() => setOpen(null)} />
            <Button title="Hazırla" icon="sparkle" flex onPress={() => prepare(tr)} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          {tr.status !== 'dismissed' ? (
            <Button title="Gizle" variant="secondary" size="small" onPress={async () => { await setTrendStatus(db, tr.id, 'dismissed'); load(); }} />
          ) : (
            <Button title="Geri al" variant="secondary" size="small" onPress={async () => { await setTrendStatus(db, tr.id, 'new'); load(); }} />
          )}
          <Button
            title={tr.status === 'used' ? 'Yeniden hazırla' : 'İçerik hazırla'}
            size="small"
            icon="sparkle"
            flex
            onPress={() =>
              tr.sensitive
                ? Alert.alert('Hassas konu', 'Bu konu siyaset, ölüm ya da suç içerebilir. Kurumsal hesapta paylaşmanız önerilmez. Yine de hazırlansın mı?', [
                    { text: 'Vazgeç', style: 'cancel' },
                    { text: 'Hazırla', onPress: () => startPrepare(tr) },
                  ])
                : startPrepare(tr)
            }
          />
        </View>
      )}
    </Card>
  );

  return (
    <Screen title="Gündem" subtitle="Türkiye'de şu an öne çıkan konular" hasNativeHeader headerRight={<IconButton icon="refresh" label="Yenile" onPress={refresh} />}>
      <View style={{ gap: t.spacing.lg }}>
        {error ? (
          <AppText variant="callout" color="danger">
            {error}
          </AppText>
        ) : null}
        {list === null || (busy && list.length === 0) ? (
          <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.huge }} />
        ) : visible.length === 0 ? (
          <EmptyState icon="sparkle" title="Şu an öne çıkan konu yok" message="Biraz sonra yenileyin. Kaynak: Google Türkiye günlük gündem listesi." />
        ) : (
          visible.map(renderTrend)
        )}

        {hidden.length > 0 ? (
          <Button
            title={showHidden ? 'Gizlenen ve hassas konuları kapat' : `Gizlenen ve hassas konular (${hidden.length})`}
            variant="ghost"
            onPress={() => setShowHidden((v) => !v)}
          />
        ) : null}
        {showHidden ? hidden.map(renderTrend) : null}

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">Otomatik bildirim</AppText>
          <AppText variant="caption" color="textSecondary">
            GitHub üzerindeki ücretsiz görev gündemi saatte bir kontrol eder; yeni bir konu öne çıkınca (ör. maç galibiyeti, milli maç) telefonunuza bildirim gelir. Gece 23.00–08.00 arası bildirim gönderilmez. Siyaset, ölüm ve suç haberleri bildirilmez.
          </AppText>
          <Button title="Bildirim kimliğini kopyala" variant="secondary" icon="key" onPress={copyToken} />
          {tokenMsg ? (
            <AppText variant="caption" color="textSecondary">
              {tokenMsg}
            </AppText>
          ) : null}
        </Card>
      </View>
    </Screen>
  );
}
