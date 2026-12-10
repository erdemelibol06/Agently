import React, { useCallback, useState } from 'react';
import { Alert, Platform, View } from 'react-native';

const WEB = Platform.OS === 'web';
import { reloadAppAsync } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, Screen, SwitchRow } from '@/components';
import { adoptOrphanMedia, createBackup, lastBackupAt, pickBackup, previewBackup, restoreBackup, type BackupPreview, type PickedBackup } from '@/features/backup/backupService';
import { daysSince, formatBytes } from '@/lib/backup';
import { useTheme } from '@/theme';

function lastText(iso: string | null): string {
  const d = daysSince(iso, new Date());
  if (d === null) return 'Henüz yedek alınmadı';
  const date = new Date(iso!).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  return d === 0 ? `Son yedek: bugün (${date})` : `Son yedek: ${d} gün önce (${date})`;
}

/** Yedekleme ve geri yükleme: tüm uygulama verisi tek dosyada, iCloud Drive'a ya da istenen yere kaydedilir. */
export default function BackupScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [last, setLast] = useState<string | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [includeMedia, setIncludeMedia] = useState(true);
  const [busy, setBusy] = useState<'backup' | 'pick' | 'restore' | 'adopt' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Extract<PickedBackup, { status: 'ok' }> | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLast(await lastBackupAt(db));
    setPreview(await previewBackup(db).catch(() => null));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const adopt = async () => {
    setError(null);
    setBusy('adopt');
    try {
      const n = await adoptOrphanMedia(db);
      Alert.alert('Galeriye eklendi', `${n} eski görsel Galeri'ye eklendi. Artık yedeğe ve web'e de girer.`);
      await load();
    } catch (e) {
      setError(`Eklenemedi: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const backup = async () => {
    setError(null);
    setBusy('backup');
    try {
      const r = await createBackup(db, {
        includeMedia,
        onFolder: () => setProgress('Yedek hazırlanıyor…'),
        onProgress: (d, total) => setProgress(`Görseller ekleniyor · ${d + 1}/${total}`),
      });
      if (r.status === 'saved') Alert.alert('Yedek kaydedildi', `${r.fileName}${r.folder ? `\n\nKlasör: ${r.folder}` : ''}`);
      if (r.status === 'shared') Alert.alert('Yedek hazır', `${r.fileName}\n\nMenüden "Dosyalara Kaydet"i seçtiyseniz yedek seçtiğiniz klasördedir.`);
      await load();
    } catch (e) {
      setError(`Yedek hazırlanamadı: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const pick = async () => {
    setError(null);
    setPicked(null);
    setBusy('pick');
    try {
      const r = await pickBackup(db);
      if (r.status === 'error') setError(r.error);
      if (r.status === 'ok') setPicked(r);
    } catch (e) {
      setError(`Dosya açılamadı: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const doRestore = async () => {
    if (!picked) return;
    setBusy('restore');
    try {
      await restoreBackup(db, picked, (n) => setProgress(`Görseller yükleniyor · ${n}/${picked.summary.media}`));
      // Tüm ekranlar ve bildirimler yedekteki verilerle yeniden kurulsun.
      await reloadAppAsync('Yedek geri yüklendi').catch(() => {
        setPicked(null);
        Alert.alert('Yedek geri yüklendi', 'Değişikliklerin tamamen görünmesi için uygulamayı kapatıp yeniden açın.');
      });
    } catch (e) {
      setError(`Geri yükleme tamamlanamadı: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const confirmRestore = () =>
    Alert.alert('Yedek geri yüklensin mi?', 'Bu telefondaki uygulama verileri yedekteki verilerle değiştirilir. Bu işlem geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Geri yükle', style: 'destructive', onPress: doRestore },
    ]);

  const createdText = picked ? new Date(picked.backup.createdAt).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <Screen hasNativeHeader>
      <View style={{ gap: t.spacing.xl }}>
        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="title" accessibilityRole="header">
            Yedekleme
          </AppText>
          <AppText color="textSecondary">
            {WEB
              ? 'Telefonda aldığınız yedeği buradan geri yükleyerek verilerinizi web sürümüne taşıyabilirsiniz. Web\'deki verilerin yedeği bilgisayarınıza indirilir.'
              : 'Uygulamadaki her şey yalnızca bu telefonda durur. Telefon değişir ya da uygulama silinirse kaybolmaması için düzenli yedek alın.'}
          </AppText>
        </View>

        <Card style={{ gap: t.spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
            <Icon name="download" size={20} color={t.colors.primary} strokeWidth={2} />
            <AppText variant="heading">Yedek al</AppText>
          </View>
          <AppText variant="caption" color="textSecondary">
            {lastText(last)}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {WEB
              ? 'Acente bilgileri, ürünler, şablon ayarları, özel günler, sahneler ve hazır paylaşımlar tek bir ZIP dosyasına yazılır ve bilgisayarınızın İndirilenler klasörüne iner.'
              : 'Acente bilgileri, ürünler, şablon ayarları, özel günler, sahneler ve hazır paylaşımlar tek bir ZIP dosyasına yazılır. Düğmeye basınca Dosyalar penceresi açılır: iCloud Drive\'da bir klasör seçip "Aç"a basın, yedek doğrudan oraya kaydedilir.'}
          </AppText>
          <SwitchRow
            title="Görselleri ve fotoğrafları da ekle"
            subtitle={
              preview
                ? preview.mediaCount > 0
                  ? `${preview.mediaCount} dosya · telefonda ${formatBytes(preview.mediaBytes)}; görseller yedekte sıkıştırılır, dosya çok daha küçük olur`
                  : 'Eklenecek görsel yok'
                : 'Hesaplanıyor…'
            }
            value={includeMedia}
            onValueChange={setIncludeMedia}
            last
          />
          <Button title="Yedek al ve kaydet" icon="download" onPress={backup} loading={busy === 'backup'} disabled={busy !== null} />
        </Card>

        {preview && preview.orphanCount > 0 ? (
          <Card style={{ gap: t.spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <Icon name="image" size={20} color={t.colors.primary} strokeWidth={2} />
              <AppText variant="heading">Telefonda kalan eski görseller</AppText>
            </View>
            <AppText variant="caption" color="textSecondary">
              {`Telefonda hiçbir içeriğe bağlı olmayan ${preview.orphanCount} görsel/video var (${formatBytes(preview.orphanBytes)}). Silinmiş, değiştirilmiş ya da tarihi geçmiş içeriklerden kalmış olabilirler. Uygulamada görünmedikleri için yedeğe girmiyorlar. Galeri'ye eklerseniz görünür olurlar, yedeğe ve web'e de girerler.`}
            </AppText>
            <Button title="Galeriye ekle" icon="image" variant="secondary" onPress={adopt} loading={busy === 'adopt'} disabled={busy !== null} />
          </Card>
        ) : null}

        <Card style={{ gap: t.spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
            <Icon name="refresh" size={20} color={t.colors.primary} strokeWidth={2} />
            <AppText variant="heading">Yedekten geri yükle</AppText>
          </View>
          <AppText variant="caption" color="textSecondary">
            {WEB
              ? 'Telefonda "Yedek al ve kaydet" ile aldığınız dosyayı (agently-yedek-….zip) bilgisayara aktarıp burada seçin. Görseller sunucuya yüklenir.'
              : 'Yeni telefonda uygulamayı kurduktan sonra yedek dosyasını (agently-yedek-….zip) seçin. Önceki sürümlerle alınmış .json yedekler de açılır.'}
          </AppText>
          {picked ? (
            <View style={{ gap: t.spacing.sm, padding: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
              <AppText variant="label">{createdText} tarihli yedek</AppText>
              <AppText variant="caption" color="textSecondary">
                {picked.summary.posts} paylaşım · {picked.summary.albums} albüm ({picked.summary.photos} fotoğraf) · {picked.summary.products} eklenen ürün ·{' '}
                {picked.summary.media > 0 ? `${picked.summary.media} görsel dosyası` : 'görsel dosyası yok'}
              </AppText>
              {picked.summary.media === 0 ? (
                <AppText variant="caption" color="warning">
                  Bu yedekte görseller yok; hazır paylaşımların ve albümlerin görselleri bu telefonda görünmeyebilir.
                </AppText>
              ) : null}
              <Button title="Bu yedeği geri yükle" variant="danger" onPress={confirmRestore} loading={busy === 'restore'} disabled={busy !== null} />
            </View>
          ) : (
            <Button title="Yedek dosyası seç" variant="secondary" icon="folder" onPress={pick} loading={busy === 'pick'} disabled={busy !== null} />
          )}
        </Card>

        {progress ? (
          <AppText variant="caption" color="textSecondary">
            {progress}
          </AppText>
        ) : null}
        {error ? (
          <AppText variant="caption" color="danger">
            {error}
          </AppText>
        ) : null}

        <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
          <Icon name="key" size={20} color={t.colors.textSecondary} strokeWidth={2} />
          <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
            Güvenliğiniz için yapay zekâ ve stok sitesi anahtarları ile Facebook bağlantısı yedeğe girmez. Yeni telefonda bunları yeniden girmeniz gerekir. Yedek dosyasında müşteri bilgisi yoktur.
          </AppText>
        </View>
      </View>
      <AppText variant="caption" color="textSecondary" style={{ textAlign: 'center' }}>
        Yedekleme sürümü: 10 Aralık · 4
      </AppText>
    </Screen>
  );
}
