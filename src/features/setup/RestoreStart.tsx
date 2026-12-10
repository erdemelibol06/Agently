import React, { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { reloadAppAsync } from 'expo';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, TextField } from '@/components';
import { openBackupSecrets } from '@/features/backup/secretsBackup';
import { pickBackup, restoreBackup, type PickedBackup } from '@/features/backup/backupService';
import { setSetting, SETTINGS } from '@/db/repositories';
import { useTheme } from '@/theme';

/**
 * Kurulumun ilk ekranı: telefonda (ya da eski telefonda) alınmış yedekle tüm ayarları tek seferde getirir;
 * kurulum adımları atlanır.
 */
export function RestoreStart() {
  const t = useTheme();
  const db = useSQLiteContext();
  const [picked, setPicked] = useState<Extract<PickedBackup, { status: 'ok' }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const web = Platform.OS === 'web';

  const pick = async () => {
    setMsg(null);
    setBusy(true);
    try {
      const r = await pickBackup(db);
      if (r.status === 'error') setMsg(r.error);
      if (r.status === 'ok') setPicked(r);
    } catch (e) {
      setMsg(`Dosya açılamadı: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      let secrets = null;
      if (picked.backup.secrets && pw) {
        setMsg('Parola doğrulanıyor…');
        await new Promise((r) => setTimeout(r, 60));
        secrets = openBackupSecrets(picked.backup.secrets, pw);
      }
      await restoreBackup(db, picked, (n) => setMsg(`Görseller yükleniyor · ${n}/${picked.summary.media}`), secrets);
      await setSetting(db, SETTINGS.setupCompleted, 'true');
      await reloadAppAsync('Yedek geri yüklendi').catch(() => {
        if (web) location.assign('/');
        else Alert.alert('Yedek geri yüklendi', 'Uygulamayı kapatıp yeniden açın.');
      });
    } catch (e) {
      setMsg(`Geri yükleme tamamlanamadı: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  };

  const created = picked ? new Date(picked.backup.createdAt).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <Card style={{ gap: t.spacing.sm, marginBottom: t.spacing.md }}>
      <AppText variant="bodyStrong">Telefonda kullandığınız bir Agently var mı?</AppText>
      <AppText variant="caption" color="textSecondary">
        {web
          ? 'Telefondaki uygulamada Ayarlar > Yedekleme > "Yedek al ve kaydet" ile aldığınız dosyayı (agently-yedek-….zip) seçin. Tüm ayarlarınız, ürünleriniz ve içerikleriniz gelir; kurulum adımları atlanır. Yedeği "Anahtarları ve bağlantıları da ekle" ile aldıysanız parolasını yazın, anahtarlar da gelir.'
          : 'Eski telefonda alınan yedek dosyasını (agently-yedek-….zip) seçin. Tüm ayarlarınız gelir; kurulum adımları atlanır.'}
      </AppText>
      {picked ? (
        <View style={{ gap: t.spacing.xs }}>
          <AppText variant="bodyStrong">{created} tarihli yedek</AppText>
          <AppText variant="caption" color="textSecondary">
            {picked.summary.posts} paylaşım · {picked.summary.products} eklenen ürün · {picked.summary.media ? `${picked.summary.media} görsel` : 'görsel dosyası yok'}
          </AppText>
          {picked.backup.secrets ? (
            <TextField
              label="Yedek parolası (anahtarlar için)"
              value={pw}
              onChangeText={setPw}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              hint="Boş bırakırsanız anahtarlar hariç her şey yüklenir."
            />
          ) : null}
          <Button title="Bu yedekle devam et" icon="refresh" onPress={restore} loading={busy} />
          <Button title="Başka dosya seç" variant="secondary" onPress={pick} disabled={busy} />
        </View>
      ) : (
        <Button title="Yedekten devam et" variant="secondary" icon="folder" onPress={pick} loading={busy} />
      )}
      {msg ? (
        <AppText variant="caption" color={busy ? 'textSecondary' : 'danger'}>
          {msg}
        </AppText>
      ) : null}
    </Card>
  );
}
