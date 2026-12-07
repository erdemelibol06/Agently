import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, SwitchRow } from '@/components';
import { formatTime } from '@/features/ai/status';
import {
  getReminderEnabled,
  getScans,
  getSourceItems,
  scanAll,
  setReminderEnabled,
  SOURCES,
  type ScanProgress,
  type SourceItem,
  type SourceScan,
} from '@/features/sources/sourceService';
import { setMonthlySourceReminder } from '@/lib/notifications';
import { useTheme } from '@/theme';
import { SectionScaffold, type SectionProps } from './SectionScaffold';

export function SourcesSection({ chrome }: SectionProps) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [items, setItems] = useState<SourceItem[]>([]);
  const [scans, setScans] = useState<SourceScan[]>([]);
  const [reminder, setReminder] = useState(true);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    const [i, s, r] = await Promise.all([getSourceItems(db), getScans(db), getReminderEnabled(db)]);
    setItems(i);
    setScans(s);
    setReminder(r);
  }, [db]);

  useEffect(() => {
    load();
  }, [load]);

  const scan = async () => {
    setResult(null);
    setProgress({ done: 0, total: SOURCES.length, current: null });
    try {
      const r = await scanAll(db, setProgress);
      setResult(
        r.failed === SOURCES.length
          ? 'Kaynaklara ulaşılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.'
          : `${r.newCount > 0 ? `${r.newCount} yeni belge bulundu.` : 'Yeni belge yok.'}${r.failed > 0 ? ` ${r.failed} kaynağa ulaşılamadı.` : ''}`,
      );
      await load();
    } finally {
      setProgress(null);
    }
  };

  const lastScan = scans.reduce<string | null>((a, s) => (!a || s.scannedAt > a ? s.scannedAt : a), null);
  const newItems = items.filter((i) => i.isNew);
  const list = showAll ? items : newItems.length > 0 ? newItems : items.slice(0, 8);

  return (
    <SectionScaffold
      chrome={chrome}
      title="Kaynak güncelleme"
      subtitle="TSB genel şartları ile SEDDK yönetmelik, genelge, tebliğ ve duyuruları taranır; yeni belgeler burada listelenir ve ilgili sigorta ürünü (İçerik > Sigorta ürünleri) kontrol için işaretlenir; o ürünün içeriklerinde Havuz'da uyarı çıkar."
      submitLabel={chrome.mode === 'settings' ? 'Tamam' : undefined}
      onSubmit={async () => {
        await setReminderEnabled(db, reminder);
        await setMonthlySourceReminder(reminder);
        return true;
      }}
    >
      <Card style={{ gap: t.spacing.md }}>
        <AppText variant="bodyStrong">{lastScan ? `Son tarama: ${formatTime(lastScan)}` : 'Henüz taranmadı'}</AppText>
        <AppText variant="caption" color="textSecondary">
          Tarama uygulama açıkken yapılır ve birkaç dakika sürebilir.{lastScan ? '' : ' İlk tarama bir kez yapılır; sonra her ay yeni belgeler kontrol edilir.'}
        </AppText>
        {progress ? (
          <View style={{ gap: t.spacing.xs }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: t.colors.surfaceMuted, overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(4, Math.round((progress.done / progress.total) * 100))}%`, height: 6, backgroundColor: t.colors.primary }} />
            </View>
            <AppText variant="caption" color="textSecondary">
              {progress.current ? `Taranıyor: ${progress.current}` : 'Bitiriliyor…'}
            </AppText>
          </View>
        ) : null}
        {result ? <AppText variant="callout">{result}</AppText> : null}
        <Button title={lastScan ? 'Kaynakları güncelle' : 'İlk taramayı başlat'} icon="refresh" loading={!!progress} onPress={scan} />
      </Card>

      <Card padded={false}>
        <SwitchRow title="Aylık hatırlatma" subtitle="Her ayın 1'i saat 12.00'de “Kaynakları güncelle” bildirimi." value={reminder} onValueChange={setReminder} last />
      </Card>

      {scans.length > 0 ? (
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary">
            Kaynaklar
          </AppText>
          {SOURCES.map((s) => {
            const sc = scans.find((x) => x.sourceId === s.id);
            return (
              <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                <AppText variant="callout" style={{ flex: 1 }}>
                  {s.name}
                </AppText>
                {sc ? (
                  sc.ok ? (
                    <Badge label={sc.newCount > 0 ? `${sc.newCount} yeni` : `${sc.itemCount} belge`} tone={sc.newCount > 0 ? 'info' : 'neutral'} />
                  ) : (
                    <Badge label="Ulaşılamadı" tone="warning" />
                  )
                ) : null}
              </View>
            );
          })}
        </Card>
      ) : null}

      {items.length > 0 ? (
        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            {newItems.length > 0 && !showAll ? 'Yeni belgeler' : 'Belgeler'}
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {list.map((it, i) => (
              <Pressable
                key={it.url}
                onPress={() => Linking.openURL(it.url)}
                accessibilityRole="link"
                style={({ pressed }) => ({
                  paddingHorizontal: t.spacing.lg,
                  paddingVertical: t.spacing.md,
                  gap: 4,
                  backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
                  borderBottomWidth: i === list.length - 1 ? 0 : StyleSheet.hairlineWidth,
                  borderBottomColor: t.colors.border,
                })}
              >
                <View style={{ flexDirection: 'row', gap: t.spacing.sm, alignItems: 'center' }}>
                  <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                    {SOURCES.find((s) => s.id === it.sourceId)?.name ?? it.sourceId}
                  </AppText>
                  {it.isNew ? <Badge label="Yeni" tone="info" /> : null}
                </View>
                <AppText variant="callout">{it.title}</AppText>
              </Pressable>
            ))}
          </Card>
          {items.length > list.length || showAll ? (
            <Button title={showAll ? 'Daha az göster' : `Tümünü göster (${items.length})`} variant="ghost" onPress={() => setShowAll((v) => !v)} />
          ) : null}
        </View>
      ) : null}
    </SectionScaffold>
  );
}
