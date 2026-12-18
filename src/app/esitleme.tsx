import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { reloadAppAsync } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Icon, Screen, TextField } from '@/components';
import { getSetting } from '@/db/repositories';
import { getTarget, lastSyncAt, pairPhone, resolveConflict, runSync, serverInfo, unpairPhone, type SyncOutcome } from '@/features/sync/syncService';
import { useSyncStatus } from '@/features/sync/syncStatus';
import { automationStatus, syncAutomation, type AutomationStatus } from '@/features/sync/automationService';
import { SYNC_KEYS } from '@/lib/sync';
import { account, addPasskey, type AccountInfo } from '@/lib/web/passkey';
import { useTheme } from '@/theme';

const WEB = Platform.OS === 'web';

const when = (v: number | string | null | undefined) =>
  v ? new Date(v).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '—';

const EVENTS: Record<string, string> = {
  login: 'Giriş',
  login_failed: 'Başarısız giriş denemesi',
  logout: 'Çıkış',
  logout_all: 'Diğer tüm cihazlardan çıkış',
  setup_done: 'İlk kurulum',
  setup_failed: 'Yanlış kurulum kodu',
  passkey_added: 'Passkey eklendi',
  passkey_deleted: 'Passkey silindi',
  recovery_used: 'Kurtarma kodu kullanıldı',
  recovery_failed: 'Yanlış kurtarma kodu',
  recovery_regenerated: 'Yeni kurtarma kodları',
  pair_code_created: 'Telefon eşleştirme kodu',
  device_paired: 'Telefon bağlandı',
  pair_failed: 'Yanlış eşleştirme kodu',
  session_revoked: 'Cihaz bağlantısı kaldırıldı',
  register_failed: 'Passkey kaydı başarısız',
  access_denied: 'İzinsiz erişim denemesi',
  move_created: 'Yeni adrese taşıma bağlantısı',
  move_claimed: 'Yeni adrese taşındı',
  move_failed: 'Geçersiz taşıma bağlantısı',
};

async function reload() {
  if (WEB) location.reload();
  else await reloadAppAsync('Eşitleme').catch(() => {});
}

