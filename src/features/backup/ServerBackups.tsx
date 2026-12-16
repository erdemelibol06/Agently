import React, { useCallback, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { reloadAppAsync } from 'expo';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, ListRow } from '@/components';
import { getTarget, resolveConflict, type SyncTarget } from '@/features/sync/syncService';
import { formatBytes } from '@/lib/backup';
import { useTheme } from '@/theme';

interface ServerBackup {
  id: number;
  at: number;
  kind: 'auto' | 'manual' | 'before-restore';
  size: number;
  device: string | null;
  summary: { posts?: number; gallery?: number; pool?: number; past?: number } | null;
}

const KIND: Record<ServerBackup['kind'], string> = { auto: 'Haftalık', manual: 'Elle alınan', 'before-restore': 'Geri yüklemeden önce' };
const when = (ms: number) => new Date(ms).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

async function api(t: SyncTarget, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (t.token) headers.set('Authorization', `Bearer ${t.token}`);
  const res = await fetch(t.base + path, { ...init, headers });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof j.error === 'string' ? j.error : 'Sunucuya ulaşılamadı.');
  return j;
}

/**
 * Sunucu yedekleri: sunucu her hafta verilerin tamamını (içerikler, ayarlar, görseller) kendisi yedekler.
 * Web'de ya da web'e bağlı telefonda görünür. Geri yükleme öncesinde o anki durumun da yedeği alınır.
 */
export function ServerBackups() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [target, setTarget] = useState<SyncTarget | null>(null);
  const [list, setList] = useState<ServerBackup[] | null>(null);
  const [last, setLast] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    const tg = await getTarget(db);
    setTarget(tg);
    if (!tg) return;
    try {
      const j = await api(tg, '/api/backups');
      setList(j.backups as ServerBackup[]);
      setLast((j.last as { ok: boolean; message: string } | null) ?? null);
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    }
  }, [db]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!target) return null;

  const backupNow = async () => {
    setBusy('new');
    setMsg(null);
    try {
      await api(target, '/api/backups', { method: 'POST' });
      setMsg({ text: 'Sunucuda yedek alındı.' });
      await load();
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  };

  const restore = (b: ServerBackup) => {
    Alert.alert(
      'Bu yedeğe dönülsün mü?',
      `${when(b.at)} tarihindeki duruma dönülür: içerikler, takvim ve ayarlar o güne döner. Sonraki değişiklikler kaybolmaz; dönmeden önce şimdiki durumun yedeği alınır ve listede "Geri yüklemeden önce" olarak durur. Diğer cihazlar açıldıklarında yeni duruma geçer.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Geri yükle',
          style: 'destructive',
          onPress: async () => {
            setBusy(`r${b.id}`);
            setMsg(null);
            try {
              await api(target, `/api/backups/${b.id}/restore`, { method: 'POST' });
              await resolveConflict(db, 'server');
              if (Platform.OS === 'web') location.reload();
              else await reloadAppAsync('Geri yükleme').catch(() => {});
            } catch (e) {
              setMsg({ text: (e as Error).message, error: true });
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  const sum = (s: ServerBackup['summary']) => (s ? [`${s.posts ?? 0} paylaşım`, `${s.gallery ?? 0} galeri`, `${s.pool ?? 0} havuz`].join(' · ') : '');

  return (
    <Card style={{ gap: t.spacing.md }}>
      <AppText variant="heading">Sunucu yedekleri</AppText>
      <AppText variant="caption" color="textSecondary">
        Sunucu her hafta içeriklerin, ayarların ve görsellerin tamamını kendisi yedekler; son 8 hafta saklanır. Bir şey yanlışlıkla silinirse buradan o güne dönebilirsiniz.
      </AppText>
      {last && !last.ok ? <Badge label={last.message} tone="danger" /> : null}
      {list && list.length > 0 ? (
        <Card padded={false} style={{ overflow: 'hidden' }}>
          {list.map((b, i) => (
            <ListRow
              key={b.id}
              icon="download"
              title={when(b.at)}
              subtitle={[KIND[b.kind], sum(b.summary), formatBytes(b.size)].filter(Boolean).join(' · ')}
              onPress={busy ? undefined : () => restore(b)}
              last={i === list.length - 1}
            />
          ))}
        </Card>
      ) : list ? (
        <AppText variant="caption" color="textTertiary">
          Henüz sunucu yedeği yok. İlk haftalık yedek birkaç dakika içinde alınır; isterseniz şimdi de alabilirsiniz.
        </AppText>
      ) : null}
      <AppText variant="caption" color="textTertiary">
        Geri yüklemek için bir yedeğe dokunun.
      </AppText>
      <Button title="Şimdi sunucuda yedekle" variant="secondary" icon="download" loading={busy === 'new'} disabled={!!busy && busy !== 'new'} onPress={backupNow} />
      {msg ? (
        <AppText variant="caption" color={msg.error ? 'danger' : 'success'}>
          {msg.text}
        </AppText>
      ) : null}
    </Card>
  );
}
