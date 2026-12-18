import React, { useCallback, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { reloadAppAsync } from 'expo';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, Screen } from '@/components';
import { clearServerErrors, runHealthChecks, runInstagramNow } from '@/features/health/healthService';
import { useSyncStatus } from '@/features/sync/syncStatus';
import { resolveConflict, runSync } from '@/features/sync/syncService';
import { healthReport, problems, sortChecks, type HealthCheck, type HealthLevel, type ServerHealth } from '@/lib/health';
import { useTheme } from '@/theme';

const LEVEL: Record<HealthLevel, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' }> = {
  ok: { label: 'Yolunda', tone: 'success' },
  info: { label: 'Bilgi', tone: 'info' },
  warn: { label: 'Dikkat', tone: 'warning' },
  error: { label: 'Sorun', tone: 'danger' },
};

/** Durum ve sorun giderme: her parçanın durumu, sorun varsa nedeni ve tek dokunuşla çözüm. */
export default function HealthScreen() {
  const t = useTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const sync = useSyncStatus();
  const [checks, setChecks] = useState<HealthCheck[] | null>(null);
  const [server, setServer] = useState<ServerHealth | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const load = useCallback(
    async (fresh = false) => {
      const r = await runHealthChecks(db, { syncError: sync.error, fresh });
      setChecks(sortChecks(r.checks));
      setServer(r.server);
    },
    [db, sync.error],
  );
  useFocusEffect(
    useCallback(() => {
      load().catch((e) => {
        setMsg({ text: `Kontrol yapılamadı: ${e instanceof Error ? e.message : String(e)}`, error: true });
      });
    }, [load]),
  );

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ text });
      await load(true);
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), error: true });
    } finally {
      setBusy(null);
    }
  };

  const fix = (c: HealthCheck) => {
    if (c.fix === 'ig-run') return run(c.id, async () => (await runInstagramNow(db)).message);
    if (c.fix === 'sync')
      return run(c.id, async () => {
        const o = await runSync(db, { allowPull: true });
        if (o.kind === 'conflict') {
          await resolveConflict(db, 'server');
          return 'Sunucudaki veriler alındı.';
        }
        return 'Eşitleme yapıldı.';
      });
  };

  const bad = checks ? problems(checks) : [];
  const fixLabel = (c: HealthCheck) => (c.fix === 'ig-run' ? 'Instagram aktarımını şimdi dene' : c.fix === 'sync' ? 'Şimdi eşitle' : '');

  return (
    <Screen title="Durum ve sorun giderme" subtitle="Uygulama her şeyi kendisi kontrol eder; sorun varsa ne yapacağınızı söyler" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.sm, alignItems: 'flex-start' }}>
          {checks === null ? (
            <AppText color="textSecondary">{msg?.error ? 'Kontrol tamamlanamadı. "Yeniden kontrol et"e basın.' : 'Kontrol ediliyor…'}</AppText>
          ) : bad.length === 0 ? (
            <>
              <Badge label="Her şey yolunda" tone="success" />
              <AppText variant="caption" color="textSecondary">
                Yapmanız gereken bir şey yok.
              </AppText>
            </>
          ) : (
            <>
              <Badge label={`${bad.length} konu ilginizi bekliyor`} tone={bad.some((c) => c.level === 'error') ? 'danger' : 'warning'} />
              <AppText variant="caption" color="textSecondary">
                Her konunun altındaki düğme sizi çözüm ekranına götürür.
              </AppText>
            </>
          )}
          <Button title="Yeniden kontrol et" variant="ghost" size="small" icon="refresh" loading={busy === 'all'} onPress={() => run('all', async () => {})} />
        </Card>

        {msg ? (
          <AppText variant="caption" color={msg.error ? 'danger' : 'success'}>
            {msg.text}
          </AppText>
        ) : null}

        {checks?.map((c) => (
          <Card key={c.id} style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {c.title}
              </AppText>
              <Badge label={LEVEL[c.level].label} tone={LEVEL[c.level].tone} />
            </View>
            <AppText variant="caption" color="textSecondary">
              {c.detail}
            </AppText>
            {c.fix || c.action ? (
              <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
                {c.action ? <Button title={c.action.label} size="small" variant={c.level === 'error' || c.level === 'warn' ? 'primary' : 'secondary'} onPress={() => router.push(c.action!.route as never)} /> : null}
                {c.fix ? <Button title={fixLabel(c)} size="small" variant="secondary" loading={busy === c.id} onPress={() => fix(c)} /> : null}
              </View>
            ) : null}
          </Card>
        ))}

        {server && server.errors.length > 0 ? (
          <Card style={{ gap: t.spacing.sm }}>
            <Pressable onPress={() => setShowErrors((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }} accessibilityRole="button">
              <AppText variant="heading">{`Son hatalar (${server.errors.length})`}</AppText>
              <Icon name={showErrors ? 'chevronUp' : 'chevronDown'} size={20} color={t.colors.textSecondary} />
            </Pressable>
            {showErrors ? (
              <>
                {server.errors.map((e, i) => (
                  <View key={i} style={{ gap: 2 }}>
                    <AppText variant="caption" color="textTertiary">
                      {`${new Date(e.at).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${e.place ?? e.device ?? ''}`}
                    </AppText>
                    <AppText variant="caption" color="textSecondary" selectable>
                      {e.message}
                    </AppText>
                  </View>
                ))}
                <Button title="Hata listesini temizle" variant="ghost" size="small" onPress={() => run('clear', async () => (await clearServerErrors(db), 'Temizlendi.'))} />
              </>
            ) : null}
          </Card>
        ) : null}

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">Çözemediyseniz</AppText>
          <AppText variant="caption" color="textSecondary">
            Önce Yardım bölümüne bakın. Sorun sürerse "Uygulamayı yenile" ile en son sürümü yükleyin. Yine olmazsa durum raporunu kopyalayıp geliştiriciye iletin; raporda anahtar ya da parola yoktur.
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
            <Button title="Yardım" size="small" variant="secondary" icon="info" onPress={() => router.push('/yardim' as never)} />
            <Button
              title="Uygulamayı yenile"
              size="small"
              variant="secondary"
              icon="refresh"
              onPress={() => (Platform.OS === 'web' ? location.reload() : reloadAppAsync('Yenile').catch(() => {}))}
            />
            <Button
              title="Durum raporunu kopyala"
              size="small"
              variant="secondary"
              onPress={async () => {
                await Clipboard.setStringAsync(healthReport(checks ?? [], server, Date.now()));
                setMsg({ text: 'Durum raporu kopyalandı.' });
              }}
            />
          </View>
          {server?.release ? (
            <AppText variant="caption" color="textTertiary">
              {`Web sürümü: ${server.release}`}
            </AppText>
          ) : null}
        </Card>
      </View>
    </Screen>
  );
}