/** Web ve eşitleme: telefonu web'e bağlama, eşitleme durumu; web'de ayrıca güvenlik (passkey, cihazlar, kurtarma kodları). */
export default function SyncScreen() {
  const t = useTheme();
  const db = useSQLiteContext();
  const status = useSyncStatus();
  const [paired, setPaired] = useState<boolean>(WEB);
  const [serverUrl, setServerUrl] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [info, setInfo] = useState<{ version: number; device: string | null; updatedAt: number | null } | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [auto, setAuto] = useState<AutomationStatus | null>(null);

  const load = useCallback(async () => {
    const target = await getTarget(db);
    setPaired(!!target);
    if (!WEB) setServerUrl((await getSetting(db, SYNC_KEYS.url).catch(() => null)) ?? '');
    setLast(await lastSyncAt(db));
    if (target) setInfo(await serverInfo(target).catch(() => null));
    if (target) {
      await syncAutomation(db).catch(() => {});
      setAuto(await automationStatus(db).catch(() => null));
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load().catch((e) => setMsg({ text: e instanceof Error ? e.message : String(e), error: true }));
    }, [load]),
  );

  const handle = async (o: SyncOutcome) => {
    if (o.kind === 'pulled') return reload();
    if (o.kind === 'conflict') {
      Alert.alert('İki cihazda da değişiklik var', 'Hangisi kalsın? Diğerindeki son değişiklikler silinir.', [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Sunucudakini al', onPress: () => run('server') },
        { text: 'Bu cihazdakini gönder', onPress: () => run('local') },
      ]);
      return;
    }
    setMsg({ text: o.kind === 'pushed' ? 'Değişiklikler sunucuya kaydedildi.' : 'Her şey güncel.' });
    await load();
  };

  const run = async (resolve?: 'server' | 'local') => {
    setBusy('sync');
    setMsg(null);
    try {
      await handle(resolve ? await resolveConflict(db, resolve) : await runSync(db, { allowPull: true }));
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const pair = async () => {
    setBusy('pair');
    setMsg(null);
    try {
      await pairPhone(db, serverUrl, code);
      setCode('');
      await load();
      await run();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const unpair = () =>
    Alert.alert('Web bağlantısı kaldırılsın mı?', 'Bu telefon artık web ile eşitlenmez. Telefondaki veriler silinmez.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          await unpairPhone(db);
          await load().catch(() => {});
        },
      },
    ]);

  return (
    <Screen hasNativeHeader>
      <View style={{ gap: t.spacing.xl }}>
        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="title" accessibilityRole="header">
            Web ve eşitleme
          </AppText>
          <AppText color="textSecondary">
            {WEB
              ? 'Web ve telefon aynı verileri kullanır: burada yaptığınız planlar telefonda, telefonda yaptıklarınız burada görünür. Eşitleme kendiliğinden yapılır.'
              : 'Telefonu web sürümüne bağlayın: içerikler, ayarlar ve görseller iki tarafta da aynı olur. Planlamayı bilgisayardan yapıp telefondan kontrol edebilirsiniz.'}
          </AppText>
        </View>

        {paired ? (
          <Card style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <Icon name="refresh" size={20} color={t.colors.primary} strokeWidth={2} />
              <AppText variant="heading">Eşitleme</AppText>
            </View>
            {!WEB ? (
              <AppText variant="caption" color="textSecondary">
                Bağlı: {serverUrl.replace(/^https:\/\//, '')}
              </AppText>
            ) : null}
            <AppText variant="caption" color="textSecondary">
              Bu cihazda son eşitleme: {when(last)}
            </AppText>
            <AppText variant="caption" color="textSecondary">
              Sunucuda son değişiklik: {info?.updatedAt ? `${when(info.updatedAt)}${info.device ? ` (${info.device})` : ''}` : info ? 'henüz yok' : '—'}
            </AppText>
            {status.error ? (
              <AppText variant="caption" color="danger">
                {status.error}
              </AppText>
            ) : null}
            <AppText variant="label">Otomatik Instagram aktarımı</AppText>
            <AppText variant="caption" color={auto?.last && auto.last.ok === false ? 'danger' : 'textSecondary'}>
              {auto?.enabled
                ? `Açık: Facebook'ta yayınlanan gönderiler telefon ve bilgisayar kapalıyken de birkaç dakika içinde Instagram'a aktarılır.${auto.last ? ` Son kontrol ${when(auto.last.at)}: ${auto.last.message}.` : ''}`
                : 'Kapalı: Ayarlar > Sosyal medya hesapları bölümünden Facebook Sayfanızı ve Instagram işletme hesabınızı bağlayınca kendiliğinden açılır.'}
            </AppText>
            <Button title="Şimdi eşitle" icon="refresh" onPress={() => run()} loading={busy === 'sync' || status.running} disabled={busy !== null} />
            {!WEB ? <Button title="Web bağlantısını kaldır" variant="ghost" onPress={unpair} disabled={busy !== null} /> : null}
          </Card>
        ) : (
          <Card style={{ gap: t.spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <Icon name="share" size={20} color={t.colors.primary} strokeWidth={2} />
              <AppText variant="heading">Web'e bağlan</AppText>
            </View>
            <AppText variant="caption" color="textSecondary">
              1. Bilgisayarda web sürümünü açın, Ayarlar &gt; Web ve eşitleme &gt; "Telefon ekle"ye basın.{'\n'}2. Orada görünen adresi ve 12 haneli kodu aşağıya yazın. Kod 10 dakika geçerlidir.
            </AppText>
            <TextField label="Web adresi" value={serverUrl} onChangeText={setServerUrl} placeholder="agently.….workers.dev" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
            <TextField label="Eşleştirme kodu" value={code} onChangeText={setCode} placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect={false} />
            <Button title="Bağlan" onPress={pair} loading={busy === 'pair'} disabled={busy !== null || !serverUrl.trim() || code.replace(/[^A-Za-z0-9]/g, '').length !== 12} />
          </Card>
        )}

        {msg ? (
          <AppText variant="caption" color={msg.error ? 'danger' : 'textSecondary'}>
            {msg.text}
          </AppText>
        ) : null}

        {WEB ? <WebSecurity /> : null}
      </View>
    </Screen>
  );
}

function WebSecurity() {
  const t = useTheme();
  const [acct, setAcct] = useState<AccountInfo | null>(null);
  const [pairCode, setPairCode] = useState<string | null>(null);
  const [pairHost, setPairHost] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAcct(await account.get());
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const doIt = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setErr(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const confirm = (title: string, body: string, action: string, fn: () => void) =>
    Alert.alert(title, body, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: action, style: 'destructive', onPress: fn },
    ]);

  const devices = acct?.sessions.filter((s) => s.kind !== 'recovery') ?? [];

  return (
    <>
      <Card style={{ gap: t.spacing.md }}>
        <AppText variant="heading">Telefon ekle</AppText>
        <AppText variant="caption" color="textSecondary">
          Telefondaki uygulamada Ayarlar &gt; Web ve eşitleme bölümünü açın, aşağıdaki adresi ve kodu yazın. Kod tek kullanımlıktır ve 10 dakika geçerlidir.
        </AppText>
        {pairCode ? (
          <View style={{ gap: t.spacing.xs, padding: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
            <AppText variant="caption" color="textSecondary">
              Web adresi
            </AppText>
            <AppText variant="bodyStrong" selectable>
              {pairHost ?? location.host}
            </AppText>
            <AppText variant="caption" color="textSecondary">
              Eşleştirme kodu
            </AppText>
            <AppText variant="title" selectable>
              {pairCode}
            </AppText>
          </View>
        ) : null}
        <Button title={pairCode ? 'Yeni kod üret' : 'Telefon ekle'} variant="secondary" onPress={() => doIt('pair', async () => {
            const r = await account.pairCode('Telefon');
            setPairHost(r.host ?? location.host);
            setPairCode(r.code);
          })} loading={busy === 'pair'} disabled={busy !== null} />
      </Card>

      <Card style={{ gap: t.spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
          <Icon name="key" size={20} color={t.colors.primary} strokeWidth={2} />
          <AppText variant="heading">Giriş ve güvenlik</AppText>
        </View>
        <AppText variant="caption" color="textSecondary">
          Web'e yalnızca kayıtlı passkey'lerle (Face ID, parmak izi, Windows Hello) girilir; şifre yoktur. Başka bir bilgisayardan da girmek için o bilgisayarda giriş ekranındaki "başka cihaz" seçeneğiyle telefonunuzu kullanın, sonra burada o bilgisayarı passkey olarak ekleyin.
        </AppText>
        <AppText variant="label">Passkey'ler</AppText>
        {acct?.credentials.map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{c.name}</AppText>
              <AppText variant="caption" color="textSecondary">
                Eklendi {when(c.created_at)} · son kullanım {when(c.last_used_at)}
              </AppText>
            </View>
            {(acct?.credentials.length ?? 0) > 1 ? (
              <Button title="Sil" size="small" variant="ghost" onPress={() => confirm('Passkey silinsin mi?', `"${c.name}" ile artık giriş yapılamaz.`, 'Sil', () => doIt('del', () => account.deletePasskey(c.id)))} disabled={busy !== null} />
            ) : null}
          </View>
        ))}
        <Button title="Bu cihazı passkey olarak ekle" variant="secondary" onPress={() => doIt('add', () => addPasskey(Platform.OS === 'web' && /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : 'Bilgisayar'))} loading={busy === 'add'} disabled={busy !== null} />

        <AppText variant="label">Bağlı cihazlar</AppText>
        {devices.map((s) => (
          <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">
                {s.kind === 'device' ? `${s.name ?? 'Telefon'} (uygulama)` : 'Web tarayıcısı'}
                {s.current ? ' · bu cihaz' : ''}
              </AppText>
              <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                Son görülme {when(s.last_seen_at)}
                {s.ua ? ` · ${s.ua.replace(/\(([^)]*)\).*/, '$1').slice(0, 60)}` : ''}
              </AppText>
            </View>
            {!s.current ? (
              <Button title="Çıkar" size="small" variant="ghost" onPress={() => confirm('Bu cihazın bağlantısı kaldırılsın mı?', 'Cihaz yeniden giriş yapmak (ya da yeniden eşleştirilmek) zorunda kalır.', 'Kaldır', () => doIt('rev', () => account.revoke(s.id)))} disabled={busy !== null} />
            ) : null}
          </View>
        ))}
        <Button title="Diğer tüm cihazlardan çıkış yap" variant="ghost" onPress={() => confirm('Diğer tüm cihazlardan çıkılsın mı?', 'Bu tarayıcı dışındaki tüm oturumlar ve bağlı telefonlar kapatılır.', 'Çıkış yap', () => doIt('all', account.logoutAll))} disabled={busy !== null} />

        <AppText variant="label">Kurtarma kodları</AppText>
        <AppText variant="caption" color="textSecondary">
          Kullanılmamış kod: {acct?.recoveryCodesLeft ?? '—'} / 10. Passkey'li cihazlarınızın hepsini kaybederseniz bu kodlarla girersiniz.
        </AppText>
        {codes ? (
          <View style={{ gap: 2, padding: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
            <AppText variant="caption" color="danger">
              Bu kodları şimdi bir yere yazın; bir daha gösterilmez. Eski kodlar artık geçersiz.
            </AppText>
            {codes.map((c) => (
              <AppText key={c} variant="bodyStrong" selectable>
                {c}
              </AppText>
            ))}
          </View>
        ) : null}
        <Button
          title="Yeni kurtarma kodları üret"
          variant="ghost"
          onPress={() => confirm('Yeni kodlar üretilsin mi?', 'Eski kurtarma kodlarının hepsi geçersiz olur.', 'Üret', () => doIt('codes', async () => setCodes((await account.newRecoveryCodes()).recoveryCodes)))}
          disabled={busy !== null}
        />

        {err ? (
          <AppText variant="caption" color="danger">
            {err}
          </AppText>
        ) : null}
        <Button title="Çıkış yap" variant="danger" onPress={() => doIt('out', async () => {
          await account.logout();
          location.assign('/giris');
        })} disabled={busy !== null} />
      </Card>

      {acct?.log.length ? (
        <Card style={{ gap: t.spacing.xs }}>
          <AppText variant="heading">Son güvenlik olayları</AppText>
          {acct.log.slice(0, 12).map((l, i) => (
            <AppText key={i} variant="caption" color={/failed|denied/.test(l.event) ? 'danger' : 'textSecondary'}>
              {when(l.at)} · {EVENTS[l.event] ?? l.event}
              {l.detail ? ` (${l.detail})` : ''}
            </AppText>
          ))}
        </Card>
      ) : null}
    </>
  );
}
