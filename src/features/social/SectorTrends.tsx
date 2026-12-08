import React, { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, TextField } from '@/components';
import { formulaName } from '@/lib/ai/hooks';
import { DEFAULT_SECTOR_TAGS, MEDIA_TYPE_LABELS, normalizeTag, type SectorPost } from '@/lib/social/hashtagSearch';
import { useTheme } from '@/theme';
import { getSectorCache, prepareFromPattern, searchSector, tagsLeft, type SectorResult } from './hashtagService';

const topicOf = (tag: string) => ({ kasko: 'Kasko', sigorta: 'Sigorta', trafiksigortası: 'Trafik sigortası', dask: 'DASK' })[tag] ?? `#${tag}`;

/**
 * Gündem > "Sektörde öne çıkanlar": Instagram'da #kasko, #sigorta, #trafiksigortası (ve gündem etiketi) altında öne çıkan
 * gönderilerin ilk cümlesi, beğeni/yorum sayısı ve kalıbı. "Bu kalıpla bizimkini yaz" ile kendi içeriğimiz hazırlanır.
 */
export function SectorTrends({ extraTag, onPrepared }: { extraTag?: string | null; onPrepared: (dayId: string, start: string) => void | Promise<void> }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [res, setRes] = useState<SectorResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    getSectorCache(db).then(setRes);
    tagsLeft(db).then(setLeft).catch(() => {});
  }, [db]);

  const tags = [...DEFAULT_SECTOR_TAGS, ...(extraTag ? [normalizeTag(extraTag)] : [])];

  const run = async (force: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const r = await searchSector(db, tags, force);
      if (r.ok) setRes(r.result);
      else setError(r.message);
      setLeft(await tagsLeft(db));
    } finally {
      setBusy(false);
    }
  };

  const prepare = async (p: SectorPost) => {
    setPreparing(true);
    try {
      const r = await prepareFromPattern(db, p, topic);
      setOpen(null);
      await onPrepared(r.dayId, r.start);
    } finally {
      setPreparing(false);
    }
  };

  return (
    <Card style={{ gap: t.spacing.sm }}>
      <AppText variant="heading">Sektörde öne çıkanlar</AppText>
      <AppText variant="caption" color="textSecondary">
        {`Instagram'da ${tags.map((x) => `#${x}`).join(', ')} etiketlerinde en çok etkileşim alan gönderilerin ilk cümlesi ve kalıbı. Instagram 7 günde en fazla 30 farklı etiket aramaya izin verir${left !== null ? ` (kalan: ${left})` : ''}; görüntülenme sayısı ve hesap adı verilmez.`}
      </AppText>
      <Button title={res ? 'Yenile' : "Instagram'da öne çıkanları getir"} icon="refresh" variant="secondary" size="small" loading={busy} onPress={() => run(!!res)} style={{ alignSelf: 'flex-start' }} />
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
      {res?.notes.map((n) => (
        <AppText key={n} variant="caption" color="warning">
          {n}
        </AppText>
      ))}
      {res && res.posts.length === 0 && !error ? (
        <AppText variant="caption" color="textSecondary">
          Açıklaması olan gönderi bulunamadı.
        </AppText>
      ) : null}
      {res?.posts.map((p) => (
        <View key={p.id} style={{ gap: 4, paddingTop: t.spacing.sm, borderTopWidth: 1, borderTopColor: t.colors.border }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: t.spacing.sm }}>
            <Badge label={`#${p.tag}`} tone="neutral" />
            {formulaName(p.formula) ? <Badge label={formulaName(p.formula)} tone="info" /> : null}
            <AppText variant="caption" color="textTertiary">
              {[p.likes !== null ? `${p.likes} beğeni` : 'beğeni gizli', p.comments !== null ? `${p.comments} yorum` : '', MEDIA_TYPE_LABELS[p.mediaType] ?? ''].filter(Boolean).join(' · ')}
            </AppText>
          </View>
          <AppText variant="callout">{p.hook}</AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.md, alignItems: 'center' }}>
            {p.permalink ? (
              <Pressable onPress={() => Linking.openURL(p.permalink!).catch(() => {})} accessibilityRole="link" hitSlop={8}>
                <AppText variant="caption" color="primary">
                  Gönderiyi aç
                </AppText>
              </Pressable>
            ) : null}
            <Button
              title="Bu kalıpla bizimkini yaz"
              size="small"
              variant="ghost"
              icon="sparkle"
              onPress={() => {
                setOpen(p.id);
                setTopic(topicOf(p.tag));
              }}
            />
          </View>
          {open === p.id ? (
            <View style={{ gap: t.spacing.sm }}>
              <TextField label="Konumuz" value={topic} onChangeText={setTopic} placeholder="ör. Kasko yenileme" />
              <AppText variant="caption" color="textSecondary">
                Bugün için içerik açılır; metin bu gönderinin ilk cümle biçimiyle ama kendi sözlerimizle yazılır (kelimeleri, iddiaları ve rakamları kopyalanmaz).
              </AppText>
              <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
                <Button title="Vazgeç" variant="secondary" size="small" onPress={() => setOpen(null)} />
                <Button title="Hazırla" size="small" icon="sparkle" flex loading={preparing} disabled={!topic.trim()} onPress={() => prepare(p)} />
              </View>
            </View>
          ) : null}
        </View>
      ))}
      {res ? (
        <AppText variant="caption" color="textTertiary">
          {`Son arama: ${new Date(res.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}
        </AppText>
      ) : null}
    </Card>
  );
}
