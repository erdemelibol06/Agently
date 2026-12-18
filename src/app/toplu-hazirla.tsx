import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, Screen, type BadgeTone } from '@/components';
import { MediaThumb } from '@/features/media/MediaThumb';
import { usePoolEngine, usePoolState } from '@/features/pool/PoolContext';
import { bulkApprove, toBulkRow, type BulkOutcome } from '@/features/pool/bulkService';
import { usePoolData } from '@/features/pool/usePoolData';
import { useExporter } from '@/features/templates/ExportProvider';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { BULK_DAYS, BULK_STATUS_LABELS, bulkStatus, bulkWindow, defaultSelection, SELECTABLE, type BulkStatus } from '@/lib/pool/bulk';
import { useTheme } from '@/theme';

const TONES: Record<BulkStatus, BadgeTone> = {
  ready: 'success',
  'needs-text': 'info',
  banned: 'danger',
  source: 'warning',
  waiting: 'neutral',
  'no-image': 'neutral',
};

/** Toplu hazırlama: önümüzdeki 2 haftanın içerikleri tek dokunuşla onaylanıp Onaylandı bölümüne geçer. */
export default function BulkPrepareScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const exporter = useExporter();
  const engine = usePoolEngine();
  const es = usePoolState();
  const { entries, reload } = usePoolData();
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [results, setResults] = useState<BulkOutcome[] | null>(null);
  const stopRef = useRef(false);

  const rows = useMemo(() => bulkWindow((entries ?? []).map(toBulkRow), todayIso(), BULK_DAYS), [entries]);

  // İlk açılışta onaylanabilir günlerin hepsi seçili gelir; sonradan hazır olan günler de seçime eklenir.
  const seenRef = useRef(new Set<string>());
  useEffect(() => {
    if (!entries || running) return;
    const ready = defaultSelection(rows);
    const fresh = [...ready].filter((k) => !seenRef.current.has(k));
    fresh.forEach((k) => seenRef.current.add(k));
    setSelected((prev) => {
      const next = new Set(prev ?? []);
      for (const k of fresh) next.add(k);
      for (const k of next) if (!ready.has(k)) next.delete(k);
      return next;
    });
  }, [entries, rows, running]);

  const sel = selected ?? new Set<string>();
  const chosen = rows.filter((r) => sel.has(r.key));
  const waiting = rows.filter((r) => bulkStatus(r) === 'waiting').length;
  const needsText = chosen.filter((r) => bulkStatus(r) === 'needs-text').length;

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const run = async () => {
    stopRef.current = false;
    setResults(null);
    setRunning(true);
    try {
      const out = await bulkApprove(db, exporter, chosen, (done, total, name) => setProgress({ done, total, name }), () => stopRef.current);
      setResults(out);
      engine.touch();
      await reload();
    } catch (e) {
      Alert.alert('Toplu hazırlama yarıda kaldı', (e as Error).message);
      engine.touch();
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  const okCount = results?.filter((r) => r.ok).length ?? 0;
  const failed = (results ?? []).filter((r): r is Extract<BulkOutcome, { ok: false }> => !r.ok);

  const footer = running ? (
    <View style={{ gap: t.spacing.sm }}>
      <AppText variant="caption" color="textSecondary" style={{ textAlign: 'center' }}>
        {progress ? `${progress.done + 1 > progress.total ? progress.total : progress.done + 1}/${progress.total} · ${progress.name || 'Bitiriliyor'}` : 'Başlıyor…'}
      </AppText>
      <Button title="Durdur" variant="secondary" onPress={() => (stopRef.current = true)} />
    </View>
  ) : (
    <Button title={chosen.length > 0 ? `Seçilenleri hazırla (${chosen.length})` : 'Gün seçin'} disabled={chosen.length === 0} onPress={run} />
  );

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader footer={footer}>
        <View style={{ gap: t.spacing.xl }}>
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="title" accessibilityRole="header">
              Toplu hazırla
            </AppText>
            <AppText color="textSecondary">
              Önümüzdeki {BULK_DAYS} günün içerikleri tek seferde hazırlanır: her gün için seçtiğiniz (seçmediyseniz ilk) görsel şablonla kaydedilir, metni yoksa yazılır ve
              içerik Havuz'daki Onaylandı bölümüne geçer. Sonra orada tek tek bakıp düzeltebilirsiniz.
            </AppText>
          </View>

          {results ? (
            <Card style={{ gap: t.spacing.sm }}>
              <AppText variant="heading">{okCount > 0 ? `${okCount} içerik onaylandı` : 'Hiçbir içerik eklenemedi'}</AppText>
              {failed.map((f) => (
                <AppText key={f.key} variant="caption" color="textSecondary">
                  • {f.name}: {f.reason}
                </AppText>
              ))}
              {okCount > 0 ? <Button title="Onaylandı bölümünü aç" variant="secondary" onPress={() => router.navigate({ pathname: '/havuz', params: { bolum: 'onayli', t: String(Date.now()) } })} /> : null}
            </Card>
          ) : null}

          {needsText > 0 && !running ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
              <Icon name="info" size={20} color={t.colors.textSecondary} strokeWidth={2} />
              <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                {needsText} günün metni henüz yazılmadı; hazırlarken yapay zekâ ile yazılacak.
              </AppText>
            </View>
          ) : null}

          {waiting > 0 && !es.auto ? (
            <Card style={{ gap: t.spacing.sm }}>
              <AppText variant="caption" color="textSecondary">
                {waiting} günün görseli henüz hazırlanmadı. Görsel üretimi durdurulmuş.
              </AppText>
              <Button title="Görsel üretimini başlat" size="small" variant="secondary" onPress={() => engine.start()} />
            </Card>
          ) : null}

          {entries && rows.length === 0 ? (
            <Card>
              <AppText color="textSecondary">Önümüzdeki {BULK_DAYS} günde onaylanabilecek içerik yok; hepsi zaten onaylandı.</AppText>
            </Card>
          ) : null}

          {rows.length > 0 ? (
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {rows.map((r, i) => {
              const status = bulkStatus(r);
              const can = SELECTABLE.includes(status);
              const on = sel.has(r.key);
              const item = r.entry.selected ?? r.entry.items[0];
              return (
                <Pressable
                  key={r.key}
                  disabled={!can || running}
                  onPress={() => toggle(r.key)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: !can }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: t.spacing.md,
                    padding: t.spacing.md,
                    borderBottomWidth: i === rows.length - 1 ? 0 : 1,
                    borderBottomColor: t.colors.border,
                    opacity: can ? 1 : 0.6,
                  }}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 7,
                      borderWidth: 2,
                      borderColor: on ? t.colors.primary : t.colors.border,
                      backgroundColor: on ? t.colors.primary : 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {on ? <Icon name="check" size={16} color={t.colors.onPrimary} strokeWidth={3} /> : null}
                  </View>
                  {item ? (
                    <MediaThumb fileName={item.fileName} kind={item.kind} thumbFile={item.thumbFile} style={{ width: 44, height: 55, borderRadius: 8, backgroundColor: t.colors.surfaceMuted }} />
                  ) : (
                    <View style={{ width: 44, height: 55, borderRadius: 8, backgroundColor: t.colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="image" size={18} color={t.colors.textSecondary} />
                    </View>
                  )}
                  <View style={{ flex: 1, gap: 4 }}>
                    <AppText variant="label" numberOfLines={2}>
                      {r.entry.occurrence.name}
                    </AppText>
                    <AppText variant="caption" color="textSecondary">
                      {formatLong(r.start)}
                    </AppText>
                    <View style={{ flexDirection: 'row' }}>
                      <Badge label={BULK_STATUS_LABELS[status]} tone={TONES[status]} />
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </Card>
          ) : null}
        </View>
      </Screen>
    </>
  );
}
